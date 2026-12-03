// Mounting another widget inside your own DOM.

import { type AnyModel, type RenderArgs, ensureShadowCss, renderChild } from "./core";

export interface MountOptions {
  /**
   * Make the child fill the mount element (width and height). The mount element
   * itself must have a size (a fixed height, a grid/flex cell, `inset: 0`, …).
   */
  fill?: boolean;
}

const FILL_CSS = `
.mw-fill { position: relative; min-width: 0; min-height: 0; }
.mw-fill > .mw-fill__wrap, .mw-fill .mw-fill__wrap { width: 100%; height: 100%; box-sizing: border-box; }
`;

/** Elements that are content, not wrappers: never descend into or stretch past them. */
const LEAF_TAGS = new Set(["CANVAS", "IFRAME", "IMG", "SVG", "VIDEO", "OBJECT", "EMBED"]);
/** Elements that take no space and are ignored when looking for "the only child". */
const INVISIBLE_TAGS = new Set(["STYLE", "SCRIPT", "LINK", "TEMPLATE"]);

function layoutChildren(node: Element): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (const child of Array.from(node.children)) {
    if (INVISIBLE_TAGS.has(child.tagName.toUpperCase())) continue;
    const h = child as HTMLElement;
    if (h.style && h.style.display === "none") continue; // hidden probes
    out.push(h);
  }
  return out;
}

/**
 * Stretch the wrappers between `el` and the child's real content.
 *
 * A mounted widget arrives wrapped in elements the author never sees (the
 * widget view's root, the host's container, the child's own root). None of
 * them has a height, so a WebGL canvas or map inside collapses to 0px even
 * though `el` is sized. Two passes fix that without the author's help:
 *
 *   1. follow the chain of only-children down from `el` and give each wrapper
 *      `height: 100%`;
 *   2. for every canvas below `el`, stretch any ancestor that is still 0px tall.
 *
 * Returns true if it changed anything (so the caller can fire a resize).
 */
function stretchWrappers(el: HTMLElement, touched: Map<HTMLElement, string>): boolean {
  let changed = false;
  const stretch = (node: HTMLElement): void => {
    if (touched.has(node)) return;
    touched.set(node, node.style.height);
    node.classList.add("mw-fill__wrap");
    node.style.height = "100%";
    changed = true;
  };

  let node: HTMLElement = el;
  for (let depth = 0; depth < 12; depth++) {
    const kids = layoutChildren(node);
    if (kids.length !== 1) break;
    const only = kids[0];
    if (LEAF_TAGS.has(only.tagName.toUpperCase())) break;
    stretch(only);
    node = only;
  }

  for (const canvas of Array.from(el.querySelectorAll("canvas"))) {
    let up = canvas.parentElement;
    while (up && up !== el) {
      if (up.clientHeight === 0) stretch(up);
      up = up.parentElement;
    }
  }
  return changed;
}

/**
 * Keep a mounted child filling `el`. Returns a dispose function.
 *
 * Re-runs when the child adds DOM (maps and charts mount late) and tells
 * size-caching renderers (deck.gl, MapLibre, Chart.js) to re-measure by
 * dispatching a window `resize` once layout has settled. Observers, not timers.
 */
export function fillMount(el: HTMLElement): () => void {
  ensureShadowCss(el, FILL_CSS, "manywidgets-fill");
  el.classList.add("mw-fill");
  const touched = new Map<HTMLElement, string>();
  const win = el.ownerDocument.defaultView ?? window;
  const raf: (fn: () => void) => number =
    typeof win.requestAnimationFrame === "function"
      ? (fn) => win.requestAnimationFrame(fn)
      : (fn) => win.setTimeout(fn, 0);

  let disposed = false;
  let scheduled = false;
  let kick = false;
  const settle = (resize: boolean): void => {
    kick = kick || resize;
    if (scheduled || disposed) return;
    scheduled = true;
    raf(() => {
      scheduled = false;
      if (disposed) return;
      const changed = stretchWrappers(el, touched);
      if (changed || kick) win.dispatchEvent(new Event("resize"));
      kick = false;
    });
  };

  if (stretchWrappers(el, touched)) kick = true;
  settle(true);

  const mutations =
    typeof MutationObserver !== "undefined" ? new MutationObserver(() => settle(false)) : null;
  mutations?.observe(el, { childList: true, subtree: true });

  let lastW = -1;
  let lastH = -1;
  const sizes =
    typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(() => {
          const w = el.clientWidth;
          const h = el.clientHeight;
          if (w === lastW && h === lastH) return;
          lastW = w;
          lastH = h;
          settle(true);
        })
      : null;
  sizes?.observe(el);

  return () => {
    disposed = true;
    mutations?.disconnect();
    sizes?.disconnect();
    el.classList.remove("mw-fill");
    for (const [node, height] of touched) {
      node.style.height = height;
      node.classList.remove("mw-fill__wrap");
    }
    touched.clear();
  };
}

/**
 * Render a referenced widget into `el`. Returns a dispose function.
 *
 * Standalone form for authors who keep a plain `export default { render }`:
 * pass your render arguments as `args`. Inside `widget()` use
 * `(await model.widget("trait")).mount(el)` instead.
 *
 * Static export: the plugin host renders the child (and injects its CSS).
 * Live: a view is created through the widget manager.
 */
export async function mountChild(
  args: RenderArgs,
  ref: string | AnyModel,
  el: HTMLElement,
  { fill = false }: MountOptions = {},
): Promise<() => void> {
  // The child renders into a wrapper the runtime owns, never onto `el`
  // itself: a child's render may replace its element's class list or set
  // theme variables on it, and `el` (with its size and classes) is the
  // caller's. Inline styles, because a class could be wiped the same way.
  const slot = el.ownerDocument.createElement("div");
  slot.dataset.mwMount = fill ? "fill" : "";
  slot.style.cssText = fill
    ? "width:100%;height:100%;position:relative;min-width:0;min-height:0;box-sizing:border-box;"
    : "display:contents;";
  el.appendChild(slot);

  let disposeChild: () => void;
  try {
    disposeChild = await renderChild(args, ref, slot);
  } catch (err) {
    slot.remove();
    throw err;
  }
  const disposeFill = fill ? fillMount(slot) : null;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    disposeFill?.();
    disposeChild();
    slot.remove();
  };
}
