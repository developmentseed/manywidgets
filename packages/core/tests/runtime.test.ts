import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyTheme,
  extend,
  fillMount,
  getWidget,
  hook,
  mountChild,
  widget,
  type RenderContext,
} from "@manywidgets/core";
import {
  fakeModel,
  legacyHost,
  liveManager,
  liveWidget,
  mountEl,
  protocolHost,
  staticWidget,
} from "@manywidgets/test-utils";

const flush = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => {
  vi.restoreAllMocks();
  delete (globalThis as Record<string, unknown>).__manywidgets_legacy_warned__;
});

/** Render a widget() definition and hand back the context it saw. */
async function run(
  model: unknown,
  extra: Record<string, unknown> = {},
  body: (ctx: RenderContext) => unknown = () => {},
) {
  let seen!: RenderContext;
  const el = mountEl();
  const def = widget(async (ctx) => {
    seen = ctx;
    return body(ctx) as never;
  });
  const dispose = (await def.render!({ model, el, ...extra })) as () => void;
  return { ctx: seen, el, dispose };
}

describe("widget(): the model facade", () => {
  it("set() writes and saves; object form too", async () => {
    const model = liveWidget("m1", { value: 1, label: "a" });
    const { ctx } = await run(model);
    ctx.model.set("value", 2);
    expect(model.get("value")).toBe(2);
    expect(model.saved).toBe(1);
    ctx.model.set({ value: 3, label: "b" });
    expect(model.get("label")).toBe("b");
    expect(model.saved).toBe(2);
  });

  it('on("name") and on("change:name") both listen, get the new value, and are removed on cleanup', async () => {
    const model = liveWidget("m1", { value: 1 });
    const { ctx, dispose } = await run(model);
    const short = vi.fn();
    const long = vi.fn();
    ctx.model.on("value", short);
    ctx.model.on("change:value", long);
    model.set("value", 5);
    expect(short).toHaveBeenCalledWith(5);
    expect(long).toHaveBeenCalledWith(5);
    // theme_vars listener(s) aside, both user listeners are on change:value
    expect(model.listenerCount("change:value")).toBe(2);
    dispose();
    expect(model.listenerCount("change:value")).toBe(0);
    model.set("value", 6);
    expect(short).toHaveBeenCalledTimes(1);
  });

  it("on() accepts space-separated names and returns an unsubscribe; off() works", async () => {
    const model = liveWidget("m1", { a: 1, b: 1 });
    const { ctx } = await run(model);
    const fn = vi.fn();
    const off = ctx.model.on("a change:b", fn);
    model.set("a", 2);
    model.set("b", 2);
    expect(fn).toHaveBeenCalledTimes(2);
    off();
    model.set("a", 3);
    expect(fn).toHaveBeenCalledTimes(2);

    const other = vi.fn();
    ctx.model.on("a", other);
    ctx.model.off("change:a", other);
    model.set("a", 4);
    expect(other).not.toHaveBeenCalled();
  });

  it("msg:custom listeners receive the message content", async () => {
    const model = liveWidget("m1");
    const { ctx } = await run(model);
    const fn = vi.fn();
    ctx.model.on("msg:custom", fn);
    model.trigger!("msg:custom", { type: "hi" }, []);
    expect(fn).toHaveBeenCalledWith({ type: "hi" }, []);
  });

  it("save_changes() and send() pass through and never throw", async () => {
    const model = fakeModel({ value: 1 }) as ReturnType<typeof fakeModel> & { send?: () => void };
    model.send = () => {
      throw new Error("no kernel");
    };
    const { ctx } = await run(model);
    ctx.model.save_changes();
    expect(model.saved).toBe(1);
    expect(() => ctx.model.send({ a: 1 })).not.toThrow();
  });

  it("a plain anywidget-style body runs unchanged", async () => {
    const model = liveWidget("m1", { value: 1 });
    const { ctx } = await run(model);
    // exactly what the anywidget docs show
    ctx.model.on("change:value", () => {});
    ctx.model.set("value", ctx.model.get("value") + 1);
    ctx.model.save_changes();
    expect(model.get("value")).toBe(2);
  });
});

describe("widget(): context, theme and errors", () => {
  it("applies theme_vars to el and injects the mw-* kit CSS", async () => {
    const model = liveWidget("m1", { theme_vars: { "--mw-color-accent": "red", color: "nope" } });
    const { el, dispose } = await run(model);
    expect(el.style.getPropertyValue("--mw-color-accent")).toBe("red");
    expect(el.style.getPropertyValue("color")).toBe("");
    expect(el.classList.contains("manywidgets-theme")).toBe(true);
    const kit = document.head.querySelector('style[data-manywidgets-css="manywidgets-kit"]');
    expect(kit?.textContent).toContain(".mw-button");
    for (const cls of [".mw-card", ".mw-chip", ".mw-switch", ".mw-tile"]) {
      expect(kit?.textContent).toContain(cls);
    }
    model.set("theme_vars", { "--mw-color-accent": "blue" });
    expect(el.style.getPropertyValue("--mw-color-accent")).toBe("blue");
    dispose();
  });

  it("ctx.theme resolves tokens and notifies on theme change", async () => {
    const model = liveWidget("m1", { theme_vars: {} });
    const { ctx, dispose } = await run(model);
    // jsdom cannot resolve var(); the fallback comes back
    expect(ctx.theme.color("accent", "#123456")).toBe("#123456");
    expect(ctx.theme.font("mono", "monospace")).toBe("monospace");
    expect(typeof ctx.theme.value("--mw-radius-3")).toBe("string");
    const fn = vi.fn();
    ctx.theme.on(fn);
    model.set("theme_vars", { "--mw-color-accent": "green" });
    expect(fn).toHaveBeenCalledTimes(1);
    dispose();
    model.set("theme_vars", {});
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("theme.on reports once when a view rendered detached gets attached", async () => {
    // A live notebook renders before attaching; nothing resolves until then.
    let fire: () => void = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: () => void) {
          fire = cb;
        }
        observe(): void {}
        disconnect = disconnect;
      },
    );
    const el = document.createElement("div"); // not in the document
    const fn = vi.fn();
    const def = widget(({ theme }) => void theme.on(fn));
    const dispose = (await def.render!({ model: liveWidget("m1", { theme_vars: {} }), el })) as () => void;
    fire(); // a resize callback while still detached: ignored
    expect(fn).not.toHaveBeenCalled();
    document.body.append(el);
    fire();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalled();
    dispose();
    el.remove();
    vi.unstubAllGlobals();
  });

  it("runs the returned cleanup and ctx.cleanup() functions, last registered first", async () => {
    const order: string[] = [];
    const { dispose } = await run(liveWidget("m1"), {}, (ctx) => {
      ctx.cleanup(() => order.push("a"));
      ctx.cleanup(() => order.push("b"));
      return () => order.push("returned");
    });
    dispose();
    expect(order).toEqual(["returned", "b", "a"]);
  });

  it("shows a render error as a box naming the widget, and does not throw", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const model = liveWidget("m1", { _anywidget_id: "__main__.Gauge" });
    const { el } = await run(model, {}, () => {
      throw new Error("kaboom");
    });
    const box = el.querySelector(".mw-error")!;
    expect(box.getAttribute("role")).toBe("alert");
    expect(box.textContent).toContain("Gauge failed");
    expect(box.textContent).toContain("kaboom");
  });

  it("shows errors from async render and from listeners", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const model = liveWidget("m1", { value: 1, widget_id: "thing_1" });
    const { ctx, el } = await run(model, {}, async () => {
      await flush();
    });
    expect(el.querySelector(".mw-error")).toBeNull();
    ctx.model.on("value", () => {
      throw new Error("listener broke");
    });
    model.set("value", 2);
    expect(el.querySelector(".mw-error")!.textContent).toContain("listener broke");
    expect(el.querySelector(".mw-error")!.textContent).toContain("thing_1 failed");
  });

  it("rejects a non-function", () => {
    expect(() => widget({} as never)).toThrow(TypeError);
  });
});

describe("widget({ initialize, render })", () => {
  it("initialize gets the model facade (no el), runs without a view, and cleans up", async () => {
    const other = liveWidget("o", { value: 1 });
    const me = liveWidget("me", { other: "IPY_MODEL_o", n: 0 });
    liveManager([other, me]);
    const seen: unknown[] = [];
    let cleaned = 0;
    const def = widget({
      async initialize(ctx) {
        expect("el" in ctx).toBe(false);
        const o = await ctx.model.widget("other");
        o!.on("value", (v: unknown) => seen.push(v));
        ctx.model.on("n", () => o!.set("value", ctx.model.get("n")));
        ctx.cleanup(() => cleaned++);
        return () => cleaned++;
      },
    });
    expect(def.render).toBeUndefined();
    const dispose = (await def.initialize!({ model: me })) as () => void;
    me.set("n", 5);
    expect(other.get("value")).toBe(5);
    expect(other.saved).toBe(1);
    expect(seen).toEqual([5]);
    dispose();
    expect(cleaned).toBe(2);
    me.set("n", 6);
    expect(other.get("value")).toBe(5);
  });

  it("render and initialize are independent; an initialize error is logged, not thrown", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const def = widget({
      initialize() {
        throw new Error("nope");
      },
      render({ el }) {
        el.textContent = "ui";
      },
    });
    const model = fakeModel({ widget_id: "ctl_1" });
    await expect(def.initialize!({ model })).resolves.toBeTypeOf("function");
    expect(String(error.mock.calls[0][0])).toContain("ctl_1");
    const el = mountEl();
    await def.render!({ model, el });
    expect(el.textContent).toBe("ui");
  });

  it("rejects an object with neither function", () => {
    expect(() => widget({} as never)).toThrow(/initialize, render/);
  });
});

describe("other widgets: live (widget_manager)", () => {
  it("model.widget() resolves by model id, never by widget_id", async () => {
    const child = liveWidget("uuid-child", { widget_id: "stat_1", value: 1 });
    const parent = liveWidget("uuid-parent", { child: "IPY_MODEL_uuid-child" });
    const manager = liveManager([child, parent]);
    const { ctx, dispose } = await run(parent);

    const handle = (await ctx.model.widget("child"))!;
    expect(manager.lookups).toEqual(["uuid-child"]);
    expect(handle.model).toBe(child);
    expect(handle.get("value")).toBe(1);

    handle.set("value", 2);
    expect(child.get("value")).toBe(2);
    expect(child.saved).toBe(1);

    const fn = vi.fn();
    handle.on("value", fn);
    child.set("value", 3);
    expect(fn).toHaveBeenCalledWith(3);
    dispose();
    expect(child.listenerCount("change:value")).toBe(0);
  });

  it("handle.send() delivers a msg:custom to that widget locally", async () => {
    const child = liveWidget("c");
    const parent = liveWidget("p", { child: "IPY_MODEL_c" });
    liveManager([child, parent]);
    const { ctx } = await run(parent);
    const got = vi.fn();
    child.on("msg:custom", got);
    (await ctx.model.widget("child"))!.send({ type: "fly-to", zoom: 3 });
    expect(got).toHaveBeenCalledWith({ type: "fly-to", zoom: 3 }, []);
  });

  it("model.widgets() maps a list to an array and a dict to an object", async () => {
    const a = liveWidget("a", { n: 1 });
    const b = liveWidget("b", { n: 2 });
    const parent = liveWidget("p", {
      list: ["IPY_MODEL_a", "IPY_MODEL_b"],
      dict: { first: "IPY_MODEL_a", second: "IPY_MODEL_b" },
      none: null,
    });
    liveManager([a, b, parent]);
    const { ctx } = await run(parent);
    const list = await ctx.model.widgets("list");
    expect(list.map((h: { get(n: string): unknown }) => h.get("n"))).toEqual([1, 2]);
    const dict = await ctx.model.widgets("dict");
    expect(Object.keys(dict)).toEqual(["first", "second"]);
    expect(dict.second.get("n")).toBe(2);
    expect(await ctx.model.widgets("none")).toEqual([]);
    expect(await ctx.model.widget("none")).toBeNull();
  });

  it("mount() creates a view through the manager and removes it on cleanup", async () => {
    const child = liveWidget("c");
    const parent = liveWidget("p", { child: "IPY_MODEL_c" });
    const manager = liveManager([child, parent]);
    const { ctx, dispose } = await run(parent);
    const target = mountEl();
    await (await ctx.model.widget("child"))!.mount(target);
    expect(manager.viewed).toEqual([child]);
    expect(target.querySelector(".fake-view")).not.toBeNull();
    dispose();
    expect(manager.removed).toBe(1);
  });

  it("a missing widget rejects with a readable error", async () => {
    const parent = liveWidget("p", { child: "IPY_MODEL_gone" });
    liveManager([parent]);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { el } = await run(parent, {}, async (ctx) => {
      await ctx.model.widget("child");
    });
    expect(el.querySelector(".mw-error")!.textContent).toContain("widget model not found");
  });
});

describe("other widgets: static host protocol 1", () => {
  it("uses host.getModel and never the widget manager or the page registry", async () => {
    const child = staticWidget("uuid-child", { widget_id: "stat_1", value: 1 });
    const parent = staticWidget("uuid-parent", { child: "IPY_MODEL_uuid-child" });
    const host = protocolHost([child, parent]);
    const manager = liveManager([child, parent]);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { ctx } = await run(parent, { host });

    const handle = (await ctx.model.widget("child"))!;
    expect(host.asked).toEqual(["uuid-child"]);
    expect(manager.lookups).toEqual([]);
    expect(handle.model).toBe(child); // the one canonical object
    expect(warn).not.toHaveBeenCalled();
  });

  it("waits for a widget that registers late", async () => {
    const parent = staticWidget("p", { child: "IPY_MODEL_late" });
    const host = protocolHost([parent]);
    const { ctx } = await run(parent, { host });
    const pending = ctx.model.widget("child");
    await flush();
    host.register(staticWidget("late", { value: 9 }));
    expect((await pending)!.get("value")).toBe(9);
  });

  it("passes the timeout through and rejects when the widget never appears", async () => {
    const parent = staticWidget("p", { child: "IPY_MODEL_never" });
    const { ctx } = await run(parent, { host: protocolHost([parent]) });
    await expect(ctx.model.widget("child", { timeout: 10 })).rejects.toThrow(/timeout/);
  });

  it("mount() uses host.renderChild with the reference, and disposes it", async () => {
    const child = staticWidget("c");
    const parent = staticWidget("p", { child: "IPY_MODEL_c" });
    const host = protocolHost([child, parent]);
    const { ctx, dispose } = await run(parent, { host });
    const target = mountEl();
    await (await ctx.model.widget("child"))!.mount(target);
    expect(host.mounted).toEqual(["c"]);
    dispose();
    expect(host.disposed).toBe(1);
  });

  it("send() reaches msg:custom listeners; set() fires once per real change", async () => {
    const child = staticWidget("c", { value: 1 });
    const parent = staticWidget("p", { child: "IPY_MODEL_c" });
    const { ctx } = await run(parent, { host: protocolHost([child, parent]) });
    const handle = (await ctx.model.widget("child"))!;
    const msg = vi.fn();
    const changed = vi.fn();
    child.on("msg:custom", msg);
    handle.on("value", changed);
    handle.send({ type: "x" });
    handle.set("value", 1); // unchanged
    handle.set("value", 2);
    expect(msg).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledTimes(1);
  });
});

describe("other widgets: legacy static host (plugin <= 0.3.x)", () => {
  it("still resolves, fans writes and messages out to every proxy, and warns once", async () => {
    // Two objects for ONE widget, as old plugins create them.
    const root = fakeModel({ widget_id: "map_1", _myst_root_id: "uuid-map", zoom: 1 });
    const proxy = fakeModel({ zoom: 1 }, { model_id: "uuid-map" });
    const parent = fakeModel({ child: "IPY_MODEL_uuid-map" });
    const { host, cleanup } = legacyHost([root, proxy, parent]);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { ctx } = await run(parent, { host });
      const handle = (await ctx.model.widget("child"))!;
      handle.set("zoom", 4);
      expect(root.get("zoom")).toBe(4);
      expect(proxy.get("zoom")).toBe(4);

      const onRoot = vi.fn();
      const onProxy = vi.fn();
      root.on("msg:custom", onRoot);
      proxy.on("msg:custom", onProxy);
      handle.send({ type: "fly-to" });
      expect(onRoot).toHaveBeenCalledTimes(1);
      expect(onProxy).toHaveBeenCalledTimes(1);

      await ctx.model.widget("child");
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toMatch(/Update the plugin in myst\.yml to v\d+\.\d+\.\d+ or later/);
    } finally {
      cleanup();
    }
  });
});

describe("standalone helpers", () => {
  it("getWidget() works from a plain render, live and static", async () => {
    const child = liveWidget("c", { value: 1 });
    const parent = liveWidget("p", { child: "IPY_MODEL_c" });
    liveManager([child, parent]);
    const live = await getWidget({ model: parent as never }, parent.get("child"));
    expect(live.model).toBe(child);
    const off = live.on("value", () => {});
    expect(child.listenerCount("change:value")).toBe(1);
    off();
    expect(child.listenerCount("change:value")).toBe(0);

    const sChild = staticWidget("sc", { widget_id: "stat_9" });
    const sParent = staticWidget("sp");
    const host = protocolHost([sChild, sParent]);
    expect((await getWidget({ model: sParent as never, host }, "stat_9")).model).toBe(sChild);
  });

  it("getWidget() says what is wrong when it cannot reach anything", async () => {
    await expect(getWidget({ model: fakeModel() as never }, "IPY_MODEL_x")).rejects.toThrow(
      /pass the render arguments/,
    );
    await expect(getWidget({ model: fakeModel() as never }, 42)).rejects.toThrow(
      /not a widget reference/,
    );
  });

  it("mountChild() mounts through the host or the manager", async () => {
    const host = protocolHost();
    const el = mountEl();
    const dispose = await mountChild({ model: fakeModel() as never, host }, "IPY_MODEL_c", el);
    expect(host.mounted).toEqual(["IPY_MODEL_c"]);
    dispose();
    dispose(); // idempotent
    expect(host.disposed).toBe(1);
  });

  it("applyTheme() applies vars + kit CSS for plain render functions", () => {
    const el = mountEl();
    const model = fakeModel({ theme_vars: { "--mw-radius-3": "9px" } });
    const dispose = applyTheme(el, model as never);
    expect(el.style.getPropertyValue("--mw-radius-3")).toBe("9px");
    expect(document.head.querySelector('style[data-manywidgets-css="manywidgets-kit"]')).not.toBeNull();
    dispose();
  });
});

describe("mount fill", () => {
  it("stretches the chain of wrapper elements down to the content, and restores on dispose", () => {
    const el = mountEl();
    el.innerHTML =
      '<style>.x{}</style><div class="view"><div class="root"><div class="deck"><canvas></canvas></div></div></div>';
    const dispose = fillMount(el);
    const [view, root, deck] = [".view", ".root", ".deck"].map(
      (s) => el.querySelector<HTMLElement>(s)!,
    );
    expect(el.classList.contains("mw-fill")).toBe(true);
    for (const node of [view, root, deck]) expect(node.style.height).toBe("100%");
    expect(el.querySelector("canvas")!.style.height).toBe("");
    dispose();
    for (const node of [view, root, deck]) expect(node.style.height).toBe("");
    expect(el.classList.contains("mw-fill")).toBe(false);
  });

  it("stops at a node with several children but still rescues zero-height canvas ancestors", () => {
    const el = mountEl();
    el.innerHTML =
      '<div class="split"><div class="pane a"><canvas></canvas></div><div class="pane b"><canvas></canvas></div></div>';
    fillMount(el);
    expect(el.querySelector<HTMLElement>(".split")!.style.height).toBe("100%");
    // jsdom reports clientHeight 0 for everything, so both panes are stretched
    for (const pane of el.querySelectorAll<HTMLElement>(".pane")) {
      expect(pane.style.height).toBe("100%");
    }
  });

  it("re-runs when the child adds DOM later, and dispatches a resize", async () => {
    const el = mountEl();
    const resized = vi.fn();
    window.addEventListener("resize", resized);
    const dispose = fillMount(el);
    await new Promise((r) => setTimeout(r, 30));
    const before = resized.mock.calls.length;
    expect(before).toBeGreaterThan(0);

    const late = document.createElement("div");
    late.innerHTML = "<canvas></canvas>";
    el.appendChild(late);
    await new Promise((r) => setTimeout(r, 30));
    expect(late.style.height).toBe("100%");
    expect(resized.mock.calls.length).toBeGreaterThan(before);
    dispose();
    window.removeEventListener("resize", resized);
  });

  it("mount(el, { fill: true }) applies it", async () => {
    const child = staticWidget("c");
    const parent = staticWidget("p", { child: "IPY_MODEL_c" });
    const { ctx, dispose } = await run(parent, { host: protocolHost([child, parent]) });
    const target = mountEl();
    await (await ctx.model.widget("child"))!.mount(target, { fill: true });
    const slot = target.querySelector<HTMLElement>(':scope > [data-mw-mount="fill"]')!;
    expect(slot.style.height).toBe("100%");
    expect(slot.classList.contains("mw-fill")).toBe(true);
    dispose();
    expect(target.children.length).toBe(0);
  });

  it("mount() renders into a wrapper it owns: a child cannot clobber the author's element", async () => {
    const child = staticWidget("c");
    const parent = staticWidget("p", { child: "IPY_MODEL_c" });
    const host = protocolHost([child, parent]);
    // A child whose render replaces its element's classes and sets theme vars on it.
    host.renderChild = async (_ref: string, el: HTMLElement) => {
      el.className = "child-root";
      el.style.setProperty("--mw-color-accent", "red");
      return () => {};
    };
    const { ctx, dispose } = await run(parent, { host });
    const target = mountEl();
    target.className = "authors-sized-box";
    const handle = (await ctx.model.widget("child"))!;
    await handle.mount(target, { fill: true });
    await handle.mount(target);
    expect(target.className).toBe("authors-sized-box");
    expect(target.style.getPropertyValue("--mw-color-accent")).toBe("");
    expect(target.style.cssText).toBe("");
    expect(target.querySelectorAll(":scope > .child-root").length).toBe(2);
    dispose();
    expect(target.children.length).toBe(0);
  });
});

describe("extend()", () => {
  const base = {
    render(args: { el: HTMLElement; model: { get(n: string): unknown } }) {
      const format = hook(args, "format") ?? ((v: unknown) => String(v));
      args.el.textContent = String(format(args.model.get("value")));
      return () => {
        args.el.dataset.baseCleaned = "yes";
      };
    },
  };

  it("passes hooks to the parent, then runs the extension's render", async () => {
    const def = extend(base, {
      format: (v: number) => `${v} km`,
      render({ el }) {
        el.dataset.extended = "yes";
        return () => {
          el.dataset.extCleaned = "yes";
        };
      },
    });
    const el = mountEl();
    const dispose = (await def.render!({ model: fakeModel({ value: 3 }), el })) as () => void;
    expect(el.textContent).toBe("3 km");
    expect(el.dataset.extended).toBe("yes");
    dispose();
    expect(el.dataset.baseCleaned).toBe("yes");
    expect(el.dataset.extCleaned).toBe("yes");
  });

  it("the most-derived hook wins when extending twice", async () => {
    const mid = extend(base, { format: (v: number) => `${v} mid` });
    const top = extend(mid, { format: (v: number) => `${v} top` });
    const el = mountEl();
    await top.render!({ model: fakeModel({ value: 1 }), el });
    expect(el.textContent).toBe("1 top");
    const el2 = mountEl();
    await mid.render!({ model: fakeModel({ value: 1 }), el: el2 });
    expect(el2.textContent).toBe("1 mid");
  });

  it("accepts a factory default export and a widget() base; forwards initialize", async () => {
    const init = vi.fn();
    const factory = async () => ({ initialize: init, render: base.render });
    const def = extend(factory, {});
    const model = fakeModel({ value: 2 });
    await def.initialize!({ model });
    expect(init).toHaveBeenCalledTimes(1);
    const el = mountEl();
    await def.render!({ model, el });
    expect(el.textContent).toBe("2");

    const viaWidget = extend(
      widget((ctx) => {
        ctx.el.textContent = String((hook(ctx, "label") ?? (() => "default"))());
      }),
      { label: () => "hooked" },
    );
    const el3 = mountEl();
    await viaWidget.render!({ model: fakeModel(), el: el3 });
    expect(el3.textContent).toBe("hooked");
  });

  it("explains a Base that is not a widget", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const el = mountEl();
    await extend(undefined, {}).render!({ model: fakeModel(), el });
    expect(el.querySelector(".mw-error")!.textContent).toContain("manywidgets:super");
  });
});
