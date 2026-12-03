---
name: manywidgets
description: >-
  Build, lay out, link, theme and author manywidgets widgets in Jupyter
  notebooks: charts (Chart), tables (Table), maps (GeoMap), input controls
  (Slider, RangeSlider, Dropdown, Toggle, Button, NumberInput), value displays
  (Stat, NumberDisplay, Text, Legend), layout (Row, Column, Grid, GridItem,
  Fullscreen), browser-side links (mw.link, jslink), lonboard map interop
  (LayerToggle, LayerFilter, FilterBinder, MapFlyer, MapCompare), theming
  (theme=, style=, --mw-* tokens), and custom widgets written in a notebook
  with no build step (widget(), extend(), model.widget(), mount()). Use when
  building notebook widgets or dashboards with manywidgets, linking widgets,
  theming them, writing or extending a widget, or exporting to a static site.
---

# manywidgets

`manywidgets` is a set of [anywidget](https://anywidget.dev)-based widgets for
data analysis and geospatial work in notebooks. Widgets compose, link to each
other, and render both in a live Jupyter kernel and statically (no kernel) via
the `myst-anywidget-static-export` MyST plugin.

## Install

```bash
pip install manywidgets
pip install "manywidgets[lonboard]"   # optional lonboard map interop
pip install "manywidgets[dev]"        # optional: hot reload for your own widgets
```

## The import surface

```python
import manywidgets as mw

mw.Chart, mw.Table, mw.GeoMap                                   # data displays
mw.Slider, mw.RangeSlider, mw.Dropdown, mw.Toggle, mw.Button, mw.NumberInput
mw.Stat, mw.NumberDisplay, mw.Text, mw.Legend                   # value displays
mw.Row, mw.Column, mw.Grid, mw.GridItem, mw.Fullscreen          # layout
mw.link                                                         # browser-side links
mw.BaseWidget, mw.asset, mw.dev                                 # your own widgets
mw.themes                                                       # theme= values

from manywidgets.lonboard import LayerToggle, LayerFilter, FilterBinder, MapFlyer, MapCompare
```

Construct a widget with its traits as keyword arguments and display it by
leaving it as the last expression in a cell:

```python
mw.Slider(label="Amplitude", min=0, max=5, value=1)
```

## Choosing the tool

| Need | Use |
|---|---|
| Two traits hold the same value | `ipywidgets.jsdlink` / `jslink` |
| A computed value or a nested target | `mw.link((a, "value"), (b, "height"), js="v * 100")` |
| Change colours, fonts, spacing | `theme=` / `style={"--mw-…": …}` (on a widget or a container) |
| A JS function in a built-in (tick formatter, map layer, cell text) | subclass it and `extend()` with its hook |
| Something no built-in does | a custom widget with `widget()` in a notebook cell |
| Logic in Python (`observe`, `on_click`) | fine live; does nothing in a static export |

## Where to read more

- **`references/widgets-api.md`**: every widget, its traits, defaults,
  constructor signature, hooks and CSS class names. Generated from the code, so
  it is authoritative. Read this first when you need exact names.
- **`references/usage.md`**: displaying widgets, layouts, linking, charts,
  events, lonboard, static export.
- **`references/theming.md`**: `theme=` / `style=`, the tokens, cascading
  through containers, the page-colour precedence rule, canvas/WebGL.
- **`references/authoring.md`**: writing your own widget in a notebook (inline,
  files, folder), reaching other widgets from JS, extending a built-in, JS
  libraries, testing, the static-export checklist.

## Key facts

- Links (`jslink`, `jsdlink`, `mw.link`) and widget JS run in the browser, so
  they work in a static export. Python callbacks need a live kernel.
- `mw.link(...)` and controller widgets (`FilterBinder`, `LayerToggle`, …) do
  not need to be displayed. In a static export that needs plugin v0.4.0+;
  `manywidgets doctor` checks the plugin pinned in `myst.yml`.
- Never write helper code that reaches into the static page's internals or
  copies "resolveModel / renderChild" helpers into a widget. Import from
  `"manywidgets"` instead (see authoring.md).
- `Binder` is deprecated; use `mw.link`.
- Re-execute a notebook after changing widget code: the JS and CSS are stored
  in the executed notebook.
