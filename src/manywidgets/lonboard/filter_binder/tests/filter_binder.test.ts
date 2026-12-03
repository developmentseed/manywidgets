import { describe, expect, it } from "vitest";
import { fakeModel, mountEl, protocolHost, staticWidget } from "@manywidgets/test-utils";
import widget from "../src/index";

const state = (over: Record<string, unknown> = {}) => ({
  source: "IPY_MODEL_rs1",
  layer: "IPY_MODEL_layer1",
  low_field: "low",
  high_field: "high",
  filter_field: "filter_range",
  label: "",
  show_status: true,
  ...over,
});

describe("FilterBinder", () => {
  it("binds from initialize alone: it works without being displayed", async () => {
    const slider = staticWidget("rs1", { low: 10, high: 90 });
    const layer = staticWidget("layer1", { filter_range: null });
    const host = protocolHost([slider, layer]);
    const model = fakeModel(state());

    const dispose = await widget.initialize!({ model, host });
    expect(layer.get("filter_range")).toEqual([10, 90]);
    slider.set("high", 50);
    expect(layer.get("filter_range")).toEqual([10, 50]);

    (dispose as () => void)();
    slider.set("high", 20);
    expect(layer.get("filter_range")).toEqual([10, 50]);
  });

  it("writes to every layer when given a list of layers", async () => {
    const slider = staticWidget("rs1", { low: 5, high: 25 });
    const layerA = staticWidget("layerA", { filter_range: null });
    const layerB = staticWidget("layerB", { filter_range: null });
    const host = protocolHost([slider, layerA, layerB]);
    const model = fakeModel(state({ layer: ["IPY_MODEL_layerA", "IPY_MODEL_layerB"] }));

    await widget.initialize!({ model, host });
    slider.set("high", 15);
    expect(layerA.get("filter_range")).toEqual([5, 15]);
    expect(layerB.get("filter_range")).toEqual([5, 15]);
  });

  it("a Slider source: low_field == high_field == value", async () => {
    const slider = staticWidget("rs1", { value: 7 });
    const layer = staticWidget("layer1", { filter_range: null });
    const host = protocolHost([slider, layer]);
    await widget.initialize!({ model: fakeModel(state({ low_field: "value", high_field: "value" })), host });
    expect(layer.get("filter_range")).toEqual([7, 7]);
  });

  it("displayed: a themable one-line status that follows the source", async () => {
    const slider = staticWidget("rs1", { low: 10, high: 90 });
    const host = protocolHost([slider, staticWidget("layer1", {})]);
    const model = fakeModel(state());
    const el = mountEl();
    await widget.render!({ model, el, host });

    const status = el.querySelector<HTMLElement>(".manywidgets-filterbinder")!;
    expect(status.classList.contains("mw-status")).toBe(true);
    expect(status.getAttribute("style") ?? "").not.toContain("font");
    expect(status.textContent).toBe("filter: low/high → filter_range [10, 90]");
    slider.set("low", 20);
    expect(status.textContent).toBe("filter: low/high → filter_range [20, 90]");
  });

  it("show_status=False hides the status", async () => {
    const host = protocolHost([staticWidget("rs1", { low: 1, high: 2 }), staticWidget("layer1", {})]);
    const model = fakeModel(state({ show_status: false }));
    const el = mountEl();
    await widget.render!({ model, el, host });
    const status = el.querySelector<HTMLElement>(".manywidgets-filterbinder")!;
    expect(status.style.display).toBe("none");
    model.set("show_status", true);
    expect(status.style.display).toBe("");
  });
});
