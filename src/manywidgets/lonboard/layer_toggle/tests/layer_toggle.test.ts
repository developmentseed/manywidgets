import { describe, expect, it } from "vitest";
import { fakeModel, liveManager, liveWidget, mountEl, protocolHost, staticWidget } from "@manywidgets/test-utils";
import widget from "../src/index";

const state = (over: Record<string, unknown> = {}) => ({ layer: "IPY_MODEL_layer1", value: true, label: "Buildings", ...over });

describe("LayerToggle", () => {
  it("drives the layer from initialize alone: it works without being displayed (static)", async () => {
    const layer = staticWidget("layer1", { visible: true });
    const host = protocolHost([layer]);
    const model = fakeModel(state({ value: false }));

    const dispose = await widget.initialize!({ model, host });
    expect(layer.get("visible")).toBe(false);
    model.set("value", true);
    expect(layer.get("visible")).toBe(true);

    (dispose as () => void)();
    model.set("value", false);
    expect(layer.get("visible")).toBe(true); // listener removed with the model
  });

  it("works in a live kernel (widget manager, model id)", async () => {
    const layer = liveWidget("layer1", { visible: true });
    const model = liveWidget("toggle", state({ value: false }));
    liveManager([layer, model]);
    await widget.initialize!({ model });
    expect(layer.get("visible")).toBe(false);
    expect(layer.saved).toBe(1);
  });

  it("the switch writes value (which initialize forwards) and follows external changes", async () => {
    const layer = staticWidget("layer1", { visible: true });
    const host = protocolHost([layer]);
    const model = fakeModel(state());
    const el = mountEl();
    await widget.initialize!({ model, host });
    await widget.render!({ model, el, host });

    const input = el.querySelector<HTMLInputElement>(".manywidgets-layertoggle__input")!;
    expect(el.querySelector(".manywidgets-layertoggle__label")!.textContent).toBe("Buildings");
    input.checked = false;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(model.get("value")).toBe(false);
    expect(layer.get("visible")).toBe(false);

    model.set("value", true);
    expect(input.checked).toBe(true);
  });

  it("applies theme=/style=", async () => {
    const el = mountEl();
    const model = fakeModel(state({ layer: null, theme_vars: { "--mw-color-accent": "green" } }));
    await widget.render!({ model, el });
    expect(el.style.getPropertyValue("--mw-color-accent")).toBe("green");
  });
});
