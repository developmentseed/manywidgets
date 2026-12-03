import { asNumber, syncCameras, widget } from "@manywidgets/core";

const clamp01 = (n: number): number => Math.max(0, Math.min(1, n));

export default widget(async ({ model, el, cleanup }) => {
  el.classList.add("manywidgets-mapcompare");

  const container = document.createElement("div");
  container.className = "manywidgets-mapcompare__container";
  const applyHeight = (): void => {
    container.style.height = String(model.get("height") || "500px");
  };
  applyHeight();
  model.on("height", applyHeight);

  // before = top (clipped), after = bottom (revealed underneath).
  const bottomCell = document.createElement("div");
  bottomCell.className = "mc__map mc__map--bottom";
  const topCell = document.createElement("div");
  topCell.className = "mc__map mc__map--top";
  const handle = document.createElement("div");
  handle.className = "mc__handle";
  handle.setAttribute("role", "separator");
  handle.setAttribute("aria-label", "Drag to compare maps");

  container.append(bottomCell, topCell, handle);
  el.appendChild(container);

  // ── swipe clip + handle ───────────────────────────────────────────────────
  const isVertical = (): boolean => String(model.get("orientation") || "vertical") !== "horizontal";

  function applyClip(): void {
    const p = clamp01(asNumber(model.get("position"), 0.5));
    const pct = (1 - p) * 100;
    if (isVertical()) {
      // reveal the LEFT fraction p of the top map; handle is a vertical bar.
      topCell.style.clipPath = `inset(0 ${pct}% 0 0)`;
      handle.style.left = `${p * 100}%`;
      handle.style.top = "0";
      handle.classList.remove("mc__handle--horizontal");
    } else {
      // reveal the TOP fraction p of the top map; handle is a horizontal bar.
      topCell.style.clipPath = `inset(0 0 ${pct}% 0)`;
      handle.style.top = `${p * 100}%`;
      handle.style.left = "0";
      handle.classList.add("mc__handle--horizontal");
    }
  }

  function positionFromEvent(ev: PointerEvent): number {
    const rect = container.getBoundingClientRect();
    if (isVertical()) {
      return rect.width ? clamp01((ev.clientX - rect.left) / rect.width) : 0.5;
    }
    return rect.height ? clamp01((ev.clientY - rect.top) / rect.height) : 0.5;
  }

  let dragging = false;
  handle.addEventListener("pointerdown", (ev) => {
    ev.preventDefault();
    dragging = true;
    handle.setPointerCapture?.(ev.pointerId); // unavailable under jsdom; harmless
    handle.classList.add("mc__handle--dragging");
  });
  handle.addEventListener("pointermove", (ev) => {
    if (dragging) model.set("position", positionFromEvent(ev));
  });
  handle.addEventListener("pointerup", (ev) => {
    dragging = false;
    handle.releasePointerCapture?.(ev.pointerId);
    handle.classList.remove("mc__handle--dragging");
  });

  applyClip();
  model.on("position orientation", applyClip);

  // ── the two maps ──────────────────────────────────────────────────────────
  const [before, after] = await Promise.all([model.widget("before"), model.widget("after")]);
  await before?.mount(topCell, { fill: true });
  await after?.mount(bottomCell, { fill: true });

  // ── camera sync ───────────────────────────────────────────────────────────
  // By "fly-to" message, not by copying `view_state`: a lonboard map does not
  // reliably move when its trait is written from outside (see syncCameras).
  let stopSync: (() => void) | null = null;
  const applySync = (): void => {
    stopSync?.();
    stopSync =
      before && after && model.get("sync_views") !== false ? syncCameras([before, after]) : null;
  };
  applySync();
  model.on("sync_views", applySync);
  cleanup(() => stopSync?.());
});
