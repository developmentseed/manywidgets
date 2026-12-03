import { type RenderArgs, mountChild, widget } from "@manywidgets/core";

// Page-global claim flag so a bare `?fullscreen` / `?fullscreen=true` URL opens
// only the FIRST Fullscreen widget that renders, not every one on the page.
const URL_CLAIM = "__mw_fullscreen_url_claimed";

export default widget(async ({ model, el, host, cleanup }) => {
  el.classList.add("manywidgets-fullscreen");

  const inlineWrap = document.createElement("div");
  inlineWrap.className = "mwfs__inline";
  const slot = document.createElement("div");
  slot.className = "mwfs__slot";
  const expandBtn = document.createElement("button");
  expandBtn.type = "button";
  expandBtn.className = "mwfs__expand";
  expandBtn.textContent = "⛶";
  expandBtn.setAttribute("aria-label", "Enter fullscreen");
  inlineWrap.append(slot, expandBtn);

  const overlay = document.createElement("div");
  overlay.className = "mwfs__overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "mwfs__close";
  closeBtn.textContent = "✕";
  closeBtn.setAttribute("aria-label", "Close fullscreen");
  const content = document.createElement("div");
  content.className = "mwfs__content";
  overlay.append(closeBtn, content);

  el.append(inlineWrap, overlay);

  const args: RenderArgs = { model: model.model, host };
  if (model.get("child")) cleanup(await mountChild(args, model.get("child"), slot));

  // Lazy, memoised mount of the alternate fullscreen layout: mounted on first
  // open, kept afterwards. The memoised promise means a fast open/close/open
  // can never double-mount.
  let altMount: Promise<void> | null = null;
  const hasAlt = (): boolean => !!model.get("fullscreen");
  const ensureAlt = (): Promise<void> =>
    (altMount ??= mountChild(args, model.get("fullscreen"), content).then(cleanup, (err: unknown) => {
      altMount = null; // let a later open retry instead of caching the failure
      console.warn("[manywidgets:fullscreen] fullscreen layout failed to render:", err);
    }));

  const doc = el.ownerDocument;
  const win = doc.defaultView ?? window;

  // Deep-linking is static-export only: in a live kernel (JupyterLab, VS Code)
  // the page URL is the notebook's and must not be touched.
  const isStatic = !!host;
  const widgetId = String(model.get("widget_id") || "");

  const reflectUrl = (isOpen: boolean): void => {
    if (!isStatic || !widgetId) return;
    try {
      const url = new URL(win.location.href);
      if (isOpen) url.searchParams.set("fullscreen", widgetId);
      else url.searchParams.delete("fullscreen");
      // replaceState, not pushState: no history spam, no popstate handling.
      // (Needs static-export plugin >= v0.3.2, which scopes its per-page widget
      // registry by the URL without query/fragment; older versions lost the
      // registry after this call.)
      win.history.replaceState(win.history.state, "", url.toString());
    } catch {
      // Sandboxed iframes can forbid history access.
    }
  };

  // Size-caching children (deck.gl/lonboard; Chart.js self-heals anyway via
  // responsive:true) re-measure after the overlay lays out.
  const kickResize = (): void => {
    if (win.requestAnimationFrame) {
      win.requestAnimationFrame(() => win.dispatchEvent(new Event("resize")));
    } else {
      win.dispatchEvent(new Event("resize"));
    }
  };

  function onKeydown(ev: KeyboardEvent): void {
    if (ev.key === "Escape") setOpen(false);
  }

  // Idempotent, trait-driven state machine: buttons/Esc only write the trait;
  // this single change:is_open listener does all DOM work, so Python-driven and
  // click-driven opens share one code path.
  // reflectReady stays false through the initial sync: a widget exported with
  // is_open=True must open on load WITHOUT rewriting the page URL — only
  // toggles after render (clicks, deep link, kernel writes) touch the URL.
  let reflectReady = false;
  let isOpen = false;
  function sync(): void {
    const want = !!model.get("is_open");
    if (want === isOpen) return;
    isOpen = want;
    el.classList.toggle("mwfs--open", want);
    if (reflectReady) reflectUrl(want);
    if (want) {
      // With no alternate layout, re-parent the live inline DOM instead of
      // re-rendering: renderChild has no remount primitive, and moving the
      // node preserves canvas/WebGL state.
      if (hasAlt()) void ensureAlt();
      else content.appendChild(slot);
      doc.addEventListener("keydown", onKeydown);
    } else {
      if (!hasAlt()) inlineWrap.insertBefore(slot, expandBtn);
      doc.removeEventListener("keydown", onKeydown);
    }
    kickResize();
  }

  function setOpen(value: boolean): void {
    model.set("is_open", value);
  }

  expandBtn.addEventListener("click", () => setOpen(true));
  closeBtn.addEventListener("click", () => setOpen(false));
  model.on("is_open", sync);
  sync(); // honour is_open=True at construction time (no URL write)
  reflectReady = true;

  // Deep link: `?fullscreen=<widget_id>` opens this widget; a bare
  // `?fullscreen` / `?fullscreen=true` opens the page's first Fullscreen
  // widget. reflectUrl then normalizes the URL to the concrete widget_id, so
  // the address bar is always copyable as a deterministic link.
  if (isStatic) {
    let param: string | null = null;
    try {
      param = new URL(win.location.href).searchParams.get("fullscreen");
    } catch {
      // Unparseable location (unlikely) — no deep link.
    }
    if (param !== null && !model.get("is_open")) {
      const g = globalThis as Record<string, unknown>;
      if (param === widgetId && widgetId) {
        setOpen(true);
      } else if ((param === "" || param === "true") && !g[URL_CLAIM]) {
        g[URL_CLAIM] = true;
        setOpen(true);
      }
    }
  }

  cleanup(() => {
    doc.removeEventListener("keydown", onKeydown);
    overlay.remove();
  });
});
