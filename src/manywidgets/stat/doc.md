# Stat

A compact metric card: label, value, unit, and an optional signed delta.
Long values shrink to fit the card, and the unit wraps below the value when
there isn't room beside it.

## Import

```python
from manywidgets import Stat
```

## Example

Read-only — drive it from another widget (see the
[linking guide](../guides/linking.md)). Click the button:

```{code-cell} python
from ipywidgets import jsdlink
from manywidgets import Button, Stat

btn = Button(label="+1")
clicks = Stat(label="Clicks", value=0)
jsdlink((btn, "clicks"), (clicks, "value"))
display(btn, clicks)
```

## API

{api-table}

## Extending

`Stat` publishes one hook for [`extend()`](../guides/create-your-own-widget.md):
`format(value, { model })` returns the text shown for the value.

```python
import manywidgets as mw

class KmStat(mw.Stat):
    _esm = """
    import { extend } from "manywidgets";
    import Stat from "manywidgets:super";
    export default extend(Stat, {
      format(value) { return Number(value).toFixed(1) + " km"; },
    });
    """
```
