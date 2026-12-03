import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fakeModel,
  legacyHost,
  liveManager,
  liveWidget,
  mountEl,
  protocolHost,
  staticWidget,
} from "@manywidgets/test-utils";
import widget from "../src/index";

const flush = () => new Promise((r) => setTimeout(r, 0));
let n = 0;
/** State of a Link model; each gets its own widget_id like the Python side gives. */
const linkState = (over: Record<string, unknown>) => ({
  widget_id: `link_${++n}`,
  source: null,
  target: null,
  source_ref: "",
  target_ref: "",
  source_field: "value",
  target_field: "value",
  js: "",
  both: false,
  label: "",
  theme_vars: {},
  ...over,
});

afterEach(() => {
  vi.restoreAllMocks();
  delete (globalThis as Record<string, unknown>).__manywidgets_legacy_warned__;
});

describe("Link: live kernel", () => {
  it("links by MODEL id in initialize, with no display (the Binder live bug)", async () => {
    // The widget manager only knows model ids; a widget_id lookup rejects.
    const source = liveWidget("uuid-src", { widget_id: "slider_1", value: 5 });
    const target = liveWidget("uuid-dst", { widget_id: "chart_1", height: 0 });
    const model = liveWidget("uuid-link", linkState({
      source: "IPY_MODEL_uuid-src",
      target: "IPY_MODEL_uuid-dst",
      target_field: "height",
      js: "v * 100 + 200",
    }));
    const manager = liveManager([source, target, model]);

    const dispose = widget.initialize({ model } as never);
    await flush();
    expect(manager.lookups.sort()).toEqual(["uuid-dst", "uuid-src"]);
    expect(target.get("height")).toBe(700); // applied immediately
    expect(target.saved).toBe(1); // synced to the kernel

    source.set("value", 3);
    expect(target.get("height")).toBe(500);

    dispose();
    source.set("value", 9);
    expect(target.get("height")).toBe(500);
  });

  it("writes a dotted target path by merging into the parent dict", async () => {
    const source = liveWidget("s", { value: 4 });
    const target = liveWidget("t", { view_state: { zoom: 1, pitch: 30 } });
    const model = liveWidget("l", linkState({
      source: "IPY_MODEL_s",
      target: "IPY_MODEL_t",
      target_field: "view_state.zoom",
    }));
    liveManager([source, target, model]);
    widget.initialize({ model } as never);
    await flush();
    expect(target.get("view_state")).toEqual({ zoom: 4, pitch: 30 });
  });

  it("reads a dotted source path and links both ways without looping", async () => {
    const a = liveWidget("a", { view_state: { zoom: 2 } });
    const b = liveWidget("b", { value: 0 });
    const model = liveWidget("l", linkState({
      source: "IPY_MODEL_a",
      target: "IPY_MODEL_b",
      source_field: "view_state.zoom",
      both: true,
    }));
    liveManager([a, b, model]);
    widget.initialize({ model } as never);
    await flush();
    expect(b.get("value")).toBe(2);
    b.set("value", 7);
    expect(a.get("view_state")).toEqual({ zoom: 7 });
    a.set("view_state", { zoom: 9 });
    expect(b.get("value")).toBe(9);
  });

  it("render after initialize reuses the wiring and shows a status line", async () => {
    const source = liveWidget("s", { value: 1 });
    const target = liveWidget("t", { value: 0 });
    const state = linkState({ source: "IPY_MODEL_s", target: "IPY_MODEL_t", js: "v + 1" });
    // live anywidget hands initialize and render DIFFERENT model wrappers
    const forInit = liveWidget("l", state);
    const forRender = liveWidget("l", state);
    const manager = liveManager([source, target, forInit, forRender]);
    widget.initialize({ model: forInit } as never);
    const el = mountEl();
    widget.render({ model: forRender, el } as never);
    await flush();
    expect(manager.lookups.length).toBe(2); // wired once
    expect(source.listenerCount("change:value")).toBe(1);
    expect(el.textContent).toContain("link: value → value");
    expect(el.textContent).toContain("v + 1");
  });

  it("reports a missing widget in the status line instead of throwing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const model = liveWidget("l", linkState({ source: "IPY_MODEL_gone", target: "IPY_MODEL_gone" }));
    liveManager([model]);
    const el = mountEl();
    widget.render({ model, el } as never);
    await flush();
    expect(el.textContent).toContain("link failed");
    expect(el.querySelector<HTMLElement>(".manywidgets-link")!.dataset.state).toBe("error");
  });

  it("reports a broken js expression", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const source = liveWidget("s", { value: 1 });
    const target = liveWidget("t", { value: 0 });
    const model = liveWidget("l", linkState({ source: "IPY_MODEL_s", target: "IPY_MODEL_t", js: "v +" }));
    liveManager([source, target, model]);
    const el = mountEl();
    widget.render({ model, el } as never);
    await flush();
    expect(el.textContent).toContain("link failed");
    expect(target.get("value")).toBe(0);
  });
});

describe("Link: static export", () => {
  it("protocol 1: resolves through host.getModel, including explicit widget_id strings", async () => {
    const source = staticWidget("uuid-s", { widget_id: "slider_1", value: 2 });
    const target = staticWidget("uuid-t", { widget_id: "stat_1", value: 0 });
    const model = staticWidget("uuid-l", linkState({
      source_ref: "slider_1",
      target_ref: "stat_1",
      js: "v * 10",
    }));
    const host = protocolHost([source, target, model]);
    widget.initialize({ model, host } as never);
    await flush();
    expect(host.asked.sort()).toEqual(["slider_1", "stat_1"]);
    expect(target.get("value")).toBe(20);
    source.set("value", 3);
    expect(target.get("value")).toBe(30);
  });

  it("legacy plugin (<= 0.3.x): a displayed link still works through the page registry", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const source = fakeModel({ widget_id: "slider_1", _myst_root_id: "uuid-s", value: 5 });
    const target = fakeModel({ widget_id: "stat_1", _myst_root_id: "uuid-t", value: 0 });
    const model = fakeModel(linkState({
      source: "IPY_MODEL_uuid-s",
      target: "IPY_MODEL_uuid-t",
      js: "v * 100 + 200",
    }));
    const { host, cleanup } = legacyHost([source, target, model]);
    try {
      const el = mountEl();
      widget.render({ model, el, host } as never);
      await flush();
      expect(target.get("value")).toBe(700);
      source.set("value", 3);
      expect(target.get("value")).toBe(500);
      expect(el.textContent).toContain("link:");
    } finally {
      cleanup();
    }
  });
});
