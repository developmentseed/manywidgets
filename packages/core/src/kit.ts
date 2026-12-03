// The `mw-*` UI kit: a few class names that make a custom widget look like a
// built-in without writing CSS. Everything is built on the `--mw-*` theme
// tokens, so `theme=` / `style=` and dark mode apply automatically.
//
//   <button class="mw-button">            primary action
//   <button class="mw-button mw-button--quiet">   secondary action
//   <div class="mw-card">                 bordered panel
//   <button class="mw-chip" aria-pressed="true">  toggleable pill
//   <input type="checkbox" class="mw-switch">     on/off switch
//   <div class="mw-tile"> + mw-tile__label / mw-tile__value   metric tile
//   <input class="mw-input">, <select class="mw-input">, <label class="mw-label">
//   <div class="mw-row"> / <div class="mw-stack">  flex helpers with a gap
//   <span class="mw-muted">               secondary text
//   <div class="mw-status" data-state="ok|error">  one-line monospace status

import { ensureShadowCss } from "./core";

export const KIT_CSS = `
.mw-button, .mw-chip, .mw-card, .mw-tile, .mw-input, .mw-label, .mw-switch, .mw-error {
  box-sizing: border-box;
  font-family: var(--mw-font-family);
}
.mw-button {
  display: inline-flex; align-items: center; justify-content: center; gap: var(--mw-control-gap);
  padding: 8px 18px; margin: 0;
  font-size: var(--mw-font-size-md); font-weight: var(--mw-font-weight-strong); line-height: 1.2;
  border: 1px solid transparent; border-radius: var(--mw-input-radius);
  background: var(--mw-color-accent); color: var(--mw-color-on-accent);
  cursor: var(--mw-cursor-button);
  transition: background 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
}
.mw-button:hover { background: var(--mw-color-accent-hover); }
.mw-button:active { transform: translateY(1px); }
.mw-button:disabled { opacity: 0.5; cursor: not-allowed; transform: none; }
.mw-button--quiet {
  background: var(--mw-color-surface); color: var(--mw-color-text);
  border-color: var(--mw-color-border-strong);
}
.mw-button--quiet:hover { background: var(--mw-color-surface-elevated); }
.mw-button:focus-visible, .mw-chip:focus-visible, .mw-input:focus-visible, .mw-switch:focus-visible {
  outline: 2px solid var(--mw-color-focus); outline-offset: 2px;
}
.mw-card {
  padding: var(--mw-panel-padding-y) var(--mw-panel-padding-x);
  border: 1px solid var(--mw-color-border); border-radius: var(--mw-panel-radius);
  background: var(--mw-color-surface); color: var(--mw-color-text);
  font-size: var(--mw-font-size-md);
}
.mw-chip {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 4px 12px; margin: 0;
  font-size: var(--mw-font-size-sm); font-weight: var(--mw-font-weight-strong); line-height: 1.4;
  border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-radius-thumb);
  background: var(--mw-color-surface); color: var(--mw-color-text);
  cursor: var(--mw-cursor-button); user-select: none;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}
.mw-chip:hover { border-color: var(--mw-color-accent); }
.mw-chip[aria-pressed="true"], .mw-chip[aria-selected="true"], .mw-chip.mw-is-active {
  background: var(--mw-chip-pressed-bg, var(--mw-color-accent-soft));
  border-color: var(--mw-chip-pressed-border, var(--mw-color-accent));
  color: var(--mw-chip-pressed-color, var(--mw-color-accent));
}
.mw-switch {
  appearance: none; -webkit-appearance: none;
  position: relative; flex: none; margin: 0; vertical-align: middle;
  width: var(--mw-toggle-track-width); height: var(--mw-toggle-track-height);
  border-radius: var(--mw-radius-thumb); border: none;
  background: var(--mw-color-border-strong);
  cursor: var(--mw-cursor-button); transition: background 0.2s ease;
}
.mw-switch::after {
  content: ""; position: absolute; top: 2px; left: 2px;
  width: var(--mw-toggle-thumb-size); height: var(--mw-toggle-thumb-size);
  border-radius: var(--mw-radius-thumb); background: var(--mw-toggle-thumb-color, #ffffff);
  box-shadow: var(--mw-shadow-1); transition: transform 0.2s ease;
}
.mw-switch:checked { background: var(--mw-color-accent); }
.mw-switch:checked::after {
  transform: translateX(calc(var(--mw-toggle-track-width) - var(--mw-toggle-thumb-size) - 4px));
}
.mw-tile {
  display: inline-flex; flex-direction: column; gap: 6px;
  min-width: var(--mw-stat-min-width);
  padding: var(--mw-panel-padding-y) var(--mw-panel-padding-x);
  border: 1px solid var(--mw-color-border); border-radius: var(--mw-panel-radius);
  background: var(--mw-color-surface); color: var(--mw-color-text);
}
.mw-tile__label, .mw-label {
  color: var(--mw-label-color, var(--mw-color-text-muted));
  font-size: var(--mw-label-size, var(--mw-font-size-sm));
  font-weight: var(--mw-label-weight, var(--mw-font-weight-strong));
  text-transform: var(--mw-label-transform, uppercase);
  letter-spacing: var(--mw-label-spacing, 0.04em);
}
.mw-tile__value {
  font-size: var(--mw-stat-value-size); font-weight: 700; line-height: 1.1;
  font-variant-numeric: tabular-nums;
}
.mw-input {
  padding: var(--mw-input-padding-y) var(--mw-input-padding-x); margin: 0;
  font-size: var(--mw-font-size-md);
  border: 1px solid var(--mw-color-border-strong); border-radius: var(--mw-input-radius);
  background: var(--mw-color-surface); color: var(--mw-color-text);
}
.mw-range {
  width: 100%; max-width: var(--mw-control-max-width); margin: 0;
  accent-color: var(--mw-color-accent); cursor: var(--mw-cursor-slider-thumb);
}
.mw-tooltip {
  position: absolute; z-index: 10; pointer-events: none;
  padding: 4px 8px; max-width: 280px;
  border-radius: var(--mw-radius-2);
  background: var(--mw-tooltip-bg, var(--mw-color-text));
  color: var(--mw-tooltip-color, var(--mw-color-surface));
  font-size: var(--mw-font-size-sm); line-height: 1.4;
  box-shadow: var(--mw-shadow-1);
}
.mw-muted { color: var(--mw-color-text-muted); }
.mw-status {
  margin: 4px 0; color: var(--mw-color-text-muted);
  font-family: var(--mw-font-family-mono); font-size: var(--mw-font-size-sm); line-height: 1.4;
}
.mw-status[data-state="error"] { color: var(--mw-color-negative); }
.mw-row { display: flex; flex-flow: row wrap; align-items: center; gap: 8px; }
.mw-stack { display: flex; flex-direction: column; gap: 8px; }
.mw-error {
  padding: 10px 14px; margin: 4px 0; max-width: 100%;
  border: 1px solid var(--mw-color-negative, #cf222e); border-left-width: 4px;
  border-radius: var(--mw-radius-3, 6px);
  background: var(--mw-color-surface, #fff); color: var(--mw-color-text, #24292e);
  font-size: var(--mw-font-size-sm, 12px); line-height: 1.5;
}
.mw-error__title { font-weight: 600; color: var(--mw-color-negative, #cf222e); }
.mw-error__message {
  margin: 4px 0 0; white-space: pre-wrap; overflow-wrap: anywhere;
  font-family: var(--mw-font-family-mono, ui-monospace, monospace);
}
.mw-error__hint { margin-top: 4px; color: var(--mw-color-text-muted, #586069); }
`;

/** Inject the `mw-*` kit stylesheet next to `el` (once per document / shadow root). */
export function ensureKitCss(el: HTMLElement): void {
  ensureShadowCss(el, KIT_CSS, "manywidgets-kit");
}
