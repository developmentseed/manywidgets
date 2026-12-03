// Helpers for driving lonboard maps from JS.
//
//   import { flyTo, syncCameras, lngLatAt, pointAt } from "manywidgets";
//
// A lonboard `Map` moves its camera only when it receives a "fly-to" custom
// message; writing its `view_state` trait from outside does NOT reliably move
// the map (the trait is the map's *output*: lonboard writes it as you pan).
// So these helpers send messages and listen to `view_state` change events.
// They are plain functions with no dependency on lonboard itself.

import { type AnyModel, deliverCustomMessage } from "./core";

/** A map: a handle from `model.widget("map")` / `getWidget(…)`, or a raw model. */
export type MapRef = AnyModel | { model: AnyModel };

/** The camera keys of a lonboard `view_state`. */
export interface Camera {
  longitude: number;
  latitude: number;
  zoom: number;
  pitch?: number;
  bearing?: number;
}

export interface FlyToOptions extends Camera {
  /** Animation length in milliseconds. Default 4000 (lonboard's own default); 0 jumps. */
  duration?: number;
  /** Extra keys lonboard's fly-to accepts (`curve`, `speed`, `screenSpeed`). */
  [key: string]: unknown;
}

function modelOf(ref: MapRef): AnyModel {
  const inner = (ref as { model?: AnyModel }).model;
  return inner && typeof inner.get === "function" ? inner : (ref as AnyModel);
}

/**
 * Fly a lonboard map to a camera position. Works live and in static export
 * (the message is delivered in the browser, no kernel involved).
 *
 * ```js
 * const map = await model.widget("map");
 * flyTo(map, { longitude: -118.3, latitude: 34.1, zoom: 11, duration: 1500 });
 * ```
 *
 * `pitch` and `bearing` are left as they are unless given. The duration may
 * also be passed as a third argument: `flyTo(map, camera, 1500)`.
 */
export function flyTo(map: MapRef, options: FlyToOptions, duration?: number): void {
  if (!map) return; // a missing map (optional trait) is a no-op, like `map?.send`
  const { duration: inOptions, ...camera } = options;
  duration = duration ?? inOptions ?? 4000;
  deliverCustomMessage(modelOf(map), {
    type: "fly-to",
    transitionDuration: duration,
    ...camera,
  });
}

const CAMERA_KEYS = ["longitude", "latitude", "zoom", "pitch", "bearing"] as const;
// Below these differences two cameras are "the same": kills float ping-pong.
const CAMERA_EPS = { longitude: 1e-7, latitude: 1e-7, zoom: 1e-4, pitch: 1e-3, bearing: 1e-3 };

type ViewState = Record<string, unknown> | null | undefined;

function sameCamera(a: ViewState, b: ViewState): boolean {
  if (!a || !b) return false;
  return CAMERA_KEYS.every(
    (k) => Math.abs((Number(a[k]) || 0) - (Number(b[k]) || 0)) <= CAMERA_EPS[k],
  );
}

export interface SyncCamerasOptions {
  /**
   * How long (ms) a map that was just moved by the sync is ignored as a
   * source. This absorbs the `view_state` echo it emits. Default 250.
   */
  mute?: number;
  /**
   * Called with the new `view_state` (and the index of the map it came from)
   * whenever the shared camera changes, once per change however many maps
   * report it. Also called while the sync is paused.
   */
  onMove?: (viewState: Record<string, unknown>, index: number) => void;
}

/** What `syncCameras` returns: call it to stop; `pause(ms)` to suspend. */
export interface CameraSync {
  (): void;
  /**
   * Ignore camera changes for `ms` milliseconds. Call it just before you
   * animate the maps yourself (e.g. a `flyTo` on each of them), with the
   * animation's duration plus a margin; otherwise the sync would follow the
   * first frame and cut the other maps' animations short.
   */
  pause(ms: number): void;
}

/**
 * Keep several lonboard maps' cameras in step: pan, zoom or rotate any one of
 * them and the others follow. Returns a function that stops the sync.
 *
 * ```js
 * const [a, b] = await model.widgets("maps");
 * const sync = syncCameras([a, b]);
 * cleanup(sync);                       // inside widget(): stop on unmount
 *
 * sync.pause(1700);                    // before animating both maps yourself
 * for (const m of [a, b]) flyTo(m, { ...camera, duration: 1500 });
 * ```
 *
 * Options: `{ mute, onMove }`. `onMove(viewState, index)` is called whenever
 * the shared camera changes (pass a function as the second argument as a
 * shorthand).
 *
 * How it works: it listens for `view_state` changes on each map (lonboard
 * writes that trait while you interact) and sends the other maps a
 * zero-duration "fly-to" message. It does not copy the trait, and it does not
 * poll. To animate the maps to a new camera, `flyTo` ALL of them (as above):
 * lonboard only writes `view_state` when a flight ends, so a map that is not
 * flown itself would sit still and then jump.
 */
export function syncCameras(
  maps: MapRef[],
  options: SyncCamerasOptions | SyncCamerasOptions["onMove"] = {},
): CameraSync {
  // `syncCameras(maps, onMove)` is shorthand for `syncCameras(maps, { onMove })`.
  const { mute = 250, onMove } = typeof options === "function" ? { onMove: options } : options ?? {};
  let reported: ViewState = null;
  const report = (v: Record<string, unknown>, i: number): void => {
    if (!onMove || sameCamera(v, reported)) return;
    reported = v;
    onMove(v, i);
  };
  const models = maps.filter(Boolean).map(modelOf);
  // The last camera each map is known to be at (seen from it, or sent to it).
  const last: ViewState[] = models.map((m) => m.get("view_state") as ViewState);
  const muteUntil: number[] = models.map(() => 0);
  let pausedUntil = 0;

  const onChange = (i: number): void => {
    const v = models[i].get("view_state") as ViewState;
    if (!v || typeof v !== "object" || !("longitude" in v)) return;
    const now = Date.now();
    report(v, i);
    if (now < pausedUntil || now < muteUntil[i]) {
      last[i] = v; // an echo of our own message, or an animation we must not disturb
      return;
    }
    if (sameCamera(v, last[i])) return;
    last[i] = v;
    const camera: Record<string, unknown> = {};
    for (const k of CAMERA_KEYS) if (v[k] != null) camera[k] = v[k];
    models.forEach((other, j) => {
      // Skip a map only if WE already sent it here. Its `view_state` trait is
      // not evidence: something else may have written the trait without the
      // map having moved.
      if (j === i || sameCamera(v, last[j])) return;
      last[j] = v;
      muteUntil[j] = now + mute;
      deliverCustomMessage(other, { type: "fly-to", transitionDuration: 0, ...camera });
    });
  };

  const handlers = models.map((_, i) => () => onChange(i));
  models.forEach((m, i) => m.on?.("change:view_state", handlers[i]));

  const sync = ((): void => {
    models.forEach((m, i) => m.off?.("change:view_state", handlers[i]));
  }) as CameraSync;
  sync.pause = (ms: number): void => {
    pausedUntil = Math.max(pausedUntil, Date.now() + Math.max(0, ms));
  };
  return sync;
}

// ── web-mercator screen <-> lng/lat ──────────────────────────────────────────
//
// deck.gl's convention: the world is 512 px wide at zoom 0. These assume a
// flat camera (pitch 0); `bearing` is honoured. With a pitched camera the
// result is only right at the centre of the view.

const TILE = 512;

function toWorld(lng: number, lat: number): [number, number] {
  const s = Math.sin((lat * Math.PI) / 180);
  return [
    ((lng + 180) / 360) * TILE,
    (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * TILE,
  ];
}

function fromWorld(x: number, y: number): [number, number] {
  const n = Math.PI - (2 * Math.PI * y) / TILE;
  return [(x / TILE) * 360 - 180, (180 / Math.PI) * Math.atan(Math.sinh(n))];
}

const num = (v: unknown): number => Number(v) || 0;

/**
 * The `[longitude, latitude]` under the pixel (`x`, `y`) of a map that is
 * `width` × `height` CSS pixels and shows `viewState` (a lonboard
 * `view_state`: `longitude`, `latitude`, `zoom`, optional `bearing`).
 *
 * Assumes pitch 0 (a flat, top-down camera).
 */
export function lngLatAt(
  viewState: Partial<Camera>,
  x: number,
  y: number,
  width: number,
  height: number,
): [number, number] {
  const scale = Math.pow(2, num(viewState.zoom));
  const b = (num(viewState.bearing) * Math.PI) / 180;
  const dx = x - width / 2;
  const dy = y - height / 2;
  const [cx, cy] = toWorld(num(viewState.longitude), num(viewState.latitude));
  return fromWorld(
    cx + (dx * Math.cos(b) - dy * Math.sin(b)) / scale,
    cy + (dx * Math.sin(b) + dy * Math.cos(b)) / scale,
  );
}

/**
 * The pixel `[x, y]` where (`lng`, `lat`) is drawn; the inverse of
 * {@link lngLatAt}. The point may lie outside `0…width` / `0…height`.
 *
 * Assumes pitch 0 (a flat, top-down camera).
 */
export function pointAt(
  viewState: Partial<Camera>,
  lng: number,
  lat: number,
  width: number,
  height: number,
): [number, number] {
  const scale = Math.pow(2, num(viewState.zoom));
  const b = (-num(viewState.bearing) * Math.PI) / 180;
  const [cx, cy] = toWorld(num(viewState.longitude), num(viewState.latitude));
  const [px, py] = toWorld(lng, lat);
  const dx = (px - cx) * scale;
  const dy = (py - cy) * scale;
  return [
    width / 2 + dx * Math.cos(b) - dy * Math.sin(b),
    height / 2 + dx * Math.sin(b) + dy * Math.cos(b),
  ];
}
