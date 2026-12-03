import { describe, expect, it } from "vitest";
import { fakeModel, mountEl, protocolHost, staticWidget } from "@manywidgets/test-utils";
import widget from "../src/index";

const V1 = { longitude: 1, latitude: 2, zoom: 3 };
const V2 = { longitude: 10, latitude: 20, zoom: 5 };

function setup(state: Record<string, unknown> = {}, before = {}, after = {}) {
  const beforeMap = staticWidget("beforeMap", before);
  const afterMap = staticWidget("afterMap", after);
  const host = protocolHost([beforeMap, afterMap]);
  const el = mountEl();
  const model = fakeModel({
    before: "IPY_MODEL_beforeMap",
    after: "IPY_MODEL_afterMap",
    position: 0.5,
    orientation: "vertical",
    sync_views: true,
    height: "500px",
    initial_view: "before",
    ...state,
  });
  return { beforeMap, afterMap, host, el, model, cleanup: () => {} };
}

/** The "fly-to" messages a map receives. */
function messages(m: ReturnType<typeof fakeModel>): unknown[] {
  const got: unknown[] = [];
  m.on("msg:custom", (msg) => got.push(msg));
  return got;
}

describe("MapCompare", () => {
  it("mounts before on top and after on bottom, with a handle and clip", async () => {
    const { host, el, model, cleanup } = setup();
    const dispose = (await widget.render!({ model, el, host })) as () => void;

    const top = el.querySelector<HTMLElement>(".mc__map--top")!;
    const bottom = el.querySelector<HTMLElement>(".mc__map--bottom")!;
    const handle = el.querySelector<HTMLElement>(".mc__handle")!;
    expect(top.querySelector("[data-child]")!.getAttribute("data-child")).toBe("beforeMap");
    expect(bottom.querySelector("[data-child]")!.getAttribute("data-child")).toBe("afterMap");
    expect(handle).toBeTruthy();
    // 50% → reveal left half of top map.
    expect(top.style.clipPath).toBe("inset(0 50% 0 0)");
    expect(handle.style.left).toBe("50%");
    dispose();
    cleanup();
  });

  it("re-applies the clip when position changes (slider-driven)", async () => {
    const { host, el, model, cleanup } = setup();
    const dispose = (await widget.render!({ model, el, host })) as () => void;
    model.set("position", 0.25);
    const top = el.querySelector<HTMLElement>(".mc__map--top")!;
    expect(top.style.clipPath).toBe("inset(0 75% 0 0)");
    expect(el.querySelector<HTMLElement>(".mc__handle")!.style.left).toBe("25%");
    dispose();
    cleanup();
  });

  it("switches axis for horizontal orientation", async () => {
    const { host, el, model, cleanup } = setup({ orientation: "horizontal" });
    const dispose = (await widget.render!({ model, el, host })) as () => void;
    const top = el.querySelector<HTMLElement>(".mc__map--top")!;
    const handle = el.querySelector<HTMLElement>(".mc__handle")!;
    expect(top.style.clipPath).toBe("inset(0 0 50% 0)");
    expect(handle.classList.contains("mc__handle--horizontal")).toBe(true);
    expect(handle.style.top).toBe("50%");
    dispose();
    cleanup();
  });

  it("updates position on drag, saving as it goes", async () => {
    const { host, el, model, cleanup } = setup();
    const dispose = (await widget.render!({ model, el, host })) as () => void;
    const container = el.querySelector<HTMLElement>(".manywidgets-mapcompare__container")!;
    const handle = el.querySelector<HTMLElement>(".mc__handle")!;
    // jsdom returns a zero rect; provide a real one so position math works.
    container.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 200, height: 100, right: 200, bottom: 100 }) as DOMRect;

    const savedBefore = model.saved;
    handle.dispatchEvent(new MouseEvent("pointerdown", { clientX: 100, bubbles: true }));
    handle.dispatchEvent(new MouseEvent("pointermove", { clientX: 50, bubbles: true }));
    expect(model.get("position")).toBeCloseTo(0.25);
    expect(el.querySelector<HTMLElement>(".mc__map--top")!.style.clipPath).toBe("inset(0 75% 0 0)");
    expect(model.saved).toBe(savedBefore + 1);
    handle.dispatchEvent(new MouseEvent("pointerup", { clientX: 50, bubbles: true }));
    handle.dispatchEvent(new MouseEvent("pointermove", { clientX: 150, bubbles: true }));
    expect(model.get("position")).toBeCloseTo(0.25); // not dragging any more
    dispose();
    cleanup();
  });

  it("moves the other map with a zero-duration fly-to when one is panned; no echo loop", async () => {
    const { beforeMap, afterMap, host, el, model } = setup({}, { view_state: V1 }, { view_state: V1 });
    const dispose = await widget.render!({ model, el, host });
    const toBefore = messages(beforeMap);
    const toAfter = messages(afterMap);

    beforeMap.set("view_state", V2); // the user pans the before map
    expect(toAfter).toEqual([{ type: "fly-to", transitionDuration: 0, ...V2 }]);
    // lonboard then writes the after map's trait (the echo): nothing is sent back.
    afterMap.set("view_state", V2);
    expect(toBefore).toEqual([]);
    expect(toAfter).toHaveLength(1);
    (dispose as () => void)();
  });

  it("syncs in the other direction too, and never writes view_state itself", async () => {
    const { beforeMap, afterMap, host, el, model } = setup({}, { view_state: V1 }, { view_state: V1 });
    const dispose = await widget.render!({ model, el, host });
    const toBefore = messages(beforeMap);
    afterMap.set("view_state", V2);
    expect(toBefore).toEqual([{ type: "fly-to", transitionDuration: 0, ...V2 }]);
    expect(beforeMap.get("view_state")).toEqual(V1); // the map itself reports where it is
    (dispose as () => void)();
  });

  it("sync_views=False sends nothing; turning it on starts syncing; dispose stops it", async () => {
    const { beforeMap, afterMap, host, el, model } = setup({ sync_views: false }, { view_state: V1 }, { view_state: V1 });
    const dispose = await widget.render!({ model, el, host });
    const toAfter = messages(afterMap);
    beforeMap.set("view_state", V2);
    expect(toAfter).toEqual([]);

    model.set("sync_views", true);
    beforeMap.set("view_state", { ...V2, zoom: 6 });
    expect(toAfter).toHaveLength(1);

    (dispose as () => void)();
    beforeMap.set("view_state", { ...V2, zoom: 7 });
    expect(toAfter).toHaveLength(1);
  });

  it("mounts both maps with fill (no CSS height hacks needed)", async () => {
    const { host, el, model } = setup();
    await widget.render!({ model, el, host });
    expect(!!el.querySelector('.mc__map--top > [data-mw-mount="fill"]')).toBe(true);
    expect(!!el.querySelector('.mc__map--bottom > [data-mw-mount="fill"]')).toBe(true);
  });
});
