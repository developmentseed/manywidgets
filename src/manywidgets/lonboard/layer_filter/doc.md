# LayerFilter

A checkbox legend that filters a [lonboard](https://developmentseed.org/lonboard/)
layer by category (writes `filter_categories` via the layer's `DataFilterExtension`).

```{note}
`manywidgets.lonboard` is optional — install it with
`pip install "manywidgets[lonboard]"`. See the [lonboard guide](../guides/lonboard.md).
This page is reference only; the [interop example](../examples/lonboard-map.ipynb)
shows a **live map** with these controls.
```

## Import

```python
from manywidgets.lonboard import LayerFilter
```

## Example

```python
from lonboard import Map, ScatterplotLayer
from lonboard.layer_extension import DataFilterExtension
from manywidgets import Column
from manywidgets.lonboard import LayerFilter

layer = ScatterplotLayer.from_geopandas(
    gdf,
    extensions=[DataFilterExtension(category_size=1)],
    get_filter_category=bands,          # one category per row
    filter_categories=[0, 1, 2, 3],
)
m = Map(layer, basemap=None)
legend = LayerFilter(layer, categories=[[0, "Shallow"], [1, "Mid"], [2, "Deep"], [3, "Very deep"]], label="Depth")

Column(legend, m)
```

## API

{api-table}

## Without the checkboxes

The layer follows `value` (the list of enabled categories) whether or not the
legend is displayed, so another widget can drive the filter (static export:
plugin v0.4.0 or later):

```python
import manywidgets as mw

depth = mw.Dropdown(label="Depth", options=[["All", "all"], ["Deep only", "deep"]], value="all")
flt = LayerFilter(layer, categories=[0, 1, 2, 3])          # not displayed
mw.link((depth, "value"), (flt, "value"), js="v === 'deep' ? [2, 3] : [0, 1, 2, 3]")
mw.Column(depth, m)
```
