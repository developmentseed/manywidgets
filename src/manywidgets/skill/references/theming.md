# Theming manywidgets

Widgets draw with CSS variables named `--mw-*` (tokens). Theme by setting
tokens on a widget or on a container. Works live and in static export.

## Applying

```python
import manywidgets as mw

mw.Slider(label="Opacity", style={"--mw-color-accent": "#b91c1c"})        # a few tokens

brand = mw.themes.Theme(
    color_accent="#0f766e",
    color_surface="#f0fdfa",
    palette=["#0f766e", "#f59e0b", "#6366f1"],      # chart series colours
    tokens={"--mw-panel-radius": "2px"},            # any other --mw-* token
)
mw.Column(mw.Stat(label="Revenue", value=1280), chart, theme=brand)        # cascades to children
```

- Every widget accepts `theme=` (a `Theme`) and `style=` (a dict of `--mw-*`
  values; other names are ignored). `style=` overrides `theme=`.
- A theme on `Row` / `Column` / `Grid` / `GridItem` applies to everything
  inside; a child's own `theme=` / `style=` wins. Put one `theme=` on the
  outermost container of a dashboard.
- `mw.themes.light_theme(accent="crimson", gray="auto", radius="medium", scaling="100%")`
  and `mw.themes.dark_theme(...)` are complete Radix-based themes. Accents:
  `mw.themes.RADIX_ACCENT_COLORS`. `theme.extend(color_accent="…")` copies with
  overrides.
- With no theme, widgets follow the page (JupyterLab theme, MyST light/dark).

## Tokens to reach for

| Token | Used for |
|---|---|
| `--mw-color-accent`, `-accent-hover`, `-accent-soft`, `--mw-color-on-accent` | buttons, slider fill, switches, selection |
| `--mw-color-text`, `--mw-color-text-muted` | text, labels |
| `--mw-color-surface`, `--mw-color-surface-elevated` | widget / card backgrounds |
| `--mw-color-border`, `--mw-color-border-strong` | outlines |
| `--mw-color-positive`, `-negative`, `-warning` | deltas, status |
| `--mw-font-family`, `--mw-font-family-mono`, `--mw-font-size-sm`, `--mw-font-size-md` | type |
| `--mw-radius-2` … `-5`, `--mw-control-radius`, `--mw-input-radius`, `--mw-panel-radius` | radii |
| `--mw-control-padding-x/y`, `--mw-control-gap`, `--mw-control-max-width` | input controls |
| `--mw-panel-padding-x/y` | cards |
| `--mw-widget-margin` | space around each widget (default `10px 0`) |
| `--mw-palette-1…N`, `--mw-palette-size` | chart series colours (set via `Theme(palette=[…])`) |

`Theme` fields map to tokens by name: `color_accent` → `--mw-color-accent`.

## What wins

For each token, the first that sets it: (1) `style=` on the widget, (2) `theme=`
on the widget, (3) a token set in the widget's own `_css`
(`.my-widget { --mw-color-accent: … }`), (4) the nearest container's `style=` /
`theme=`, (5) the page's own colour (MyST `--myst-color-*`, JupyterLab `--jp-*`),
(6) the manywidgets default.

- An explicit theme always beats the page. `light_theme()` / `dark_theme()` set
  every colour, so they look the same in JupyterLab, on a MyST site, in light
  or dark mode.
- A partial `Theme(color_accent=…)` leaves the other tokens to the page (it
  still follows light/dark). Usually right for a brand colour.
- The helpers take `Theme` fields as keywords:
  `mw.themes.dark_theme(accent="green", color_surface="#101211")`.

## In a custom widget

Inside `widget()` (see authoring.md) `theme=` / `style=` are applied
automatically. Use tokens in `_css` and the ready-made classes in the DOM:

`mw-button` (`mw-button--quiet`), `mw-card`, `mw-chip` (`aria-pressed="true"`
when selected), `mw-switch` (on a checkbox input), `mw-range` (on a range
input), `mw-tile` (+ `mw-tile__label`, `mw-tile__value`), `mw-input`,
`mw-label`, `mw-muted`, `mw-status`, `mw-tooltip` (absolute; position it
yourself), `mw-row`, `mw-stack`.

Kit-specific tokens: `--mw-chip-pressed-bg/-color/-border`,
`--mw-toggle-thumb-color`, `--mw-label-color/-size/-weight/-transform/-spacing`
(`mw-label`, `mw-tile__label`), `--mw-tooltip-bg/-color`.

- Prefer existing tokens. Add a component-specific token only for something
  specific to the widget, named `--mw-<widget>-<thing>`, always with a fallback:
  `gap: var(--mw-picker-gap, 6px)`.
- Give the widget's root `margin: var(--mw-widget-margin, 10px 0)` if it should
  space like a built-in.

## Canvas / WebGL

Ask first: does the widget draw on a canvas, with a chart library, or with a
map/WebGL library? If so, CSS variables do not reach the drawing; read resolved
values from `theme` and redraw when they change:

```js
import { widget } from "manywidgets";

export default widget(({ model, el, theme }) => {
  const canvas = document.createElement("canvas");
  const draw = () => {
    const g = canvas.getContext("2d");
    g.fillStyle = theme.color("accent");          // resolved --mw-color-accent
    g.font = `12px ${theme.font()}`;              // theme.font("mono") for code font
    // theme.value("--mw-radius-3") reads any token as written
    // …
  };
  model.on("values", draw);
  theme.on(draw);     // theme / light-dark changed, and once when first attached
  draw();
  el.append(canvas);
});
```

Always register `theme.on(draw)`: in a live notebook the widget is drawn before
it is attached to the page, and colours cannot be resolved until then.
`src/manywidgets/chart/src/theme.ts` is a fuller example (palette, fonts, grid
colours for Chart.js).

Without `widget()`: `applyTheme(el, model)` applies `theme=` / `style=` and the
`mw-*` classes; `themeOf(el, model)` gives the same `theme` object.
