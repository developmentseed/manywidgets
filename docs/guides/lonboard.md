---
title: lonboard interop
---

# lonboard interop

`manywidgets.lonboard` ships control widgets for [lonboard](https://developmentseed.org/lonboard/)
maps. They're an **optional** subpackage:

```bash
pip install "manywidgets[lonboard]"
```

These are *control* widgets: they reference a lonboard `Map` or layer and change
its traits (or send it a message) in the browser. They do not draw the map. They
work the same in a live kernel and in static export (no kernel).

The three layer controls (`LayerToggle`, `LayerFilter`, `FilterBinder`) do their
work whether or not they are displayed, so you can also create one without
showing it and drive its `value` from another widget. In static export that
needs `myst-anywidget-static-export` v0.4.0 or later; with an older plugin,
keep the control in the displayed layout.

## Widgets

- [`LayerToggle`](../widgets/layer_toggle.ipynb) — show/hide a layer (`visible`).
- [`FilterBinder`](../widgets/filter_binder.ipynb) — drive a layer's `filter_range`
  from a `RangeSlider` (`DataFilterExtension`).
- [`LayerFilter`](../widgets/layer_filter.ipynb) — filter a layer by category
  (`filter_categories`) via a checkbox legend.
- [`MapFlyer`](../widgets/map_flyer.ipynb) — buttons that animate the `Map` to
  preset locations (`fly_to`).
- [`MapCompare`](../widgets/map_compare.ipynb) — two `Map`s under a draggable
  divider, cameras locked together ([example](../examples/map-compare.ipynb)).

Compose them with the [layout widgets](../widgets/row.ipynb) to put a control panel
beside the map:

```python
from manywidgets import Column
from manywidgets.lonboard import LayerToggle, FilterBinder

FilterBinder(slider, layer)                 # needs no display
Column(LayerToggle(layer), slider, m)
```

## Recipe: a layer switcher

A `Map` can hold several layers; one `LayerToggle` per layer (in a `Column`) is a
layer switcher. Works for any layer type — vector or raster (`BitmapTileLayer`):

```python
from lonboard import Map, BitmapTileLayer
from manywidgets import Column
from manywidgets.lonboard import LayerToggle

osm = BitmapTileLayer(data="https://tile.openstreetmap.org/{z}/{x}/{y}.png", visible=True)
topo = BitmapTileLayer(data="https://a.tile.opentopomap.org/{z}/{x}/{y}.png", visible=False)
m = Map([osm, topo], basemap=None)

Column(
    Column(LayerToggle(osm, label="OpenStreetMap"), LayerToggle(topo, label="OpenTopoMap")),
    m,
)
```

See it live in the [interop example](../examples/lonboard-map.ipynb).

## Recipe: data-driven styling + legend

Colour a layer by a data attribute with a per-row `get_fill_color` array, and pair
it with a [`Legend`](../widgets/legend.ipynb) built from the **same** palette:

```python
import numpy as np
from manywidgets import Legend

palette = np.array([[230, 30, 30], [30, 160, 30], [30, 90, 230]], dtype="uint8")
layer = ScatterplotLayer.from_geopandas(gdf, get_fill_color=palette[categories])  # one colour per row
legend = Legend([[palette[i].tolist(), name] for i, name in enumerate(["A", "B", "C"])], title="Category")
```

(For binned continuous data, bin the values and label the ranges, e.g.
`["0–10", "10–20", …]`.) See the
[interop example](../examples/lonboard-map.ipynb).

## Recipe: fly to preset locations

`MapFlyer` repositions an already-rendered `Map` — something `Map.view_state` can't do
(it's *uncontrolled*: deck.gl reads it once as `initialViewState`). Each preset is a
dict with a `label` and camera keys; clicking a button animates the map there:

```python
from lonboard import Map
from manywidgets import Column
from manywidgets.lonboard import MapFlyer

m = Map(layer)
flyer = MapFlyer(m, locations=[
    {"label": "New York", "longitude": -74.0, "latitude": 40.7, "zoom": 10},
    {"label": "London", "longitude": -0.12, "latitude": 51.5, "zoom": 9},
], duration=3000)

Column(flyer, m)
```

It drives lonboard's existing `fly_to` (a deck.gl `FlyToInterpolator` animation) from the
browser — no kernel needed — so it works the same live and in static export.

## Maps in your own widget

A widget of your own (see [Create your own widget](create-your-own-widget.md))
can hold lonboard maps and drive them. The runtime exports four helpers for
that:

| Helper | Does |
|---|---|
| `flyTo(map, { longitude, latitude, zoom, pitch?, bearing?, duration? })` | animates the map's camera (`duration` in ms, default 4000; `0` jumps) |
| `syncCameras(maps, { mute?, onMove? })` | keeps the maps' cameras in step; returns a function that stops it, with `.pause(ms)`. `onMove(viewState, index)` is called once per camera change |
| `lngLatAt(viewState, x, y, width, height)` | `[lng, lat]` under a pixel of the map |
| `pointAt(viewState, lng, lat, width, height)` | the pixel `[x, y]` of a coordinate (the inverse) |

`map` is a handle from `model.widget(...)` (or a raw model). `viewState` is the
map's `view_state` trait. `lngLatAt` / `pointAt` assume a flat camera
(pitch 0); bearing is honoured.

Two maps side by side that pan and zoom together:

% run
```python
import traitlets
from ipywidgets import Widget, widget_serialization
from lonboard import BitmapTileLayer, Map

import manywidgets as mw


class SideBySide(mw.BaseWidget):
    _esm = """
    import { widget, flyTo, syncCameras, lngLatAt } from "manywidgets";

    export default widget(async ({ model, el, cleanup }) => {
      el.innerHTML = `
        <div class="sbs">
          <div class="sbs__map"></div>
          <div class="sbs__map"></div>
        </div>
        <div class="mw-row">
          <button class="mw-button sbs__home">Home</button>
          <span class="mw-status sbs__corner"></span>
        </div>`;
      const [left, right] = el.querySelectorAll(".sbs__map");

      const [a, b] = await model.widgets("maps");
      await a.mount(left, { fill: true });
      await b.mount(right, { fill: true });

      const sync = syncCameras([a, b]);
      cleanup(sync);

      // Animate: fly BOTH maps (a map that is not flown would jump at the end).
      el.querySelector(".sbs__home").onclick = () => {
        sync.pause(1400);
        for (const map of [a, b]) flyTo(map, { ...model.get("home"), duration: 1200 });
      };

      // The coordinate under the left map's top-left corner.
      const corner = el.querySelector(".sbs__corner");
      const draw = () => {
        const { width, height } = left.getBoundingClientRect();
        const [lng, lat] = lngLatAt(a.get("view_state"), 0, 0, width, height);
        corner.textContent = `top left: ${lng.toFixed(3)}, ${lat.toFixed(3)}`;
      };
      a.on("view_state", draw);
      draw();
    });
    """
    _css = """
    .sbs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; height: 320px; }
    """
    maps = traitlets.List(trait=traitlets.Instance(Widget)).tag(sync=True, **widget_serialization)
    home = traitlets.Dict().tag(sync=True)


HOME = {"longitude": -122.45, "latitude": 37.78, "zoom": 11}


def tiles(url):
    layer = BitmapTileLayer(data=url, tile_size=256, max_requests=-1, min_zoom=0, max_zoom=19)
    return Map(layer, basemap=None, view_state=HOME)


SideBySide(
    maps=[
        tiles("https://tile.openstreetmap.org/{z}/{x}/{y}.png"),
        tiles("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"),
    ],
    home=HOME,
)
```

Things to know:

- **`mount(el, { fill: true })`** makes a map fill `el`. Give `el` a size (here
  the grid's height); no other CSS is needed.
- **Move a map with `flyTo`, not by writing `view_state`.** `view_state` is the
  map's output: lonboard writes it while you pan, and setting it from outside
  does not reliably move the map.
- **`syncCameras` follows `view_state` changes** and sends the other maps a
  zero-duration fly-to. To animate *all* the maps yourself (a `flyTo` on each),
  call `sync.pause(duration + 300)` first, or the sync would follow the first
  frame and cut the other animations short.
- To set a layer's traits, hold the layer in a trait of its own and use
  `(await model.widget("layer")).set("visible", false)`.

## Caveats

- **`MapFlyer` is fire-and-forget.** A fly-to is a one-shot animation command, not stored
  state, so it positions the map on **click**, not on load, and won't replay if the map
  re-renders. Set the starting position via the `Map`'s own `view_state`.
- **Seconds, not milliseconds** for time filters — `DataFilterExtension` compares as
  float32 in the shader, so millisecond timestamps overflow its exact-integer range.
  Use seconds for `get_filter_value` and the slider bounds.
- **Layer listeners do not survive a layer rebuild.** lonboard removes every
  change listener on a layer's traits when the map rebuilds its layers. Writing
  a layer trait from your JS always works; a `layer.on("visible", fn)` listener
  in your own widget may stop firing. Listen on your own widget's traits, or on
  the map's `view_state`, instead.
- **Many maps on one page.** deck.gl occasionally logs
  `BitmapLayer … assertion failed` while several maps initialise at once. It
  comes from lonboard/deck.gl, not from manywidgets, and the maps still render.
- **Static export needs a pre-execute.** lonboard layers carry binary Arrow buffers;
  execute the notebook (`jupyter nbconvert --execute`) so the buffers embed in the
  page.
- **Basemap.** By default the `Map` uses lonboard's carto basemap, whose tiles are
  fetched from the network when the page is viewed (fine for an online docs site).
  Pass `basemap=None` for a fully-offline page (blank background; the data layer
  still renders).

See the [interop example](../examples/lonboard-map.ipynb) for a working map.
