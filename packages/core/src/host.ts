// Resolving another widget's model, live and static.
//
// This file holds ALL of the runtime's static-export-specific lookup code:
//
//   host.protocol >= 1   -> host.getModel(ref)            (plugin v0.4.0+)
//   no host (live)       -> model.widget_manager.get_model(id)
//   host without protocol-> legacyStaticModel()           (plugin <= 0.3.x)
//
// Child rendering has the same shape and lives in mount.ts / core.ts
// (`host.renderChild` when there is a host, `widget_manager.create_view` live).

import { type AnyModel, type Host, type RenderArgs, stripIpy, idOf } from "./core";
import { HOST_PROTOCOL, MIN_PLUGIN_VERSION } from "./version";

export interface ResolveOptions {
  /** How long to wait for a widget that has not registered yet. Default 5000 ms. */
  timeout?: number;
}

/** True when `host` is a static host that speaks the protocol this runtime needs. */
export function hasHostProtocol(host: Host | undefined | null): host is Host {
  return !!host && typeof host.protocol === "number" && host.protocol >= HOST_PROTOCOL;
}

/**
 * Resolve a widget reference to its model.
 *
 * `ref` is what a `widget_serialization` trait holds in the browser (an
 * `"IPY_MODEL_<id>"` string), a bare model id, or a model object. In a static
 * export a `widget_id` string works too.
 */
export async function resolveRef(
  args: RenderArgs,
  ref: unknown,
  { timeout = 5000 }: ResolveOptions = {},
): Promise<AnyModel> {
  if (ref && typeof ref === "object" && typeof (ref as AnyModel).get === "function") {
    return ref as AnyModel; // already a model
  }
  const id = idOf(ref);
  if (!id) throw new Error("[manywidgets] not a widget reference: " + describe(ref));

  const host = args.host;
  if (hasHostProtocol(host) && typeof host.getModel === "function") {
    return host.getModel(id, { timeout });
  }
  if (host) return legacyStaticModel(host, id, timeout);

  const wm = args.model?.widget_manager;
  if (wm && typeof wm.get_model === "function") {
    const found = await withTimeout(Promise.resolve(wm.get_model(id)), timeout, id);
    if (!found) throw new Error(`[manywidgets] widget model "${id}" not found`);
    return found;
  }
  throw new Error(
    `[manywidgets] cannot resolve widget "${id}": pass the render arguments ` +
      "({ model, host }) so the widget manager or the static host can be reached",
  );
}

function describe(ref: unknown): string {
  try {
    return typeof ref === "string" ? JSON.stringify(ref) : String(ref);
  } catch {
    return typeof ref;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  if (!(ms >= 0) || !Number.isFinite(ms)) return promise;
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(
      () => reject(new Error(`[manywidgets] timed out after ${ms}ms waiting for widget "${what}"`)),
      ms,
    );
    promise.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// LEGACY — static-export plugin <= 0.3.x (no `host.protocol`).
//
// Everything below exists only for pages built with an old plugin. Delete this
// block (and the one call to it above) when the minimum supported plugin
// version has `host.protocol`.
//
// Old plugins keep SEVERAL objects per widget (the rendered root plus one proxy
// per referrer). They mirror `set` between those objects, but not custom
// messages, and a proxy can register after the caller has rendered. This
// function hides that behind one model-shaped object: reads and listeners use
// the first object, writes and messages go to every object for that widget.
// ─────────────────────────────────────────────────────────────────────────────

type LegacyRegistry = {
  get?: (key: string) => AnyModel | undefined;
  filter?: (pred: (m: AnyModel) => boolean) => AnyModel[];
};

const legacyFacades = new WeakMap<AnyModel, AnyModel>();

/**
 * Warn once per page when a static host is too old to speak the protocol.
 * Called for every widget that renders, so the warning also appears on pages
 * where nothing happens to resolve another widget.
 */
export function warnIfLegacyHost(host: Host | undefined): void {
  if (!host || hasHostProtocol(host)) return;
  // Page-global flag: built-in widgets carry their own copy of this module.
  const flags = globalThis as { __manywidgets_legacy_warned__?: boolean };
  if (!flags.__manywidgets_legacy_warned__) {
    flags.__manywidgets_legacy_warned__ = true;
    console.warn(
      "[manywidgets] This page was built with an old myst-anywidget-static-export " +
        `plugin (no host.protocol). Update the plugin in myst.yml to v${MIN_PLUGIN_VERSION} ` +
        "or later; widgets run in a reduced compatibility mode until then " +
        "(links and controllers that are not displayed do not run).",
    );
  }
}

async function legacyStaticModel(host: Host, ref: string, timeout: number): Promise<AnyModel> {
  warnIfLegacyHost(host);

  const id = stripIpy(ref);
  const registries = (): LegacyRegistry[] => {
    const hosts = (globalThis as { __myst_anywidget_hosts?: Map<string, LegacyRegistry> })
      .__myst_anywidget_hosts;
    return hosts && typeof hosts.values === "function" ? [...hosts.values()] : [];
  };

  let first: AnyModel | undefined;
  if (typeof host.waitForModel === "function") {
    first = await host.waitForModel(id, { timeout });
  } else {
    for (const reg of registries()) first = first ?? reg.get?.(id);
  }
  if (!first) throw new Error(`[manywidgets] widget "${id}" not found on this page`);

  const cached = legacyFacades.get(first);
  if (cached) return cached;

  const uuidOf = (m: AnyModel): string | undefined =>
    m.model_id || (m.get("_myst_root_id") as string | undefined) || undefined;
  const uuid = uuidOf(first);
  const primary = first;
  const all = (): AnyModel[] => {
    const out = [primary];
    if (!uuid) return out;
    for (const reg of registries()) {
      for (const m of reg.filter?.((w) => !!w && w !== primary && uuidOf(w) === uuid) ?? []) {
        if (!out.includes(m)) out.push(m);
      }
    }
    return out;
  };

  const facade: AnyModel = {
    model_id: uuid,
    widget_manager: primary.widget_manager,
    get: (key) => primary.get(key),
    set(key: string | Record<string, unknown>, value?: unknown) {
      const entries: [string, unknown][] =
        key && typeof key === "object" ? Object.entries(key) : [[key as string, value]];
      for (const [k, v] of entries) {
        // Old plugins fire change events even for an unchanged value; skip
        // objects that already agree so listeners run once per real change.
        for (const m of all()) if (m.get(k) !== v) m.set(k, v);
      }
    },
    on: (event, cb) => primary.on?.(event, cb),
    off: (event, cb) => primary.off?.(event, cb),
    save_changes() {},
    receiveCustomMessage(content, buffers) {
      for (const m of all()) {
        if (typeof m.receiveCustomMessage === "function") m.receiveCustomMessage(content, buffers);
        else m.trigger?.("msg:custom", content, buffers);
      }
    },
  };
  legacyFacades.set(primary, facade);
  return facade;
}
