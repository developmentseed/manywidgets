import { afterEach, describe, expect, it, vi } from "vitest";
import { flyTo, getWidget, lngLatAt, pointAt, syncCameras } from "@manywidgets/core";
import { liveManager, liveWidget, protocolHost, staticWidget } from "@manywidgets/test-utils";

const A = { longitude: 1, latitude: 2, zoom: 3, pitch: 0, bearing: 0 };
const B = { longitude: 10, latitude: 20, zoom: 5, pitch: 0, bearing: 0 };

function inbox(m: ReturnType<typeof staticWidget>): Array<Record<string, unknown>> {
  const got: Array<Record<string, unknown>> = [];
  m.on("msg:custom", (msg) => got.push(msg as Record<string, unknown>));
  return got;
}

afterEach(() => vi.useRealTimers());

describe("flyTo", () => {
  it("takes the duration as a third argument too", () => {
    const map = staticWidget("m");
    const got = inbox(map);
    flyTo(map, { longitude: 1, latitude: 2, zoom: 3 }, 700);
    expect(got).toEqual([{ type: "fly-to", transitionDuration: 700, longitude: 1, latitude: 2, zoom: 3 }]);
  });

  it("sends lonboard's fly-to message: duration -> transitionDuration, default 4000", () => {
    const map = staticWidget("m");
    const got = inbox(map);
    flyTo(map, { longitude: 1, latitude: 2, zoom: 3 });
    flyTo(map, { longitude: 1, latitude: 2, zoom: 3, pitch: 40, bearing: 10, duration: 0 });
    expect(got).toEqual([
      { type: "fly-to", transitionDuration: 4000, longitude: 1, latitude: 2, zoom: 3 },
      { type: "fly-to", transitionDuration: 0, longitude: 1, latitude: 2, zoom: 3, pitch: 40, bearing: 10 },
    ]);
  });

  it("accepts a handle (static and live) as well as a raw model", async () => {
    const map = staticWidget("m");
    const got = inbox(map);
    const handle = await getWidget({ model: staticWidget("me"), host: protocolHost([map]) }, "IPY_MODEL_m");
    flyTo(handle, { longitude: 5, latitude: 6, zoom: 7, duration: 100 });
    expect(got).toHaveLength(1);

    const live = liveWidget("lm");
    const me = liveWidget("me");
    liveManager([live, me]);
    const liveGot = inbox(live);
    flyTo(await getWidget({ model: me }, "IPY_MODEL_lm"), { longitude: 5, latitude: 6, zoom: 7 });
    expect(liveGot).toHaveLength(1);
  });
});

describe("syncCameras", () => {
  it("onMove reports each camera change once, also while paused; a function is shorthand", () => {
    const [a, b] = [staticWidget("a", { view_state: A }), staticWidget("b", { view_state: A })];
    const moves: unknown[] = [];
    const sync = syncCameras([a, b], (view, index) => moves.push([view.longitude, index]));
    a.set("view_state", B);
    b.set("view_state", B); // the follower's echo: not a new camera
    expect(moves).toEqual([[B.longitude, 0]]);
    sync.pause(1000);
    b.set("view_state", A);
    expect(moves).toEqual([[B.longitude, 0], [A.longitude, 1]]);
    sync();

    const viaOption = vi.fn();
    syncCameras([a, b], { onMove: viaOption });
    a.set("view_state", { ...B, zoom: 9 });
    expect(viaOption).toHaveBeenCalledTimes(1);
  });

  it("drives the other maps with zero-duration fly-to messages, not trait writes", () => {
    const [a, b, c] = [staticWidget("a", { view_state: A }), staticWidget("b", { view_state: A }), staticWidget("c", { view_state: A })];
    const [toA, toB, toC] = [inbox(a), inbox(b), inbox(c)];
    syncCameras([a, b, c]);
    a.set("view_state", B);
    const msg = { type: "fly-to", transitionDuration: 0, ...B };
    expect(toB).toEqual([msg]);
    expect(toC).toEqual([msg]);
    expect(toA).toEqual([]);
    expect(b.get("view_state")).toEqual(A); // untouched: the map reports its own camera
  });

  it("absorbs the echo: the driven map's own view_state write sends nothing back", () => {
    vi.useFakeTimers();
    const [a, b] = [staticWidget("a", { view_state: A }), staticWidget("b", { view_state: A })];
    const [toA, toB] = [inbox(a), inbox(b)];
    syncCameras([a, b]);
    a.set("view_state", B);
    b.set("view_state", B); // exact echo
    b.set("view_state", { ...B, longitude: B.longitude + 1e-9 }); // float noise
    expect(toA).toEqual([]);
    // Inside the mute window even a different camera from b is treated as echo…
    b.set("view_state", { ...B, zoom: 5.5 });
    expect(toA).toEqual([]);
    // …after it, b is a source again.
    vi.advanceTimersByTime(300);
    b.set("view_state", { ...B, zoom: 6 });
    expect(toA).toEqual([{ type: "fly-to", transitionDuration: 0, ...B, zoom: 6 }]);
    expect(toB).toHaveLength(1);
  });

  it("sends even when the target's trait already matches (the trait is not the camera)", () => {
    const [a, b] = [staticWidget("a", { view_state: A }), staticWidget("b", { view_state: A })];
    const toB = inbox(b);
    syncCameras([a, b], { mute: 0 });
    b.set("view_state", B); // something else wrote b's trait; with mute 0 b drives a
    a.set("view_state", { ...B, zoom: 9 });
    expect(toB).toEqual([{ type: "fly-to", transitionDuration: 0, ...B, zoom: 9 }]);
  });

  it("pause(ms) suspends it; the returned function stops it and removes listeners", () => {
    vi.useFakeTimers();
    const [a, b] = [staticWidget("a", { view_state: A }), staticWidget("b", { view_state: A })];
    const toB = inbox(b);
    const sync = syncCameras([a, b]);
    sync.pause(1000);
    a.set("view_state", B);
    expect(toB).toEqual([]);
    vi.advanceTimersByTime(1001);
    a.set("view_state", { ...B, zoom: 7 });
    expect(toB).toHaveLength(1);
    sync();
    expect(a.listenerCount("change:view_state")).toBe(0);
    a.set("view_state", { ...B, zoom: 8 });
    expect(toB).toHaveLength(1);
  });
});

describe("lngLatAt / pointAt", () => {
  const vs = { longitude: -122.45, latitude: 37.78, zoom: 11 };
  it("the centre pixel is the camera position", () => {
    const [lng, lat] = lngLatAt(vs, 400, 300, 800, 600);
    expect(lng).toBeCloseTo(-122.45, 9);
    expect(lat).toBeCloseTo(37.78, 9);
    expect(pointAt(vs, -122.45, 37.78, 800, 600).map((v) => Math.round(v))).toEqual([400, 300]);
  });

  it("matches web-mercator: 512 px per world at zoom 0, north is up", () => {
    const world = { longitude: 0, latitude: 0, zoom: 0 };
    expect(lngLatAt(world, 0, 256, 512, 512)[0]).toBeCloseTo(-180, 6);
    expect(lngLatAt(world, 512, 256, 512, 512)[0]).toBeCloseTo(180, 6);
    expect(lngLatAt(world, 256, 0, 512, 512)[1]).toBeCloseTo(85.0511, 3);
    // one zoom level doubles the scale
    expect(pointAt({ ...world, zoom: 1 }, 90, 0, 512, 512)[0]).toBeCloseTo(256 + 256, 6);
  });

  it("are inverses of each other, with a bearing too", () => {
    for (const bearing of [0, 30, -75, 180]) {
      const v = { ...vs, bearing };
      const [lng, lat] = lngLatAt(v, 123, 456, 800, 600);
      const [x, y] = pointAt(v, lng, lat, 800, 600);
      expect(x).toBeCloseTo(123, 6);
      expect(y).toBeCloseTo(456, 6);
    }
  });

  it("bearing 90 puts east at the top of the screen", () => {
    const v = { longitude: 0, latitude: 0, zoom: 4, bearing: 90 };
    const [lng, lat] = lngLatAt(v, 400, 0, 800, 600); // top centre
    expect(lng).toBeGreaterThan(0);
    expect(lat).toBeCloseTo(0, 6);
  });
});
