---
title: Linking widgets
---

# Linking widgets

manywidgets are plain anywidgets, so they link like any anywidget — and they're
authored so those links also work in a **static export with no kernel**. There
are two complementary tools.

## 1. `jslink` / `jsdlink` (canonical)

For a plain pass-through link — "when A's trait changes, set B's trait to the
same value" — use `ipywidgets`'s browser-side links. They run entirely in the
browser (no kernel round-trip), so they work both live and statically. The
static-export plugin carries these links over to the exported page automatically.

```python
from ipywidgets import jslink, jsdlink
from manywidgets import Chart, Slider

slider = Slider(label="Height", min=200, max=600, value=320)
chart = Chart(title="Linked chart", height=320)

# one-directional: slider.value -> chart.height
jsdlink((slider, "value"), (chart, "height"))

# bidirectional: jslink((a, "value"), (b, "value"))
```

- `jsdlink(source, target)` — one-directional.
- `jslink(a, b)` — bidirectional.

Use this whenever the two traits should hold the **same value**.

## 2. `mw.link` (transforms & nested paths)

When the link needs a **transform** or has to write a **nested / dotted-path**
target, jslink can't express it. `mw.link` covers those cases. It takes the same
`(widget, "field")` pairs as `jsdlink`:

```python
import manywidgets as mw

slider = mw.Slider(label="Scale", min=1, max=10, value=3)
chart = mw.Chart(title="Linked chart")

# a transform: a JavaScript expression in `v`, the source value
mw.link((slider, "value"), (chart, "height"), js="v * 100 + 100")
```

- `js` runs in the browser, so the link works live and in a static export.
- The link does **not** need to be displayed, and you do not need to keep the
  return value.
- Either endpoint can be any ipywidgets or anywidget widget.
- With no `js` and plain field names, `mw.link` is exactly `jsdlink`
  (`both=True` gives `jslink`).

### Dotted-path targets

```python
# write into a nested dict key (e.g. a lonboard map's view state)
mw.link((zoom_slider, "value"), (some_map, "view_state.zoom"))
```

The link reads the current `view_state`, merges the new `zoom`, and writes the
whole object back so listeners see a single coherent update.

### Static export

In a static export, a link made with `js=` or a dotted path that is **not
displayed** needs `myst-anywidget-static-export` v0.4.0 or later (run
`manywidgets doctor` to check your `myst.yml`). With an older plugin, display
the link object (`display(mw.link(...))`) so it is exported with the page.

### `Binder` (deprecated)

`Binder(source=a, target=b, target_field="height", multiplier=100, offset=100)`
is the older spelling of
`mw.link((a, "value"), (b, "height"), js="v * 100 + 100")`. It still works (live
and static) and emits a `DeprecationWarning`. Earlier versions of `Binder` did
not work in a live kernel; that is fixed.

## From a widget's own JS

A link copies or transforms one value. When a connection needs more than that
(several inputs, a message instead of a trait, drawing one widget inside
another), write a small widget and reach the others with `model.widget(...)`:
see [Reaching other widgets from JS](#reaching-other-widgets).
The lonboard controls (`LayerToggle`, `FilterBinder`, …) are built this way,
and like `mw.link` they work without being displayed.

## Which one?

| Need | Use |
|---|---|
| Same value, A → B | `jsdlink` (or `mw.link`) |
| Same value, A ↔ B | `jslink` (or `mw.link(..., both=True)`) |
| Computed value | `mw.link(..., js="v * 100")` |
| Write a nested dict key | `mw.link` with a dotted target |
| Several inputs, messages, custom logic | a widget of your own with `model.widget(...)` |
