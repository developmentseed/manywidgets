import { describe, expect, it } from "vitest";
import { fakeModel, mountEl, protocolHost, staticWidget } from "@manywidgets/test-utils";
import widget from "../src/index";

const state = (over: Record<string, unknown> = {}) => ({
  layer: "IPY_MODEL_layer1",
  categories: [[0, "Shallow"], [1, "Deep"], [2, "Very deep"]],
  value: [0, 1, 2],
  label: "Depth",
  ...over,
});

describe("LayerFilter", () => {
  it("applies the selection from initialize alone: it works without being displayed", async () => {
    const layer = staticWidget("layer1", { filter_categories: null });
    const host = protocolHost([layer]);
    const model = fakeModel(state({ value: [0, 2] }));
    await widget.initialize!({ model, host });
    expect(layer.get("filter_categories")).toEqual([0, 2]);
    model.set("value", [1]);
    expect(layer.get("filter_categories")).toEqual([1]);
  });

  it("renders a checkbox per category; toggling writes value and reaches the layer", async () => {
    const layer = staticWidget("layer1", { filter_categories: null });
    const host = protocolHost([layer]);
    const model = fakeModel(state());
    const el = mountEl();
    await widget.initialize!({ model, host });
    await widget.render!({ model, el, host });

    const boxes = el.querySelectorAll<HTMLInputElement>(".manywidgets-layerfilter__list input");
    expect(boxes.length).toBe(3);
    expect([...boxes].every((b) => b.checked)).toBe(true);
    expect(el.querySelector(".manywidgets-layerfilter__label")!.textContent).toBe("Depth");

    boxes[1].checked = false; // disable category 1
    boxes[1].dispatchEvent(new Event("change", { bubbles: true }));
    expect(model.get("value")).toEqual([0, 2]);
    expect(layer.get("filter_categories")).toEqual([0, 2]);
  });

  it("checkboxes follow an external change of value", async () => {
    const model = fakeModel(state({ layer: null }));
    const el = mountEl();
    await widget.render!({ model, el });
    model.set("value", [2]);
    const boxes = el.querySelectorAll<HTMLInputElement>(".manywidgets-layerfilter__list input");
    expect([...boxes].map((b) => b.checked)).toEqual([false, false, true]);
  });
});
