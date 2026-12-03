---
title: Create your own widget
---

# Create your own widget

This guide is for notebook authors who need a widget that manywidgets does not
have. You write it where you are working: first in a cell, later in a file or a
small folder if it grows. Nothing here needs Node.js or a build step.

(To add a widget to the manywidgets package itself, see
[Contributing a widget](contributing-a-widget.md).)

## The mental model

A widget is two pieces that share state:

- A **Python class** whose attributes are
  [traitlets](https://traitlets.readthedocs.io) tagged `sync=True`. These are
  the widget's state.
- A **JavaScript function** that draws into an element `el` and reads and writes
  the same state through `model`.

State is the only bridge. Python never calls your JS and your JS never calls
Python; each side changes a trait and the other side reacts.

Your widget is a plain [anywidget](https://anywidget.dev), like every
manywidgets widget. So it links to them, sits inside `Row` / `Column` / `Grid`,
and exports to a static site with no extra work.

**Live kernel vs static export.** A static export has no Python. Everything your
JS does in the browser keeps working; anything that needs Python to run
(`observe` callbacks, messages to Python) does nothing. Decide early which you
need, because it determines where your logic goes.

| Works in | Live kernel | Static export |
|---|---|---|
| JS reading and writing traits (its own or another widget's) | yes | yes |
| `jslink` / `jsdlink` / `mw.link` | yes | yes |
| Python setting a trait, `observe`, `@validate` | yes | no |
| Messages to and from Python (`model.send`, `on_msg`) | yes | no |

## Step 1: inline in a cell

```python
import traitlets
import manywidgets as mw


class Counter(mw.BaseWidget):
    _esm = """
    import { widget } from "manywidgets";

    export default widget(({ model, el }) => {
      const button = document.createElement("button");
      button.className = "mw-button counter";
      button.onclick = () => model.set("value", model.get("value") + 1);

      const draw = () => { button.textContent = `count is ${model.get("value")}`; };
      model.on("value", draw);
      draw();

      el.append(button);
    });
    """
    value = traitlets.Int(0).tag(sync=True)


counter = Counter(value=3)
counter
```

That is a complete widget. `counter.value` in Python follows the clicks, and
`counter.value = 10` in another cell updates the button.

If you edit the JS, re-run the cell **and create a new instance**. An instance
keeps the JS it was created with.

### What `widget()` gives you

`import { widget } from "manywidgets"` works in any `_esm` of a class that
extends `mw.BaseWidget`, inline or in a file. Your function receives
`{ model, el, theme, cleanup }`:

| You want to | Write |
|---|---|
| Read state | `model.get("value")` |
| Change state | `model.set("value", v)` (it saves; no `save_changes()` needed) |
| React to a change (from Python, a link, or another view) | `model.on("value", fn)`; `fn` gets the new value |
| React to several traits | `model.on("low high", fn)` |
| Draw | Create DOM nodes and append them to `el` |
| Clean up a timer, observer or map instance | `cleanup(() => clearInterval(timer))`, or return a function |
| Look like a built-in | the `mw-*` classes and `--mw-*` variables ([Theming](theming.md)) |

Listeners added with `model.on` are removed for you when the widget goes away.
If your function throws, the error shows as a readable box in the cell (and in
the browser console) instead of an empty output.

`widget()` is optional. A plain anywidget module (`export default { render }`
with `model.on("change:value", fn)` and `model.save_changes()`) works exactly
as the anywidget docs describe, also in static export.

### Rules that matter

- **Draw from state, not from the event.** Have the click handler only `set`,
  and let the `model.on` listener redraw, as above. Then the widget also
  responds to Python, to links, and to a second copy of itself in another cell.
- **Replace lists and dicts, never mutate them.**
  `model.set("items", [...model.get("items"), x])` works. Pushing onto the array
  you got from `model.get` and setting it back fires no change event.
- **Stay inside `el`.** Use `el.querySelector`, not `document.querySelector`. In
  a static export each widget sits in its own shadow root, so `document` lookups
  find nothing.
- **Use plain DOM.** A framework that takes over `el` (React's `createRoot(el)`)
  removes the styles that were put there. Mount it into a child `div` you
  created.
- **Style through `_css`,** not a `<link>` or `<style>` you append. Prefix your
  class names (`.counter`, not `.button`): in a live notebook `_css` applies to
  the whole page.
- The function may be `async`.

## Traits: the Python side

```python
class Gauge(mw.BaseWidget):
    _esm = """
    import { widget } from "manywidgets";
    export default widget(({ model, el }) => {
      const out = document.createElement("div");
      out.className = "mw-card gauge";
      const draw = () => { out.textContent = `${model.get("label")}: ${model.get("value")}`; };
      model.on("label value", draw);
      draw();
      el.append(out);
    });
    """
    value = traitlets.Float(0.0).tag(sync=True)
    label = traitlets.Unicode("").tag(sync=True)
    options = traitlets.List(traitlets.Unicode()).tag(sync=True)
    config = traitlets.Dict().tag(sync=True)

    @traitlets.validate("value")
    def _clamp(self, proposal):
        return max(0.0, proposal["value"])


gauge = Gauge(label="speed", value=42)
gauge
```

- Only traits tagged `sync=True` reach the browser.
- Use JSON-friendly types: `Int`, `Float`, `Bool`, `Unicode`, `List`, `Dict`.
  Convert numpy arrays with `.tolist()`.
- **Reassign, don't mutate.** `w.config["a"] = 1` and `w.options.append("x")`
  send nothing. Write `w.config = {**w.config, "a": 1}`.
- Never put a secret in a synced trait. It is stored in the notebook and
  published with the page.

Reacting in Python needs a live kernel:

```python
def on_value(change):
    print(change["old"], "->", change["new"])

counter.observe(on_value, names="value")
```

## Step 2: files beside the notebook

When the JS outgrows a string, move it into files and point at them:

```python
from pathlib import Path


class Meter(mw.BaseWidget):
    _esm = Path("meter.js")
    _css = Path("meter.css")
    value = traitlets.Float(20).tag(sync=True)


meter = Meter(value=35)
meter
```

```js
// meter.js
import { widget } from "manywidgets";

export default widget(({ model, el }) => {
  const bar = document.createElement("div");
  bar.className = "meter";
  const fill = document.createElement("div");
  fill.className = "meter__fill";
  bar.append(fill);

  const draw = () => {
    fill.style.width = `${model.get("value")}%`;
    fill.textContent = model.get("value");
  };
  model.on("value", draw);
  draw();

  el.append(bar);
});
```

```css
/* meter.css */
.meter {
  width: 240px;
  border: 1px solid var(--mw-color-border);
  border-radius: var(--mw-radius-3);
  overflow: hidden;
}
.meter__fill {
  background: var(--mw-color-accent);
  color: var(--mw-color-on-accent);
  font: var(--mw-font-size-sm) var(--mw-font-family);
  padding: 2px 6px;
  box-sizing: border-box;
}
```

Relative paths resolve against the notebook's working directory. The file is
read when the class is defined, so after an edit re-run the class cell and
create a new instance, or turn on hot reload.

**Hot reload.** Call `mw.dev()` once, anywhere in the notebook:

% no-run
```python
mw.dev()
```

Saving `meter.js` or `meter.css` then updates widgets that are already on
screen and keeps their state. It needs the `watchfiles` package
(`pip install "manywidgets[dev]"`); without it, `mw.dev()` prints how to get it.

## Step 3: a folder you import

When several notebooks use the widget, give it a folder:

```bash
manywidgets new widget speedo
```

```
speedo/
  __init__.py     the Python class
  speedo.js       the JavaScript
  speedo.css      the styles
```

```python
from speedo import Speedo

Speedo(label="Speed", value=42)
```

A folder beside the notebook imports with no `sys.path` changes
(`--dir DIR` puts it somewhere else). The class finds its files with
`mw.asset(__file__, "speedo.js")`, so it works from any notebook.

Python caches the import, so an edit to `speedo.js` shows after a kernel
restart, or immediately with `mw.dev()`. An edit to `__init__.py` always needs
a restart or `importlib.reload(speedo)`.

## Linking to other widgets

Your JS needs nothing special to be linked. A link is a `set` on the target, so
a widget that redraws from `model.on` and calls `model.set` on user input is
already linkable in both directions.

```python
from ipywidgets import jsdlink, jslink

stat = mw.Stat(label="clicks", value=0)
clicks = Counter()
jsdlink((clicks, "value"), (stat, "value"))            # clicks drives stat

slider = mw.Slider(value=5, min=0, max=50, label="two-way")
jslink((slider, "value"), (clicks, "value"))           # each drives the other

mw.Column(mw.Row(clicks, stat), slider)
```

`jslink` / `jsdlink` copy a value. For a computed value or a nested target, use
`mw.link` with a JavaScript expression in `v`:

```python
level = Meter(value=0)
mw.link((clicks, "value"), (level, "value"), js="Math.min(100, v * 10)")
level
```

All three run in the browser, so they work live and in static export, between
your widgets, manywidgets widgets and other anywidgets in any combination. See
[Linking widgets](linking.md).

To compute something in Python instead, use `observe`. That needs a live
kernel; for a page you will export, use `mw.link(js=…)` or put the computation
in a widget's JS.

## Theming

Use the `mw-*` classes and the `--mw-*` CSS variables and your widget follows
`theme=` / `style=`, dark mode, and the container it is placed in:

```python
Counter(value=1, style={"--mw-color-accent": "#b91c1c"})
```

`mw-button`, `mw-card`, `mw-chip`, `mw-switch`, `mw-range`, `mw-tile`,
`mw-input`, `mw-label`, `mw-muted`, `mw-status`, `mw-tooltip`, `mw-row` and
`mw-stack` are available in every `widget()`. For canvas or WebGL drawing, where CSS variables do not
reach, read resolved values from `theme`:

```python
class Dot(mw.BaseWidget):
    _esm = """
    import { widget } from "manywidgets";
    export default widget(({ el, theme }) => {
      const canvas = document.createElement("canvas");
      canvas.width = 60; canvas.height = 60;
      const draw = () => {
        const g = canvas.getContext("2d");
        g.clearRect(0, 0, 60, 60);
        g.fillStyle = theme.color("accent");
        g.beginPath(); g.arc(30, 30, 24, 0, 2 * Math.PI); g.fill();
      };
      theme.on(draw);          // theme or light/dark mode changed
      draw();
      el.append(canvas);
    });
    """


Dot(style={"--mw-color-accent": "#0f766e"})
```

The [Theming guide](theming.md) lists the tokens and classes.

(reaching-other-widgets)=
## Reaching other widgets from JS

Links cover most cases. Use this section when your widget must drive another
widget itself, or draw another widget inside itself.

Pass the other widget in as a trait:

```python
from ipywidgets import Widget, widget_serialization


class Stepper(mw.BaseWidget):
    _esm = """
    import { widget } from "manywidgets";
    export default widget(async ({ model, el }) => {
      const target = await model.widget("target");

      const button = document.createElement("button");
      button.className = "mw-button stepper";
      button.textContent = "+10";
      button.onclick = () => target.set("value", target.get("value") + 10);
      el.append(button);
    });
    """
    target = traitlets.Instance(Widget).tag(sync=True, **widget_serialization)


shared = mw.Slider(label="shared", min=0, max=100, value=20)
mw.Row(Stepper(target=shared), shared)
```

`model.widget("target")` returns a handle to the other widget. It is the same
code live and in static export, and the other widget does not have to be
displayed.

| Handle | Does |
|---|---|
| `handle.get("x")` / `handle.set("x", v)` | read / write a trait (`set` saves) |
| `handle.on("x", fn)` | listen for a change; removed with your widget |
| `handle.send(msg)` | deliver a custom message to that widget's `msg:custom` listeners |
| `handle.mount(el, { fill })` | draw that widget inside `el` |
| `handle.model` | the underlying anywidget model |

For a list or dict of widgets (`traitlets.List(traitlets.Instance(Widget))`,
`traitlets.Dict(...)`), `await model.widgets("items")` returns handles in the
same shape: an array for a list, an object with the same keys for a dict.

```{note}
A dict trait does **not** keep its key order in a static export (the notebook
format sorts keys when it stores widget state). Use a dict to look widgets up
by name; when order matters, use a list, or keep the order in a separate list
of keys.
```

**Draw a widget inside yours.** Often you do not need this: put the widgets in a
`Row`, `Column` or `Grid`. For a real container:

```python
class Card(mw.BaseWidget):
    _esm = """
    import { widget } from "manywidgets";
    export default widget(async ({ model, el }) => {
      const card = document.createElement("div");
      card.className = "mw-card card";
      const title = document.createElement("div");
      title.className = "mw-label";
      title.textContent = model.get("title");
      const slot = document.createElement("div");
      slot.style.height = "220px";
      card.append(title, slot);
      el.append(card);

      const child = await model.widget("child");
      await child.mount(slot, { fill: true });
    });
    """
    title = traitlets.Unicode("").tag(sync=True)
    child = traitlets.Instance(Widget).tag(sync=True, **widget_serialization)


chart = mw.Chart(series_data=[{"name": "a", "data": [[0, 1], [1, 3], [2, 2]]}])
Card(title="Inside a card", child=chart)
```

`{ fill: true }` makes the child fill `slot`, including maps and other canvas
widgets that otherwise collapse to zero height. Give `slot` a size (a height, a
grid cell, `inset: 0`), by a class or inline; nothing else is needed. The child
is drawn in an element of its own inside `slot`, so it cannot change `slot`'s
classes or styles.

**Send a message to another widget.** Some widgets react to messages rather
than traits (lonboard's `fly-to` is one). `handle.send` delivers one in the
browser, with no kernel involved:

```python
class Flasher(mw.BaseWidget):
    _esm = """
    import { widget } from "manywidgets";
    export default widget(({ model, el }) => {
      const box = document.createElement("div");
      box.className = "mw-card flasher";
      box.textContent = "waiting";
      model.on("msg:custom", (msg) => { box.textContent = "got " + msg.type; });
      el.append(box);
    });
    """


class Sender(mw.BaseWidget):
    _esm = """
    import { widget } from "manywidgets";
    export default widget(async ({ model, el }) => {
      const target = await model.widget("target");
      const button = document.createElement("button");
      button.className = "mw-button sender";
      button.textContent = "flash";
      button.onclick = () => target.send({ type: "flash" });
      el.append(button);
    });
    """
    target = traitlets.Instance(Widget).tag(sync=True, **widget_serialization)


flasher = Flasher()
mw.Row(Sender(target=flasher), flasher)
```

For lonboard maps, the runtime has ready-made helpers (`flyTo`, `syncCameras`);
see the [lonboard guide](lonboard.md).

**A widget that works without being displayed.** Logic that only connects other
widgets belongs in `initialize`, which runs once when the widget is created,
whether or not it is ever shown. `render` stays optional:

```python
class Doubler(mw.BaseWidget):
    _esm = """
    import { widget } from "manywidgets";
    export default widget({
      async initialize({ model }) {
        const source = await model.widget("source");
        const target = await model.widget("target");
        const apply = () => target.set("value", source.get("value") * 2);
        source.on("value", apply);
        apply();
      },
    });
    """
    source = traitlets.Instance(Widget).tag(sync=True, **widget_serialization)
    target = traitlets.Instance(Widget).tag(sync=True, **widget_serialization)


a = mw.Slider(label="a", min=0, max=10, value=2)
doubled = mw.Stat(label="doubled")
Doubler(source=a, target=doubled)        # not displayed
mw.Row(a, doubled)
```

In a static export this needs `myst-anywidget-static-export` v0.4.0 or later;
with an older plugin a widget runs only if it is displayed.

**Messages to and from Python** are plain anywidget (`model.send(...)` in JS,
`self.on_msg(...)` and `self.send(...)` in Python) and need a live kernel. In a
static export `model.send` does nothing and raises no error.

## Extending a built-in widget

To change how a built-in widget behaves, subclass it and extend its JS.
`manywidgets:super` is the parent class's JS:

```python
class KmStat(mw.Stat):
    _esm = """
    import { extend } from "manywidgets";
    import Stat from "manywidgets:super";

    export default extend(Stat, {
      format(value) { return Number(value).toFixed(1) + " km"; },     // a hook
      render({ el }) { el.title = "distance"; },                      // runs after Stat's render
    });
    """
    _css = """
    .manywidgets-stat__value { letter-spacing: -0.02em; }
    """


KmStat(label="Distance", value=12.345)
```

- A **hook** replaces one piece of the parent's behaviour. The built-ins
  publish these:

  | Widget | Hook | Purpose |
  |---|---|---|
  | `Stat` | `format(value)` | the text shown for the value |
  | `Chart` | `configure(config)` | change the Chart.js config (tick callbacks, plugins, …) |
  | `Table` | `formatCell(value, column, row)` | the text of a cell (`undefined` keeps the default) |
  | `GeoMap` | `onMap(map)` | the MapLibre map, once loaded (add controls, layers, handlers) |

- `render(ctx)` runs after the parent has drawn into `el`, with the same
  context `widget()` gives.
- The subclass's `_css` is added after the parent's.
- Each widget's page lists its class names (`.manywidgets-stat__value`, …);
  they are stable and safe to target.

A tick formatter, which Chart's JSON options cannot express:

```python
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

## Using JavaScript libraries

Your JS is loaded from a string, so `import x from "d3"` and
`import "./helper.js"` cannot resolve. There are two ways to use a library.

**Import from a CDN** (no tooling). Use a full URL and pin the version:

```python
class Money(mw.BaseWidget):
    _esm = """
    import { widget } from "manywidgets";
    import { format } from "https://esm.sh/d3-format@3.1.0";

    export default widget(({ model, el }) => {
      const out = document.createElement("code");
      out.className = "money";
      const draw = () => { out.textContent = format(",.2f")(model.get("value")); };
      model.on("value", draw);
      draw();
      el.append(out);
    });
    """
    value = traitlets.Float(0.0).tag(sync=True)


Money(value=1234567.891)
```

This works live and in static export. The cost: every viewer's browser fetches
the library, so the page no longer works offline or when the CDN is down.

**Bundle it** when the page must be self-contained, or when you want to split
your own code across files:

```bash
manywidgets new widget gauge --bundled
cd gauge && npm install && npm run build      # or: npm run dev (rebuild on save)
```

This adds a `package.json` with esbuild. You write normal imports in
`src/index.js` (including `import { widget } from "manywidgets"`, which then
comes from the `manywidgets` npm package), and the widget loads the single
bundled file `dist/gauge.js`.

```{note}
The `manywidgets` npm package is not on npm yet. Until it is, install the
runtime from a checkout of the repository before building:
`npm install /path/to/manywidgets/packages/core`.
```

## Testing and debugging

**In the notebook.** Display the widget, interact with it, then check both
directions: read `widget.value` in a cell, and set `widget.value = ...` and
watch the view. Display the same instance in two cells; both should stay in
step. `console.log` output and JS errors are in the browser's developer
console; errors thrown inside `widget()` also show in the cell.

**Python tests.** Traits, defaults and validation need no browser:

```python
def test_counter():
    w = Counter()
    seen = []
    w.observe(lambda change: seen.append(change["new"]), names="value")
    w.value = 5
    assert w.value == 5 and seen == [5]
    assert Counter.class_traits()["value"].metadata["sync"] is True

test_counter()
```

**The static page.** Check the built page whenever the notebook will be
published; see [Static export](static-export.md). On the built page your widget
is inside a shadow root, so `document.querySelector` in the console will not
find its elements.

## Static export checklist

- [ ] Every synced trait is tagged `sync=True` and holds JSON-friendly data.
- [ ] The view redraws from `model.on` listeners, not from its own click
      handlers.
- [ ] Lists and dicts are replaced, not mutated, in both JS and Python.
- [ ] Lookups use `el`, class names are prefixed, styles are in `_css`.
- [ ] Imports are `"manywidgets"`, full URLs with a pinned version, or bundled.
- [ ] Anything that must work on the published page runs in JS or through
      `jslink` / `jsdlink` / `mw.link`, not in a Python callback.
- [ ] `myst.yml` pins `myst-anywidget-static-export` v0.4.0 or later
      (`manywidgets doctor` checks this).
- [ ] The notebook was re-executed after the last change to widget code (the JS
      and CSS are copied into the notebook when it runs), and the built page was
      opened over HTTP and checked in a browser.
