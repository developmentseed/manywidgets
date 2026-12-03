---
title: Theming
---

# Theming

Every manywidgets widget draws with CSS variables named `--mw-*` (its
*tokens*): colours, fonts, radii, spacing. You change how widgets look by
setting tokens, on one widget or on a container. Nothing here needs a kernel,
so a themed notebook exports to a static page unchanged.

## Out of the box

With no theme, widgets follow the page they are on: JupyterLab's light or dark
theme in a notebook, the MyST site's light or dark mode in a static export.
They switch with the page.

## `style=`: set a few tokens

Every widget accepts `style=`, a dict of token values:

```python
import manywidgets as mw

mw.Slider(label="Opacity", value=40, style={"--mw-color-accent": "#b91c1c"})
```

The tokens you will reach for most:

| Token | Used for |
|---|---|
| `--mw-color-accent`, `--mw-color-accent-hover`, `--mw-color-accent-soft`, `--mw-color-on-accent` | buttons, slider fill, switches, selection |
| `--mw-color-text`, `--mw-color-text-muted` | text and labels |
| `--mw-color-surface`, `--mw-color-surface-elevated` | widget and card backgrounds |
| `--mw-color-border`, `--mw-color-border-strong` | outlines and dividers |
| `--mw-color-positive`, `--mw-color-negative`, `--mw-color-warning` | deltas and status |
| `--mw-font-family`, `--mw-font-family-mono`, `--mw-font-size-sm`, `--mw-font-size-md` | type |
| `--mw-radius-2` … `--mw-radius-5`, `--mw-control-radius`, `--mw-panel-radius` | corner radii |
| `--mw-control-padding-x`, `--mw-control-padding-y`, `--mw-control-gap`, `--mw-control-max-width` | size of input controls |
| `--mw-panel-padding-x`, `--mw-panel-padding-y` | padding of cards (`Stat`, `NumberDisplay`) |
| `--mw-widget-margin` | space around each widget (default `10px 0`) |
| `--mw-palette-1` … `--mw-palette-N`, `--mw-palette-size` | chart series colours |

Only names that start with `--mw-` are applied.

## `theme=`: a reusable set of tokens

A `Theme` bundles token values so you can reuse them:

```python
brand = mw.themes.Theme(
    color_accent="#0f766e",
    color_accent_hover="#115e59",
    color_surface="#f0fdfa",
    palette=["#0f766e", "#f59e0b", "#6366f1"],
    tokens={"--mw-panel-radius": "2px"},      # any other --mw-* token
)

mw.Stat(label="Revenue", value=1280, unit="k", delta=4.2, theme=brand)
```

`mw.themes.light_theme()` and `mw.themes.dark_theme()` are complete themes
built from the [Radix](https://www.radix-ui.com/colors) colour scales. Both
take `accent=` (`"indigo"`, `"crimson"`, `"teal"`, … see
`mw.themes.RADIX_ACCENT_COLORS`), `gray=`, `radius=` (`"none"`, `"small"`,
`"medium"`, `"large"`, `"full"`) and `scaling=` (`"90%"` … `"110%"`):

```python
mw.Button(label="Run", theme=mw.themes.light_theme(accent="crimson", radius="large"))
```

`theme.extend(color_accent="…")` returns a modified copy, and `style=` on the
same widget overrides its `theme=`.

## Themes cascade through containers

A theme on a `Row`, `Column`, `Grid` or `GridItem` applies to everything inside
it. A child's own `theme=` / `style=` wins over its container's:

```python
import numpy as np

x = np.linspace(0, 10, 60)
chart = mw.Chart(title="Signal", height=220)
chart.add_series(x=x, y=np.sin(x), name="sin")
chart.add_series(x=x, y=np.cos(x), name="cos")

mw.Column(
    mw.Row(
        mw.Stat(label="Mean", value=0.18),
        mw.Stat(label="Peak", value=1.0, style={"--mw-color-text": "#b45309"}),   # its own colour
    ),
    mw.Slider(label="Window", value=30),
    chart,
    theme=brand,
)
```

So a whole dashboard needs one `theme=`, on its outermost container.

(what-wins)=
## What wins

For each token, the first of these that sets it:

1. `style=` on the widget;
2. `theme=` on the widget;
3. a token set in the widget's own CSS (`.my-widget { --mw-color-accent: … }`
   in a custom widget's `_css`);
4. `style=` / `theme=` of the nearest container around it;
5. the page's own colour, where the page defines one: the `--myst-color-*`
   variables of a MyST site, and JupyterLab's `--jp-*` variables for text,
   backgrounds, borders and accent;
6. the manywidgets default.

So an explicit theme always beats the page. `light_theme()` and `dark_theme()`
set every colour, which makes them look the same in JupyterLab, on a MyST site
and in light or dark mode:

```python
mw.Row(
    mw.Stat(label="Night", value=7),
    mw.Toggle(label="Armed", value=True),
    theme=mw.themes.dark_theme(accent="amber"),
)
```

A `Theme` that sets only a few tokens (like `brand` above) leaves the rest to
the page, so it still follows the page's light or dark mode. That is usually
what you want for a brand colour.

Both theme helpers also take any `Theme` field as a keyword, to adjust a
complete theme in one call:

```python
mw.Stat(label="Custom", value=3, theme=mw.themes.light_theme(accent="teal", color_surface="#f0fdfa"))
```

## Styling your own widget

In a widget written with [`widget()`](create-your-own-widget.md), use the
tokens in your CSS and the ready-made `mw-*` classes in your DOM. `theme=` /
`style=` are then applied for you, including from a container.

| Class | Looks like |
|---|---|
| `mw-button` (`mw-button--quiet`) | `Button` |
| `mw-card` | the `Stat` card |
| `mw-chip` (add `aria-pressed="true"` when selected) | a filter chip |
| `mw-switch` (an `<input type="checkbox">`) | `Toggle` |
| `mw-range` (an `<input type="range">`) | `Slider`'s track |
| `mw-tile`, with `mw-tile__label` and `mw-tile__value` inside | a `Stat`-like tile |
| `mw-input` | `NumberInput`'s field |
| `mw-label`, `mw-muted`, `mw-status` | label, secondary text, small monospace status line |
| `mw-tooltip` | a small floating label (you position it: it is `position: absolute`) |
| `mw-row`, `mw-stack` | horizontal / vertical flex with the standard gap |

A few of these have tokens of their own, for when the general ones are not
enough:

| Token | Default |
|---|---|
| `--mw-chip-pressed-bg`, `--mw-chip-pressed-color`, `--mw-chip-pressed-border` | accent-soft, accent, accent |
| `--mw-toggle-thumb-color` (also `Toggle`, `LayerToggle`) | `#ffffff` |
| `--mw-label-color`, `--mw-label-size`, `--mw-label-weight`, `--mw-label-transform`, `--mw-label-spacing` (`mw-label` and `mw-tile__label`) | muted, small, strong, `uppercase`, `0.04em` |
| `--mw-tooltip-bg`, `--mw-tooltip-color` | text colour, surface colour |

```python
import traitlets


class Picker(mw.BaseWidget):
    _esm = """
    import { widget } from "manywidgets";

    export default widget(({ model, el }) => {
      const row = document.createElement("div");
      row.className = "mw-row picker";
      const draw = () => {
        row.replaceChildren(...model.get("options").map((name) => {
          const chip = document.createElement("button");
          chip.className = "mw-chip";
          chip.textContent = name;
          chip.setAttribute("aria-pressed", String(name === model.get("value")));
          chip.onclick = () => model.set("value", name);
          return chip;
        }));
      };
      model.on("options value", draw);
      draw();
      el.append(row);
    });
    """
    _css = """
    .picker { padding: var(--mw-control-padding-y) 0; font-family: var(--mw-font-family); }
    """
    options = traitlets.List(traitlets.Unicode()).tag(sync=True)
    value = traitlets.Unicode("").tag(sync=True)


Picker(options=["day", "week", "month"], value="week", theme=brand)
```

Tokens set in your widget's own CSS are its defaults: they beat the page and a
container's theme, and `theme=` / `style=` on the widget beats them.

It is fine to add a token of your own for something specific to your widget
(`--mw-picker-gap`); give it a fallback in the CSS
(`gap: var(--mw-picker-gap, 6px)`) and users can set it through `style=` like
any other.

## Canvas and WebGL

CSS variables do not reach a canvas, a chart library or a map. Inside
`widget()`, `theme` gives you resolved values and tells you when they change:

| Call | Returns |
|---|---|
| `theme.color("accent")` | the resolved `--mw-color-accent`, e.g. `rgb(15, 118, 110)` |
| `theme.font()` / `theme.font("mono")` | the UI / monospace font family |
| `theme.value("--mw-radius-3")` | any token, as written |
| `theme.on(fn)` | calls `fn` when the theme or the page's light/dark mode changes, and once when the widget is first attached to the page |

```python
class Bars(mw.BaseWidget):
    _esm = """
    import { widget } from "manywidgets";

    export default widget(({ model, el, theme }) => {
      const canvas = document.createElement("canvas");
      canvas.className = "bars";
      canvas.width = 240; canvas.height = 80;

      const draw = () => {
        const g = canvas.getContext("2d");
        const values = model.get("values");
        const max = Math.max(1, ...values);
        g.clearRect(0, 0, 240, 80);
        g.fillStyle = theme.color("accent");
        values.forEach((v, i) => g.fillRect(i * 24 + 2, 80 - (v / max) * 76, 20, (v / max) * 76));
      };
      model.on("values", draw);
      theme.on(draw);
      draw();
      el.append(canvas);
    });
    """
    values = traitlets.List(traitlets.Float()).tag(sync=True)


Bars(values=[3, 5, 2, 8, 6, 9, 4], theme=brand)
```

Always register `theme.on(draw)` as well as calling `draw()`: a live notebook
draws a widget before attaching it to the page, and colours cannot be resolved
until then.

The built-in `Chart` and `GeoMap` do the same: series colours come from the
palette tokens, and `GeoMap(basemap="auto")` switches basemap with the page.

## In a plain anywidget

A widget that does not use `widget()` can still opt in:

% no-run
```js
import { applyTheme, themeOf } from "manywidgets";

export default {
  render({ model, el }) {
    const stop = applyTheme(el, model);        // theme= / style= and the mw-* classes
    const theme = themeOf(el, model);          // theme.color("accent"), theme.on(fn)
    // …
    return stop;
  },
};
```
