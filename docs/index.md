---
title: manywidgets
---

# manywidgets

A set of [anywidget](https://anywidget.dev) widgets for data analysis and geospatial work in notebooks — self-contained, composable, and good with [lonboard](https://developmentseed.org/lonboard/). They work in a live Jupyter kernel and render statically (no kernel) via the [`myst-anywidget-static-export`](https://github.com/developmentseed/myst-anywidget-static-export) MyST plugin.


## Install

**Note**: This is not yet published to PyPi so pip install does not currently work. To install currently, use:

```bash
pip install "manywidgets[lonboard] @ git+https://github.com/developmentseed/manywidgets.git"
```

```bash
pip install manywidgets
# optional lonboard interop widgets:
pip install "manywidgets[lonboard]"
```

## Widgets

- [`Chart`](widgets/chart.ipynb) — interactive Chart.js charts.
- [`Table`](widgets/table.ipynb) — a sortable, selectable table of records.
- [`GeoMap`](widgets/geo_map.ipynb) — a MapLibre map with GeoJSON, XYZ-tile and
  grid-raster layers ([example](examples/geomap-table.ipynb)).

**Input controls:** [`Slider`](widgets/slider.ipynb),
[`RangeSlider`](widgets/range_slider.ipynb), [`Dropdown`](widgets/dropdown.ipynb),
[`Toggle`](widgets/toggle.ipynb), [`Button`](widgets/button.ipynb),
[`NumberInput`](widgets/number_input.ipynb).

**Value displays:** [`Stat`](widgets/stat.ipynb),
[`NumberDisplay`](widgets/number_display.ipynb), [`Text`](widgets/text.ipynb),
[`Legend`](widgets/legend.ipynb).

**Layout:** [`Row`](widgets/row.ipynb), [`Column`](widgets/column.ipynb),
[`Grid`](widgets/grid.ipynb), [`GridItem`](widgets/grid_item.ipynb),
[`Fullscreen`](widgets/fullscreen.ipynb) — arrange widgets while keeping them
linked, live and in static export. See the [layout examples](examples/layout.ipynb)
and the [fullscreen dashboard](examples/fullscreen-dashboard.ipynb).

**Lonboard interop** (optional, `pip install "manywidgets[lonboard]"`):
[`LayerToggle`](widgets/layer_toggle.ipynb),
[`LayerFilter`](widgets/layer_filter.ipynb),
[`FilterBinder`](widgets/filter_binder.ipynb),
[`MapFlyer`](widgets/map_flyer.ipynb),
[`MapCompare`](widgets/map_compare.ipynb) — control lonboard maps and layers.
See the [lonboard guide](guides/lonboard.md).

## Linking

Links run in the browser, so they work live and in a static export
([linking guide](guides/linking.md)):

1. **`ipywidgets.jslink` / `jsdlink`** copy a value from one widget to another.
2. **`mw.link`** adds a JavaScript transform (`js="v * 100"`) or a nested
   target (`"view_state.zoom"`), and needs no display.

See the [demo notebook](examples/demo.ipynb) for a live, statically-exportable
example wiring these together.

## Your own widgets

When no built-in fits, write the widget in a notebook cell: a Python class and
a few lines of JavaScript, no build step. It links, themes and exports like a
built-in. Start with [Create your own widget](guides/create-your-own-widget.md);
[Theming](guides/theming.md) covers `theme=`, `style=` and the `--mw-*` tokens.

## Forecast example

[Europe's temperature outlook](examples/ensemble-forecast.ipynb) combines a live
ECMWF forecast map with a calendar and local ensemble chart. It reads Zarr data
in the browser and works without a running kernel.
