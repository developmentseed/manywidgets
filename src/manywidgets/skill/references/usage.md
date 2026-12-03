# Using manywidgets

Practical patterns for building notebook widgets and dashboards. For exact trait
names, defaults, and constructor signatures, see `widgets-api.md`.

## Display

A widget renders when it is the last expression in a cell, or via `display(w)`.
Setting a synced trait after display updates the widget:

```python
import manywidgets as mw

s = mw.Slider(label="Amplitude", min=0, max=5, value=1)
s                 # renders here
# ... later cell:
s.value = 3       # updates the rendered widget (live kernel)
```

## Layout: Row, Column, Grid, GridItem, Fullscreen

Containers take children **positionally** or via `children=[...]`, keep them
interactive and linked (live and in static export), and nest freely.

```python
mw.Column(
    mw.Row(mw.Stat(label="Revenue", value="$1.2M"), mw.Stat(label="Users", value=8421), gap="16px"),
    mw.Chart(title="Trend", height=320),
    gap="16px",
)
```

- `Row(*children, gap="8px", align="stretch")`: horizontal.
- `Column(*children, gap="8px", align="stretch")`: vertical.
- `Grid(*children, columns=2, gap="8px")`: N equal-width columns, row-major.
  Wrap a child in `GridItem(child, col_span=2, row_span=1)` to span cells.
- `Fullscreen(child)`: an expand button that opens the child over the whole
  page (also via a `?fullscreen=<widget_id>` link in static export).

A `theme=` / `style=` on a container applies to everything inside it.

## Linking widgets

All links run in the browser: they work live and in static export, and between
manywidgets widgets, your own widgets and other anywidgets.

```python
from ipywidgets import jslink, jsdlink

slider = mw.Slider(label="Height", min=200, max=600, value=320)
chart = mw.Chart(title="Linked", height=320)

jsdlink((slider, "value"), (chart, "height"))    # same value, one way
# jslink((a, "value"), (b, "value"))              # same value, both ways
```

`mw.link` adds a transform (a JavaScript expression in `v`, the source value)
or a dotted-path target:

```python
mw.link((slider, "value"), (chart, "height"), js="v * 100 + 200")
mw.link((zoom, "value"), (some_dict_widget, "config.zoom"))     # merges into the dict
mw.link((a, "value"), (b, "value"), both=True)                   # = jslink
```

- The link does not need to be displayed and the return value need not be kept.
- `js` and `both=True` cannot be combined (a transform is one-way).
- `Binder(source=…, target=…, multiplier=…, offset=…)` is the deprecated
  spelling; rewrite it as `mw.link(..., js="v * m + o")`.

| Need | Use |
|---|---|
| Same value, A → B | `jsdlink` (or `mw.link`) |
| Same value, A ↔ B | `jslink` (or `mw.link(..., both=True)`) |
| Computed value | `mw.link(..., js="…")` |
| Write a nested dict key | `mw.link` with a dotted target |
| Several inputs, messages, custom logic | a custom widget (authoring.md) |

## Charts

`Chart` holds series; manage them with methods rather than setting `series_data`
directly:

```python
import numpy as np

chart = mw.Chart(title="Demo", x_label="x", y_label="y", height=320)
x = np.linspace(0, 10, 100)
chart.add_series(x=x, y=np.sin(x), name="sin")           # line by default
chart.add_series(x=x, y=np.cos(x), name="cos", series_type="scatter")
# chart.update_series(0, x=x, y=np.sin(2*x))
# chart.clear_series()
# chart.set_options(...)                                  # extra Chart.js options (JSON only)
chart
```

`chart.clicked_point` / `chart.hover_point` are written from JS on interaction:
read, `observe` or link them; do not pass them to the constructor.

Chart.js options that are **functions** (tick callbacks, tooltip callbacks,
plugins) cannot go through `set_options`. Subclass and use the `configure`
hook:

```python
class KmChart(mw.Chart):
    _esm = """
    import { extend } from "manywidgets";
    import Chart from "manywidgets:super";
    export default extend(Chart, {
      configure(config) { config.options.scales.y.ticks.callback = (v) => v + " km"; },
    });
    """
```

The other hooks work the same way: `Table.formatCell(value, column, row)`,
`GeoMap.onMap(map)`, `Stat.format(value)` (see authoring.md).

## Events (need a live kernel)

Python callbacks only run with a live kernel. They do nothing in a static
export, where browser links still respond.

```python
btn = mw.Button(label="+1")
count = mw.NumberDisplay(value=0)

def on_click(widget):
    count.value = widget.clicks      # widget.clicks increments per click

btn.on_click(on_click)
mw.Row(btn, count)
```

For a page that will be exported, do the same in the browser:
`jsdlink((btn, "clicks"), (count, "value"))`.

Any synced trait can be watched with traitlets `observe`:

```python
slider.observe(lambda change: print(change["new"]), names="value")
```

## Lonboard interop

Optional (`pip install "manywidgets[lonboard]"`). These control a lonboard
`Map` or layer from the browser; they do not draw the map.

- `LayerToggle(layer, label=…)`: show/hide a layer.
- `LayerFilter(layer, categories=[[0, "Low"], [1, "High"]])`: checkbox legend
  that sets `filter_categories` (layer needs `DataFilterExtension(category_size=1)`).
- `FilterBinder(range_slider, layer)`: drives `filter_range` from a
  `RangeSlider` (layer needs `DataFilterExtension(filter_size=1)`). Pass
  `show_status=False` to hide its status line.
- `MapFlyer(map, locations=[{"label": …, "longitude": …, "latitude": …, "zoom": …}])`:
  buttons that fly the map to presets.
- `MapCompare(before_map, after_map)`: two maps under a draggable divider with
  synced cameras (`position`, `orientation`, `sync_views`, `height`).

```python
from manywidgets.lonboard import FilterBinder, LayerToggle

FilterBinder(slider, layer)                       # works without being displayed
mw.Column(LayerToggle(layer, label="Points"), slider, m)
```

The layer controls work whether or not they are displayed, so one can be
driven by another widget: `mw.link((toggle, "value"), (LayerToggle(layer), "value"))`.

Rules: a lonboard map moves only through a fly-to (use `MapFlyer`, or `flyTo`
from JS); writing `Map.view_state` from outside does not move a rendered map.
Use seconds, not milliseconds, for time filters.

## Static export

1. Execute the notebook: `jupyter nbconvert --to notebook --execute --inplace nb.ipynb`
   (widget state, JS and CSS are stored in it; re-execute after any change).
2. Pin the plugin in `myst.yml` (`manywidgets doctor` checks the version):

   ```yaml
   project:
     plugins:
       - https://github.com/developmentseed/myst-anywidget-static-export/releases/download/v0.4.0/plugin.mjs
   ```

3. `myst build --html`, then serve the result over HTTP (not `file://`).

Works statically: rendering and interaction, all links, containers, the
lonboard controls, themes, custom widgets. Does not: Python callbacks
(`observe`, `on_click`, `@validate`), messages to Python, anything computed in
Python after the page was built.
