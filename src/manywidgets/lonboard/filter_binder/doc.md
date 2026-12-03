# FilterBinder

Drive a [lonboard](https://developmentseed.org/lonboard/) layer's `filter_range`
from a `RangeSlider` (uses the layer's `DataFilterExtension`).

```{note}
`manywidgets.lonboard` is optional — install it with
`pip install "manywidgets[lonboard]"`. See the [lonboard guide](../guides/lonboard.md).
This page is reference only; the [interop example](../examples/lonboard-map.ipynb)
shows a **live map** with these controls.
```

## Import

```python
from manywidgets.lonboard import FilterBinder
```

## Example

```python
from lonboard import Map, ScatterplotLayer
from lonboard.layer_extension import DataFilterExtension
from manywidgets import RangeSlider, Column
from manywidgets.lonboard import FilterBinder

layer = ScatterplotLayer.from_geopandas(
    gdf,
    extensions=[DataFilterExtension(filter_size=1)],
    get_filter_value=values,           # one float per row
    filter_range=(lo, hi),
)
m = Map(layer, basemap=None)
slider = RangeSlider(min=lo, max=hi, low=lo, high=hi)
FilterBinder(slider, layer)            # slider.low/high -> layer.filter_range

Column(slider, m)                      # the binder itself needs no display
```

The binding runs in the browser as soon as the binder exists, live and in
static export; you do not have to display it. If you do display it, it shows a
one-line status (`filter: low/high → filter_range [lo, hi]`, class
`manywidgets-filterbinder`); pass `show_status=False` to hide that line.

```{note}
Not displaying the binder needs `myst-anywidget-static-export` **v0.4.0** or
later for static export. With an older plugin, keep it in the displayed layout
(`Column(slider, binder, m)`, with `show_status=False` if you do not want the
status line).
```

## API

{api-table}

For single-ended filtering, pass a `Slider` and set `low_field=high_field="value"`.
Use seconds (not milliseconds) for time filters (see the
[lonboard guide](../guides/lonboard.md)).
