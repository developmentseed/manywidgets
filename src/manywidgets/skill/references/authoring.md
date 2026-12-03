# Authoring a widget

How to write a widget of your own with manywidgets. Start at the first step
that fits and move down only when needed. No Node.js or build step until the
last one.

A widget = a Python class (traitlets tagged `sync=True` are its state) + a JS
function that draws into `el` and reads/writes the same state through `model`.
State is the only bridge between the two.

## 1. Inline in a notebook cell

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

Counter(value=3)
```

`import … from "manywidgets"` works in the `_esm` (string or file) of any class
that extends `mw.BaseWidget`. Only the named-import form is supported
(`import { widget, extend } from "manywidgets"`).

Inside `widget(fn)`, `fn` gets `{ model, el, theme, cleanup }`:

| Want | Write |
|---|---|
| read / write state | `model.get("x")` / `model.set("x", v)` (saves; no `save_changes()`) |
| react to changes | `model.on("x", fn)` or `model.on("a b", fn)`; `fn(newValue)`; auto-removed |
| custom message | `model.on("msg:custom", fn)` |
| cleanup | `cleanup(() => …)` or return a function |
| errors | anything thrown shows as a box in the cell |

Rules:

- Draw from state: handlers only `set`; the `model.on` listener redraws.
- Replace lists/dicts, never mutate them (JS: `model.set("items", [...items, x])`;
  Python: `w.config = {**w.config, "a": 1}`).
- Query inside `el` (`el.querySelector`), never `document` (static export uses
  shadow roots).
- Plain DOM. Do not let a framework take over `el`; mount it in a child div.
- Styles go in `_css`; prefix class names.
- After editing inline JS: re-run the cell and create a new instance.
- Plain anywidget code (`export default { render }`, `change:x` events,
  `save_changes()`) also works unchanged.

## 2. Files beside the notebook

```python
from pathlib import Path

class Meter(mw.BaseWidget):
    _esm = Path("meter.js")       # same JS as above, in a file
    _css = Path("meter.css")
    value = traitlets.Float(20).tag(sync=True)
```

Hot reload: call `mw.dev()` once in the notebook (needs
`pip install "manywidgets[dev]"`); saving the `.js` / `.css` then updates
displayed widgets.

## 3. A folder you import

```bash
manywidgets new widget gauge            # gauge/__init__.py, gauge.js, gauge.css
manywidgets new widget gauge --dir src  # somewhere else
```

```python
from gauge import Gauge
```

The class uses `_esm = mw.asset(__file__, "gauge.js")`. Edits to the JS need a
kernel restart or `mw.dev()`.

## 4. Linking

Nothing special is needed: a widget that redraws from `model.on` and calls
`model.set` on input is linkable both ways with `jslink` / `jsdlink` /
`mw.link(…, js="…")` (see usage.md).

## 5. Theming

Use the `mw-*` classes and `--mw-*` tokens; `theme=` / `style=` then apply
automatically. For canvas/WebGL use `theme.color("accent")` and
`theme.on(redraw)`. See theming.md.

## 6. Reaching other widgets from JS

Pass the other widget as a trait and get a handle:

```python
from ipywidgets import Widget, widget_serialization

class Stepper(mw.BaseWidget):
    _esm = """
    import { widget } from "manywidgets";
    export default widget(async ({ model, el }) => {
      const target = await model.widget("target");
      const button = document.createElement("button");
      button.className = "mw-button";
      button.textContent = "+10";
      button.onclick = () => target.set("value", target.get("value") + 10);
      el.append(button);
    });
    """
    target = traitlets.Instance(Widget).tag(sync=True, **widget_serialization)
```

| Handle | Does |
|---|---|
| `await model.widget("trait")` | handle for one referenced widget (`null` if unset) |
| `await model.widgets("trait")` | handles for a list (array) or dict (object) of widgets. A dict loses its key order in static export (nbformat sorts keys): use a list, or a separate list of keys, when order matters |
| `handle.get(k)` / `handle.set(k, v)` | read / write (set saves) |
| `handle.on("k", fn)` | listen; removed with your widget; returns an unsubscribe |
| `handle.send(msg)` | deliver a custom message to that widget's `msg:custom` listeners, in the browser |
| `await handle.mount(el, { fill: true })` | draw that widget inside `el` (in a wrapper the runtime adds, so it cannot change `el`'s classes or styles); `fill` makes it fill `el` (give `el` a size) |
| `handle.model` | the raw anywidget model |

The same code runs live and in static export; the other widget need not be
displayed. Never write lookup code against the static page's internals
or the widget manager yourself, and never add height hacks
(`height: 100% !important`, resize events) around a mounted map: use
`mount(el, { fill: true })`.

**A widget that works without being displayed** (a controller): do the wiring
in `initialize`, which runs once per widget whether or not it is shown.
`render` is optional.

```js
import { widget } from "manywidgets";

export default widget({
  async initialize({ model }) {                 // { model, host, cleanup }; no el / theme
    const source = await model.widget("source");
    const target = await model.widget("target");
    const apply = () => target.set("value", source.get("value") * 2);
    source.on("value", apply);
    apply();
  },
  render({ model, el }) { /* optional UI */ },
});
```

Static export: needs plugin v0.4.0+; with an older plugin a widget only runs
when displayed. Never use polling loops (`setInterval` / `setTimeout` retries)
to wait for another widget or to re-apply state: `model.widget()` waits for it,
and `handle.on` reports changes.

**lonboard maps**: `import { flyTo, syncCameras, lngLatAt, pointAt } from "manywidgets"`.

- `flyTo(map, { longitude, latitude, zoom, pitch?, bearing?, duration? })`
  (ms, default 4000, `0` jumps; also `flyTo(map, camera, duration)`). A map moves only via fly-to; do not write
  `view_state`.
- `const sync = syncCameras([a, b], { mute?, onMove? })`; `cleanup(sync)`; call
  `sync.pause(ms)` before animating every map yourself. `onMove(viewState, index)`
  is called once per camera change.
- `lngLatAt(viewState, x, y, width, height)` → `[lng, lat]`;
  `pointAt(viewState, lng, lat, width, height)` → `[x, y]` (pitch 0 assumed).
- Listen on the map's `view_state`, not on layer traits (lonboard drops
  listeners on layers when it rebuilds them). Writing layer traits is fine.

Small helpers also exported from `"manywidgets"`: `asNumber(value, fallback)`,
`setByPath(model, "a.b", value)`, `idOf(ref)`, `showError(el, title, err)`.

Plain `render` (no `widget()`): `getWidget({ model, host }, ref)` returns the
same handle; `mountChild({ model, host }, ref, el, { fill })` mounts.

Messages to/from Python (`model.send`, `on_msg`) are plain anywidget and need a
live kernel.

## 7. Extending a built-in widget

Subclass it; `manywidgets:super` is the parent's JS:

```python
class KmStat(mw.Stat):
    _esm = """
    import { extend } from "manywidgets";
    import Stat from "manywidgets:super";

    export default extend(Stat, {
      format(value) { return Number(value).toFixed(1) + " km"; },   // a hook
      render({ el }) { el.title = "distance"; },                    // after the parent's render
    });
    """
    _css = ".manywidgets-stat__value { letter-spacing: -0.02em; }"   # appended to the parent's
```

Published hooks (the complete list):

| Widget | Hook | Notes |
|---|---|---|
| `Stat` | `format(value, { model })` | returns the value text |
| `Chart` | `configure(config, { model })` | Chart.js `{ type, data, options }` before create and every update; mutate or return |
| `Table` | `formatCell(value, column, row)` | return text, or `undefined` for the built-in format |
| `GeoMap` | `onMap(map, { model, el })` | the loaded MapLibre map; may return a cleanup |

Each widget's CSS class names (`widgets-api.md`) are stable; target them from
the subclass's `_css`. To publish a hook in your own widget:
`const format = hook(ctx, "format") ?? defaultFormat` (import `hook`).

## 8. JavaScript libraries

- CDN, no tooling: `import { format } from "https://esm.sh/d3-format@3.1.0";`
  (full URL, pinned version). Viewers fetch it at load time.
- Bundled: `manywidgets new widget gauge --bundled`, then
  `npm install && npm run build` in the folder (esbuild; `src/index.js` →
  `dist/gauge.js`). The `manywidgets` npm package may not be published yet; if
  `npm install` cannot find it, install it from a checkout
  (`npm install <repo>/packages/core`) or use the CDN route.

Bare imports (`import x from "d3"`) and relative imports do not work without
bundling.

## 9. Testing and debugging

- In the notebook: interact, read `w.value`, set `w.value = …`, display the
  same instance twice (both views must agree). JS errors: browser console, and
  the error box in the cell.
- Python: traits/validation need no browser (`w.value = 5; assert …`).
- Static: execute the notebook, `myst build --html`, serve over HTTP, check in
  a browser. Elements are inside shadow roots there.

## 10. Static export checklist

- Synced traits are `sync=True` and JSON-friendly.
- The view redraws from `model.on` listeners.
- Lists/dicts are replaced, not mutated (JS and Python).
- Lookups use `el`; class names are prefixed; styles are in `_css`.
- Imports are `"manywidgets"`, pinned full URLs, or bundled.
- Page logic is in JS or `jslink` / `jsdlink` / `mw.link`, not Python callbacks.
- `myst.yml` pins `myst-anywidget-static-export` v0.4.0+ (`manywidgets doctor`).
- The notebook was re-executed after the last widget-code change.

## Contributing a widget to the manywidgets package

Built-ins live in `src/manywidgets/<name>/` (`widget.py`, `src/index.ts`,
`style.css`, `doc.md`, `tests/`), are TypeScript bundled by esbuild, and import
the same runtime as `@manywidgets/core`. Copy an existing directory
(`cp -r src/manywidgets/slider src/manywidgets/my_widget`), rename, export the
class from `src/manywidgets/__init__.py`, add `dist/widget.js` to
`ensured-targets` / `skip-if-exists` in `pyproject.toml`, add the page to
`docs/myst.yml`. Class names are `manywidgets-<widget>__<part>` and public.
Give every trait `help="…"`. Run `npm run build && npm run typecheck && npm test`,
`pytest`, then `npm run docs:gen` and `npm run skill:gen`. Full notes:
`docs/guides/contributing-a-widget.md`.
