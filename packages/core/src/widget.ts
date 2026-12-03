// The authoring API: widget(), extend(), and the standalone helpers.
//
//   import { widget, extend, applyTheme, getWidget, mountChild } from "manywidgets";
//
// Everything here is plain anywidget underneath. `widget(render)` returns an
// ordinary anywidget default export (`{ render }`); the context it passes to
// your function is the anywidget one (`model`, `el`) plus a few conveniences.
// There is no reactivity and no templating: you build DOM, you call
// `model.get` / `model.set` / `model.on`.

import {
  type AnyModel,
  type Host,
  type RenderArgs,
  applyThemeVars,
  deliverCustomMessage,
  idOf,
  observeHostColorMode,
  onChange,
  resolveThemeColor,
  resolveThemeFontFamily,
  setByPath,
} from "./core";
import { deprecated, saveQuietly } from "./internal";
import { type ResolveOptions, resolveRef, warnIfLegacyHost } from "./host";
import { ensureKitCss } from "./kit";
import { type MountOptions, mountChild } from "./mount";

export type Cleanup = () => void;
type Listener = (...args: any[]) => unknown; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Another widget on the page, reached through a widget-reference trait. */
export interface WidgetHandle {
  /** Read a trait. */
  get(name: string): any; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** Write a trait (or several, with an object) and sync it. */
  set(name: string | Record<string, unknown>, value?: unknown): void;
  /**
   * Listen for a trait change (`"value"` or `"change:value"`; several names may
   * be space-separated) or for `"msg:custom"`. A change listener is called with
   * the new value. Returns an unsubscribe function; inside `widget()` the
   * listener is also removed automatically on cleanup.
   */
  on(name: string, fn: Listener): Cleanup;
  /**
   * Deliver a custom message to THAT widget's `msg:custom` listeners, in the
   * browser (no kernel round-trip). E.g. `map.send({ type: "fly-to", … })`.
   */
  send(content: unknown, buffers?: unknown[]): void;
  /** Render the widget into `el`. `{ fill: true }` makes it fill `el`. */
  mount(el: HTMLElement, options?: MountOptions): Promise<Cleanup>;
  /** The underlying anywidget model. */
  readonly model: AnyModel;
}

/** `ctx.model`: the widget's own model. A superset of the anywidget model. */
export interface WidgetModel {
  get(name: string): any; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** Write a trait (or several) and sync it; no `save_changes()` needed. */
  set(name: string | Record<string, unknown>, value?: unknown): void;
  /** See {@link WidgetHandle.on}. */
  on(name: string, fn: Listener): Cleanup;
  off(name: string, fn: Listener): void;
  /** Kept so pasted anywidget code runs unchanged; `set` already saves. */
  save_changes(): void;
  /** Send a custom message to the kernel (anywidget's `model.send`). */
  send(content: unknown, callbacks?: unknown, buffers?: unknown[]): void;
  /** The widget a reference trait points at (`null` if the trait is empty). */
  widget(trait: string, options?: ResolveOptions): Promise<WidgetHandle | null>;
  /**
   * The widgets a list or dict trait points at. A list gives an array in the
   * same order; a dict gives an object with the same keys.
   */
  widgets(trait: string, options?: ResolveOptions): Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** The underlying anywidget model. */
  readonly model: AnyModel;
  readonly widget_manager: AnyModel["widget_manager"];
}

/** `ctx.theme`: resolved theme values for code that cannot use CSS (canvas, WebGL). */
export interface ThemeApi {
  /** A color token: `color("accent")` reads `--mw-color-accent`. */
  color(name: string, fallback?: string): string;
  /** A font family: `font()` is the UI font, `font("mono")` the code font. */
  font(name?: string, fallback?: string): string;
  /** Any token by its full name: `value("--mw-radius-3")`. */
  value(name: string): string;
  /**
   * Call `fn` when the theme or the page's light/dark mode changes, and once
   * when the widget is first attached to the page (theme values cannot be
   * resolved before that, and a live notebook renders before attaching).
   */
  on(fn: () => void): Cleanup;
}

export interface RenderContext {
  model: WidgetModel;
  el: HTMLElement;
  /** The static-export host. Undefined in a live kernel. */
  host?: Host;
  theme: ThemeApi;
  /** Register extra teardown, run when the view is removed. */
  cleanup(fn: Cleanup): void;
  [key: string]: unknown;
}

export type RenderFunction = (ctx: RenderContext) => void | Cleanup | Promise<void | Cleanup>;

/** The context of `initialize`: like {@link RenderContext} without `el` and `theme`. */
export interface InitializeContext {
  model: WidgetModel;
  /** The static-export host. Undefined in a live kernel. */
  host?: Host;
  /** Register extra teardown, run when the model is destroyed. */
  cleanup(fn: Cleanup): void;
  [key: string]: unknown;
}

export type InitializeFunction = (
  ctx: InitializeContext,
) => void | Cleanup | Promise<void | Cleanup>;

/** The object form of `widget()`: see {@link widget}. */
export interface WidgetParts {
  /** Runs once per widget, displayed or not. No `el`: do not touch the DOM here. */
  initialize?: InitializeFunction;
  /** Runs once per view (each time the widget is displayed). */
  render?: RenderFunction;
}

/** What anywidget accepts as a default export. */
export interface WidgetDefinition {
  initialize?: (args: any) => unknown; // eslint-disable-line @typescript-eslint/no-explicit-any
  render?: (args: any) => unknown; // eslint-disable-line @typescript-eslint/no-explicit-any
}

// ── internals ────────────────────────────────────────────────────────────────

class Scope {
  private fns: Cleanup[] = [];
  private done = false;
  add(fn: Cleanup): void {
    if (this.done) {
      safely(fn);
      return;
    }
    this.fns.push(fn);
  }
  run(): void {
    this.done = true;
    for (const fn of this.fns.splice(0).reverse()) safely(fn);
  }
}

function safely(fn: Cleanup): void {
  try {
    fn();
  } catch (err) {
    console.warn("[manywidgets] cleanup failed:", err);
  }
}

/** `"value"` → `["change:value"]`; `"change:a b"` → `["change:a", "change:b"]`. */
function eventNames(name: string): string[] {
  return String(name)
    .split(/\s+/)
    .filter(Boolean)
    .map((n) => (n.includes(":") || n === "change" ? n : `change:${n}`));
}

function subscribe(
  model: AnyModel,
  name: string,
  fn: Listener,
  onError: ((err: unknown) => void) | null,
): Cleanup {
  const offs = eventNames(name).map((event) => {
    const trait = event.startsWith("change:") ? event.slice("change:".length) : null;
    const call = (...args: unknown[]): unknown =>
      trait !== null ? fn(model.get(trait)) : fn(...args);
    const handler = !onError
      ? call
      : (...args: unknown[]): void => {
          try {
            const out = call(...args);
            if (out && typeof (out as Promise<unknown>).then === "function") {
              (out as Promise<unknown>).then(undefined, onError);
            }
          } catch (err) {
            onError(err);
          }
        };
    model.on?.(event, handler);
    return () => model.off?.(event, handler);
  });
  return () => offs.forEach((off) => off());
}

function makeHandle(
  args: RenderArgs,
  model: AnyModel,
  ref: string,
  scope: Scope | null,
  onError: ((err: unknown) => void) | null,
): WidgetHandle {
  return {
    model,
    get: (name) => model.get(name),
    set(name, value) {
      model.set(name, value);
      saveQuietly(model);
    },
    on(name, fn) {
      const off = subscribe(model, name, fn, onError);
      scope?.add(off);
      return off;
    },
    send(content, buffers = []) {
      deliverCustomMessage(model, content, buffers);
    },
    async mount(el, options) {
      // Static: the host renders by reference. Live: reuse the resolved model.
      const dispose = await mountChild(args, args.host && ref ? ref : model, el, options);
      scope?.add(dispose);
      return dispose;
    },
  };
}

function widgetName(model: AnyModel): string {
  // `_myst_anywidget_id`: where static-export plugins <= 0.3.x keep it on a root.
  const id = model.get("_anywidget_id") || model.get("_myst_anywidget_id");
  if (typeof id === "string" && id) return id.split(".").pop() as string;
  const wid = model.get("widget_id");
  return typeof wid === "string" && wid ? wid : "Widget";
}

/**
 * Show an error as a readable box at the top of `el`.
 *
 * `widget()` does this for anything thrown by your render function or by a
 * listener registered through `ctx.model.on`.
 */
export function showError(el: HTMLElement, title: string, err: unknown): void {
  ensureKitCss(el);
  let box = el.querySelector<HTMLElement>(":scope > .mw-error");
  if (!box) {
    box = document.createElement("div");
    box.className = "mw-error";
    box.setAttribute("role", "alert");
    el.prepend(box);
  }
  const message = err instanceof Error ? err.message : String(err);
  const titleEl = document.createElement("div");
  titleEl.className = "mw-error__title";
  titleEl.textContent = title;
  const messageEl = document.createElement("pre");
  messageEl.className = "mw-error__message";
  messageEl.textContent = message;
  const hint = document.createElement("div");
  hint.className = "mw-error__hint";
  hint.textContent = "The full stack trace is in the browser console.";
  box.replaceChildren(titleEl, messageEl, hint);
}

function makeTheme(el: HTMLElement, model: AnyModel, scope: Scope | null): ThemeApi {
  const token = (prefix: string, name: string): string =>
    name.startsWith("--") ? name : `${prefix}${name}`;
  return {
    color: (name, fallback = "") => resolveThemeColor(el, token("--mw-color-", name), fallback),
    font(name = "family", fallback = "") {
      const varName =
        name === "family" || name === "body" || name === "ui"
          ? "--mw-font-family"
          : token("--mw-font-family-", name);
      return resolveThemeFontFamily(el, varName, fallback);
    },
    value: (name) => getComputedStyle(el).getPropertyValue(token("--mw-", name)).trim(),
    on(fn) {
      const offVars = onChange(model, "theme_vars", () => fn());
      const offMode = observeHostColorMode(el, fn);
      // A live notebook renders a view before attaching it, and nothing
      // resolves on a detached element: report "changed" once when attached.
      let attach: ResizeObserver | null = null;
      if (!el.isConnected && typeof ResizeObserver !== "undefined") {
        attach = new ResizeObserver(() => {
          if (!el.isConnected) return;
          attach?.disconnect();
          attach = null;
          fn();
        });
        attach.observe(el);
      }
      const off = (): void => {
        offVars();
        offMode();
        attach?.disconnect();
      };
      scope?.add(off);
      return off;
    },
  };
}

/** Build `ctx.model` for one run of `render` or `initialize`. */
function makeModel(
  base: RenderArgs,
  scope: Scope,
  fail: (err: unknown) => void,
): WidgetModel {
  const raw = base.model;
  const self = makeHandle(base, raw, raw.model_id ?? "", scope, fail);
  const listeners = new Map<string, Map<Listener, Cleanup>>();
  const toHandle = async (ref: unknown, options?: ResolveOptions): Promise<WidgetHandle | null> => {
    if (ref == null || ref === "") return null;
    const model = await resolveRef(base, ref, options);
    return makeHandle(base, model, idOf(ref) || model.model_id || "", scope, fail);
  };

  return {
    model: raw,
    get widget_manager() {
      return raw.widget_manager;
    },
    get: self.get,
    set: self.set,
    on(eventName, fn) {
      const off = self.on(eventName, fn);
      for (const event of eventNames(eventName)) {
        if (!listeners.has(event)) listeners.set(event, new Map());
        listeners.get(event)!.set(fn, off);
      }
      return off;
    },
    off(eventName, fn) {
      for (const event of eventNames(eventName)) {
        const off = listeners.get(event)?.get(fn);
        if (off) {
          off();
          listeners.get(event)!.delete(fn);
        }
      }
    },
    save_changes: () => saveQuietly(raw),
    send(content, callbacks, buffers) {
      try {
        raw.send?.(content, callbacks, buffers);
      } catch {
        // No kernel: nothing to send to.
      }
    },
    widget: (trait, options) => toHandle(raw.get(trait), options),
    async widgets(trait, options) {
      const value = raw.get(trait);
      if (value == null) return [];
      if (Array.isArray(value)) return Promise.all(value.map((ref) => toHandle(ref, options)));
      if (typeof value === "object") {
        const keys = Object.keys(value as object);
        const handles = await Promise.all(
          keys.map((k) => toHandle((value as Record<string, unknown>)[k], options)),
        );
        return Object.fromEntries(keys.map((k, i) => [k, handles[i]]));
      }
      return [await toHandle(value, options)];
    },
  };
}

async function runRender(render: RenderFunction, args: any): Promise<Cleanup> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const raw = args.model as AnyModel;
  const el = args.el as HTMLElement;
  const host = args.host as Host | undefined;
  warnIfLegacyHost(host);
  const scope = new Scope();
  const name = widgetName(raw);
  const fail = (err: unknown): void => {
    console.error(`[manywidgets] ${name}:`, err);
    showError(el, `${name} failed`, err);
  };

  try {
    ensureKitCss(el);
    scope.add(applyThemeVars(el, raw));
    const ctx: RenderContext = {
      ...args,
      model: makeModel({ model: raw, host }, scope, fail),
      el,
      host,
      theme: makeTheme(el, raw, scope),
      cleanup: (fn: Cleanup) => scope.add(fn),
    };
    const result = await render(ctx);
    if (typeof result === "function") scope.add(result);
  } catch (err) {
    fail(err);
  }
  return () => scope.run();
}

async function runInitialize(initialize: InitializeFunction, args: any): Promise<Cleanup> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const raw = args.model as AnyModel;
  const host = args.host as Host | undefined;
  warnIfLegacyHost(host);
  const scope = new Scope();
  // There is no element to show an error in: the console is all we have.
  const fail = (err: unknown): void => console.error(`[manywidgets] ${widgetName(raw)}:`, err);
  try {
    const result = await initialize({
      ...args,
      model: makeModel({ model: raw, host }, scope, fail),
      host,
      cleanup: (fn: Cleanup) => scope.add(fn),
    });
    if (typeof result === "function") scope.add(result);
  } catch (err) {
    fail(err);
  }
  return () => scope.run();
}

// ── public API ───────────────────────────────────────────────────────────────

/**
 * Define a widget. Returns an anywidget default export.
 *
 * ```js
 * import { widget } from "manywidgets";
 *
 * export default widget(({ model, el }) => {
 *   const btn = document.createElement("button");
 *   btn.className = "mw-button";
 *   btn.onclick = () => model.set("value", model.get("value") + 1);
 *   const draw = () => { btn.textContent = `count is ${model.get("value")}`; };
 *   model.on("value", draw);
 *   draw();
 *   el.append(btn);
 * });
 * ```
 *
 * What it adds to a plain `render`:
 *  - `model.set` saves; `model.on` returns an unsubscribe and is cleaned up for you;
 *  - `model.widget("trait")` / `model.widgets("trait")` reach other widgets;
 *  - `theme=` / `style=` are applied to `el`, and the `mw-*` classes are available;
 *  - an error thrown by `render` (or a listener) shows as a box in the cell.
 *
 * A widget that must work without being displayed (a controller that wires
 * other widgets together) passes an object instead:
 *
 * ```js
 * export default widget({
 *   async initialize({ model }) {          // once per widget, displayed or not
 *     const layer = await model.widget("layer");
 *     const apply = () => layer.set("visible", model.get("value"));
 *     model.on("value", apply);
 *     apply();
 *   },
 *   render({ model, el }) { … },           // optional UI, once per view
 * });
 * ```
 *
 * `initialize` gets the same `model` (and `cleanup`), but no `el` and no `theme`.
 */
export function widget(render: RenderFunction | WidgetParts): WidgetDefinition {
  if (typeof render === "function") {
    return { render: (args: unknown) => runRender(render, args) };
  }
  const parts = render;
  if (
    !parts ||
    typeof parts !== "object" ||
    (typeof parts.render !== "function" && typeof parts.initialize !== "function")
  ) {
    throw new TypeError(
      "widget(render): pass a function taking ({ model, el, … }), or { initialize, render }",
    );
  }
  const def: WidgetDefinition = {};
  if (parts.initialize) def.initialize = (args: unknown) => runInitialize(parts.initialize!, args);
  if (parts.render) def.render = (args: unknown) => runRender(parts.render!, args);
  return def;
}

const HOOKS_KEY = "__mw_hooks";
type Hooks = Record<string, Listener>;

/**
 * Look up a hook supplied by a subclass through `extend()`.
 *
 * For widget authors who want to be extensible: read the hook in `render` and
 * fall back to your default.
 *
 * ```js
 * function render(args) {
 *   const format = hook(args, "format") ?? ((value) => String(value));
 * }
 * ```
 */
export function hook<T extends Listener = Listener>(args: unknown, name: string): T | undefined {
  const hooks = (args as Record<string, unknown> | null)?.[HOOKS_KEY] as Hooks | undefined;
  const fn = hooks?.[name];
  return typeof fn === "function" ? (fn as T) : undefined;
}

export interface Extension {
  /** Runs after the parent's render, with the same context `widget()` gives. */
  render?: RenderFunction;
  /** Any other key is a named hook the parent widget publishes. */
  [hookName: string]: Listener | undefined;
}

/**
 * Extend another widget's JS, for `import Base from "manywidgets:super"`.
 *
 * ```js
 * import { extend } from "manywidgets";
 * import Stat from "manywidgets:super";
 *
 * export default extend(Stat, {
 *   format(value) { return Number(value).toFixed(1) + " km"; },   // a hook Stat publishes
 *   render({ el }) { el.title = "distance"; },                     // runs after Stat's render
 * });
 * ```
 *
 * - Named hooks replace the parent's default behaviour at the points the parent
 *   publishes (see each widget's docs). A hook the parent does not know is ignored.
 * - `render(ctx)` runs after the parent has rendered into `ctx.el`; return a
 *   cleanup if you need one.
 * - Extending an extended widget works: the most-derived hook wins.
 */
export function extend(Base: unknown, extension: Extension = {}): WidgetDefinition {
  const { render: extRender, ...rest } = extension;
  const hooks: Hooks = {};
  for (const [key, fn] of Object.entries(rest)) {
    if (typeof fn === "function") hooks[key] = fn;
  }

  // An anywidget default export is an object or a (possibly async) factory.
  let resolved: Promise<WidgetDefinition> | null = null;
  const base = (): Promise<WidgetDefinition> =>
    (resolved ??= Promise.resolve(
      typeof Base === "function" ? (Base as () => unknown)() : Base,
    ).then((def) => {
      if (!def || typeof def !== "object") {
        throw new TypeError(
          "extend(Base, …): Base is not a widget. Import it with " +
            '`import Base from "manywidgets:super"`.',
        );
      }
      return def as WidgetDefinition;
    }));

  // The most-derived extension is called first, so its hooks must win.
  const withHooks = (args: Record<string, unknown>): Record<string, unknown> => ({
    ...args,
    [HOOKS_KEY]: { ...hooks, ...((args[HOOKS_KEY] as Hooks | undefined) ?? {}) },
  });
  const ext = extRender ? widget(extRender) : null;

  return {
    async initialize(args: Record<string, unknown>) {
      return (await base()).initialize?.(withHooks(args));
    },
    async render(args: Record<string, unknown>) {
      const next = withHooks(args);
      let baseCleanup: unknown;
      try {
        baseCleanup = await (await base()).render?.(next);
      } catch (err) {
        console.error("[manywidgets] parent widget failed to render:", err);
        showError(args.el as HTMLElement, `${widgetName(args.model as AnyModel)} failed`, err);
      }
      const extCleanup = ext ? await ext.render!(next) : null;
      return () => {
        if (typeof extCleanup === "function") safely(extCleanup as Cleanup);
        if (typeof baseCleanup === "function") safely(baseCleanup as Cleanup);
      };
    },
  };
}

/**
 * Apply a widget's `theme=` / `style=` to `el` and make the `mw-*` classes
 * available. For plain `export default { render }` widgets; `widget()` does
 * this for you. Returns a cleanup function.
 */
export function applyTheme(el: HTMLElement, model: AnyModel): Cleanup {
  ensureKitCss(el);
  return applyThemeVars(el, model);
}

/** Resolved theme values for `el` (the standalone form of `ctx.theme`). */
export function themeOf(el: HTMLElement, model: AnyModel): ThemeApi {
  return makeTheme(el, model, null);
}

/**
 * Get a handle to another widget from a plain `render`/`initialize`.
 *
 * ```js
 * export default {
 *   async render({ model, el, host }) {
 *     const map = await getWidget({ model, host }, model.get("map"));
 *     map.on("view_state", () => { … });
 *   },
 * };
 * ```
 *
 * `args` are your render arguments (`host` is how a static export is reached).
 * `ref` is the value of a widget-reference trait. Listeners added through the
 * handle are yours to remove (keep the function `on` returns).
 */
export async function getWidget(
  args: RenderArgs,
  ref: unknown,
  options?: ResolveOptions,
): Promise<WidgetHandle> {
  const raw = (args.model as unknown as { model?: AnyModel })?.model;
  const base: RenderArgs = {
    // Accept a widget() context too (its `model` wraps the real one).
    model: raw && typeof raw.get === "function" ? raw : args.model,
    host: args.host,
  };
  const model = await resolveRef(base, ref, options);
  return makeHandle(base, model, idOf(ref) || model.model_id || "", null, null);
}

/** What the deprecated {@link resolveModel} returns. */
export interface ModelHandle {
  readonly models: AnyModel[];
  get(field: string): unknown;
  set(field: string, value: unknown): void;
  setByPath(path: string, value: unknown): void;
  save(): void;
  on(field: string, fn: (value: unknown) => void): void;
  sendCustom(content: unknown, buffers?: unknown[]): void;
}

/**
 * @deprecated Use `await model.widget("trait")` inside `widget()`, or
 * `getWidget({ model, host }, ref)` in a plain `render`. Kept so code written
 * against the old vendored helpers keeps running; it resolves through the
 * widget manager, so on a static page it needs plugin v0.4.0 or later.
 */
export async function resolveModel(
  model: AnyModel,
  ref: string,
  options?: ResolveOptions,
): Promise<ModelHandle> {
  deprecated("resolveModel(model, ref)", 'model.widget("trait") or getWidget({ model, host }, ref)');
  const target = await resolveRef({ model }, ref, options);
  return {
    models: [target],
    get: (field) => target.get(field),
    set: (field, value) => target.set(field, value),
    setByPath: (path, value) => setByPath(target, path, value),
    save: () => saveQuietly(target),
    on: (field, fn) => void onChange(target, field, fn),
    sendCustom: (content, buffers = []) => deliverCustomMessage(target, content, buffers),
  };
}
