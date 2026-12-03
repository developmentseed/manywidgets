import { describe, expect, it } from "vitest";
import { fakeModel, liveManager, liveWidget, mountEl, protocolHost, staticWidget } from "@manywidgets/test-utils";
import widget from "../src/index";

const NYC = { label: "NYC", longitude: -74, latitude: 40.7, zoom: 10 };
const LDN = { label: "London", longitude: -0.12, latitude: 51.5, zoom: 9 };
const state = (over: Record<string, unknown> = {}) => ({ map: "IPY_MODEL_map1", locations: [NYC, LDN], duration: 4000, label: "", ...over });

describe("MapFlyer", () => {
  it("renders one button per location and labels them", async () => {
    const host = protocolHost([staticWidget("map1")]);
    const el = mountEl();
    await widget.render!({ model: fakeModel(state()), el, host });
    const buttons = el.querySelectorAll<HTMLButtonElement>(".manywidgets-mapflyer__button");
    expect([...buttons].map((b) => b.textContent)).toEqual(["NYC", "London"]);
  });

  it("delivers lonboard's fly-to message to the map on click (static)", async () => {
    const map = staticWidget("map1");
    const host = protocolHost([map]);
    const received: unknown[] = [];
    map.on("msg:custom", (m) => received.push(m));
    const el = mountEl();
    await widget.render!({ model: fakeModel(state({ locations: [NYC], duration: 2000 })), el, host });

    el.querySelector<HTMLButtonElement>(".manywidgets-mapflyer__button")!.click();
    expect(received).toEqual([
      { type: "fly-to", transitionDuration: 2000, longitude: -74, latitude: 40.7, zoom: 10 },
    ]);
  });

  it("delivers it in a live kernel too", async () => {
    const map = liveWidget("map1");
    const model = liveWidget("flyer", state({ locations: [LDN] }));
    liveManager([map, model]);
    let got: unknown;
    map.on("msg:custom", (m) => (got = m));
    const el = mountEl();
    await widget.render!({ model, el });
    el.querySelector<HTMLButtonElement>(".manywidgets-mapflyer__button")!.click();
    expect(got).toMatchObject({ type: "fly-to", transitionDuration: 4000, longitude: -0.12 });
  });

  it("rebuilds buttons when locations change", async () => {
    const host = protocolHost([staticWidget("map1")]);
    const model = fakeModel(state({ locations: [NYC] }));
    const el = mountEl();
    await widget.render!({ model, el, host });
    expect(el.querySelectorAll(".manywidgets-mapflyer__button")).toHaveLength(1);
    model.set("locations", [NYC, LDN]);
    expect(el.querySelectorAll(".manywidgets-mapflyer__button")).toHaveLength(2);
  });
});
