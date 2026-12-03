# Chart

An interactive charting widget powered by [Chart.js](https://www.chartjs.org/).

## Import

```python
from manywidgets import Chart
```

## Example

```{code-cell} python
import numpy as np
from manywidgets import Chart

x = np.linspace(0, 10, 200)
chart = Chart(title="A sine wave", x_label="x", y_label="y", height=320)
chart.add_series(x=x, y=np.sin(x), name="sin")
chart.add_series(x=x, y=np.cos(x), name="cos")
chart
```

## API

### Traits

{api-table}

### Methods

| Method | Description |
|---|---|
| `add_series(x=, y=, data=, series_type=, name=, color=, **opts)` | Append a series (`[[x, y], …]` or separate `x`/`y`; numpy ok). |
| `update_series(index, x=, y=, data=)` | Replace a series' data. |
| `clear_series()` | Remove all series. |
| `set_options(**options)` | Merge extra Chart.js options. |

## Linking

Link like any widget (see the [linking guide](../guides/linking.md)):

```python
from ipywidgets import jsdlink
from manywidgets import Chart, Dropdown

chart = Chart()
kind = Dropdown(options=["line", "bar", "scatter"], value="line")
jsdlink((kind, "value"), (chart, "chart_type"))
```

## Extending

`chart_options` is JSON, so it cannot hold JavaScript functions (tick
formatters, tooltip callbacks, plugins). For those, subclass `Chart` and use
its `configure(config, { model })` hook with
[`extend()`](../guides/create-your-own-widget.md). It receives the complete
Chart.js config (`{ type, data, options }`) just before the chart is created
and before every update; change it in place or return a new one.

```python
import manywidgets as mw

class KmChart(mw.Chart):
    _esm = """
    import { extend } from "manywidgets";
    import Chart from "manywidgets:super";
    export default extend(Chart, {
      configure(config) {
        config.options.scales.y.ticks.callback = (v) => v + " km";
      },
    });
    """

KmChart(series_data=[{"name": "run", "data": [[0, 0], [1, 5], [2, 9]]}])
```
