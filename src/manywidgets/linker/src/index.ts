// Link — the browser side of `mw.link(...)` (and of the deprecated `Binder`).
//
// A headless widget: all the work happens in `initialize`, so the link runs
// whether or not the widget is displayed. `render` only shows a one-line status
// (useful when a `Binder` is displayed, as old notebooks do).

import {
  type AnyModel,
  type RenderArgs,
  type WidgetHandle,
  applyTheme,
  getWidget,
  setByPath,
} from "@manywidgets/core";

type Status = { state: "connecting" | "ok" | "error"; text: string };

interface Wiring {
  status: Status;
  listeners: Set<() => void>;
  ready: Promise<void>;
  dispose: () => void;
}

// One wiring per link widget, however many times it is initialized or rendered.
// Keyed by `widget_id` because the `model` object is not stable: live anywidget
// passes a fresh wrapper to `initialize` and to every `render`.
const wirings = new Map<unknown, Wiring>();
const keyOf = (model: AnyModel): unknown => model.get("widget_id") || model;

function getByPath(handle: WidgetHandle, path: string): unknown {
  const parts = path.split(".");
  let value: unknown = handle.get(parts[0]);
  for (let i = 1; i < parts.length; i++) {
    if (value == null || typeof value !== "object") return undefined;
    value = (value as Record<string, unknown>)[parts[i]];
  }
  return value;
}

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null || typeof a !== "object" || typeof b !== "object") return false;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/** Compile the `js` expression (in `v`, the source value) into a function. */
function compile(model: AnyModel): ((v: unknown) => unknown) | null {
  const js = String(model.get("js") || "").trim();
  if (js) {
    // The expression comes from the notebook author's own Python code.
    return new Function("v", `"use strict"; return (${js});`) as (v: unknown) => unknown;
  }
  return null;
}

function describe(model: AnyModel): string {
  const label = String(model.get("label") || "");
  if (label) return label;
  const js = String(model.get("js") || "").trim();
  const arrow = model.get("both") ? "↔" : "→";
  return (
    `${model.get("source_field") || "value"} ${arrow} ${model.get("target_field")}` +
    (js ? `  (${js})` : "")
  );
}

function wire(args: RenderArgs): Wiring {
  const model = args.model;
  const key = keyOf(model);
  const existing = wirings.get(key);
  if (existing) return existing;

  const offs: Array<() => void> = [];
  const wiring: Wiring = {
    status: { state: "connecting", text: describe(model) },
    listeners: new Set(),
    ready: Promise.resolve(),
    dispose() {
      offs.splice(0).forEach((off) => off());
      wirings.delete(key);
    },
  };
  const setStatus = (state: Status["state"], text: string): void => {
    wiring.status = { state, text };
    wiring.listeners.forEach((fn) => fn());
  };
  wirings.set(key, wiring);

  wiring.ready = (async () => {
    const sourceField = String(model.get("source_field") || "value");
    const targetField = String(model.get("target_field") || "");
    const both = !!model.get("both");
    // A widget reference (the normal case) or, failing that, an explicit id.
    const sourceRef = model.get("source") || model.get("source_ref");
    const targetRef = model.get("target") || model.get("target_ref");
    try {
      if (!targetField) throw new Error("no target field");
      const transform = compile(model);
      const [source, target] = await Promise.all([
        getWidget(args, sourceRef),
        getWidget(args, targetRef),
      ]);

      let busy = false;
      const copy = (
        from: WidgetHandle,
        fromPath: string,
        to: WidgetHandle,
        toPath: string,
        fn: ((v: unknown) => unknown) | null,
      ): void => {
        if (busy) return;
        try {
          const raw = getByPath(from, fromPath);
          const next = fn ? fn(raw) : raw;
          if (same(next, getByPath(to, toPath))) return;
          busy = true;
          setByPath(to.model, toPath, next);
          to.model.save_changes?.();
        } catch (err) {
          console.error("[manywidgets] link failed:", err);
          setStatus("error", `${describe(model)}: ${(err as Error).message}`);
        } finally {
          busy = false;
        }
      };

      const forward = (): void => copy(source, sourceField, target, targetField, transform);
      offs.push(source.on(sourceField.split(".")[0], forward));
      if (both) {
        const back = (): void => copy(target, targetField, source, sourceField, null);
        offs.push(target.on(targetField.split(".")[0], back));
      }
      forward(); // the target reflects the source from the start, like jsdlink
      if (wiring.status.state !== "error") setStatus("ok", describe(model));
    } catch (err) {
      console.error("[manywidgets] link could not connect:", err);
      setStatus("error", `${describe(model)}: ${(err as Error).message}`);
    }
  })();
  return wiring;
}

function initialize(args: RenderArgs): () => void {
  const wiring = wire(args);
  return () => wiring.dispose();
}

function render(args: RenderArgs & { el: HTMLElement }): () => void {
  const { el } = args;
  const wiring = wire(args); // also covers hosts that render without initialize
  const disposeTheme = applyTheme(el, args.model);
  const line = document.createElement("div");
  line.className = "manywidgets-link mw-status";
  el.appendChild(line);

  const draw = (): void => {
    const { state, text } = wiring.status;
    line.dataset.state = state;
    line.style.display = args.model.get("show_status") === false ? "none" : "";
    line.textContent =
      state === "ok" ? `link: ${text}` : state === "error" ? `link failed: ${text}` : `link: connecting… ${text}`;
  };
  args.model.on?.("change:show_status", draw);
  wiring.listeners.add(draw);
  draw();
  return () => {
    wiring.listeners.delete(draw);
    args.model.off?.("change:show_status", draw);
    disposeTheme();
  };
}

export default { initialize, render };
