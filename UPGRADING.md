# Upgrading manywidgets

How to move a project from one manywidgets version to the next. Each section is
"before → after", with a search pattern to find the code that needs a change.
The full list of changes is in [CHANGELOG.md](CHANGELOG.md).

Upgrading is always the same two steps: install the new version
(`uv add manywidgets@<version>` or `pip install -U manywidgets`) and re-execute
your notebooks. Widget JavaScript is stored in the executed notebook, so pages
you already exported keep working with the version they were built with.

## Compatibility

| manywidgets | minimum `myst-anywidget-static-export` | `host.protocol` |
|---|---|---|
| 0.3.x and earlier | v0.2.0 (v0.3.2 for `Fullscreen` deep links) | none |
| next release (unreleased) | **v0.4.0** | 1 |

- Run `manywidgets doctor` in the folder that holds your `myst.yml` to check the
  pinned plugin against the installed manywidgets.
- With an older plugin, widgets still render in a reduced compatibility mode and
  the browser console shows "Update the plugin in myst.yml to v0.4.0 or later".
  What does not work there: anything that is not displayed (`mw.link(...)` with
  `js=` or a dotted path; `LayerToggle`, `LayerFilter`, `FilterBinder` or a
  custom `widget({ initialize })` that you did not put on the page). Display it
  and it works as before.
- A live kernel (JupyterLab, VS Code, …) has no plugin and needs nothing.

## Unreleased (from 0.3.0)

### Nothing to change

These keep working untouched:

- plain anywidget widgets (`export default { render }`), `BaseWidget`, `_esm`,
  `_css`, traitlets with `.tag(sync=True)` and `widget_serialization`;
- `ipywidgets.jslink` / `jsdlink`;
- every built-in widget's traits and constructor;
- `from manywidgets._base import BaseWidget, asset` (but see below);
- custom widgets that carry a vendored copy of the old `@manywidgets/core`
  helpers (`resolveModel`, `renderChild`, …). You can delete that copy when you
  are ready; nothing forces it in this release.

### Update the static-export plugin

Search `myst.yml` for `myst-anywidget-static-export`:

```yaml
# before
plugins:
  - https://github.com/developmentseed/myst-anywidget-static-export/releases/download/v0.3.1/plugin.mjs
# after
plugins:
  - https://github.com/developmentseed/myst-anywidget-static-export/releases/download/v0.4.0/plugin.mjs
```

If you cannot move to v0.4.0 yet, use at least v0.3.2. **With v0.3.1 or older,
`Fullscreen`'s expand button and `?fullscreen=` links do not open**:
manywidgets no longer carries its workaround for the plugin bug fixed in
v0.3.2. `manywidgets doctor` says so when it finds such a pin.

### `Binder(...)` → `mw.link(...)`

Search: `Binder(`

```python
# before
from manywidgets import Binder
b = Binder(source=slider, source_field="value",
           target=chart, target_field="height",
           multiplier=100, offset=200)
display(slider, chart, b)          # had to be displayed

# after
import manywidgets as mw
mw.link((slider, "value"), (chart, "height"), js="v * 100 + 200")
display(slider, chart)             # the link needs no display
```

| `Binder` argument | `mw.link` |
|---|---|
| `source=a, source_field="x"` | `(a, "x")` as the first argument |
| `target=b, target_field="y.z"` | `(b, "y.z")` as the second argument |
| `multiplier=m, offset=o` | `js="v * m + o"` |
| `source="slider_1"` (an id string) | pass the widget itself |

`Binder` still works and emits a `DeprecationWarning`. It will be removed two
minor versions after the release that introduces `mw.link`. Two things about it
changed:

- It now works in a live kernel (it did not before).
- Its status line reads `link: value → height (…)` in an element with class
  `manywidgets-link`. Before it was `✅ …` in `.manywidgets-binder`. Update any
  test or CSS that looked for the old text or class.

### Custom widgets: import the runtime instead of vendoring helpers

Search your widget JS for: `__myst_anywidget_hosts`, `function resolveModel`,
`function renderChild`, `function safeSaveChanges`

```js
// before: ~150 copied lines, then
async function render({ model, el, host }) {
  const map = await resolveModel(model, idOf(model.get("map")));
  await renderChild({ model, host }, model.get("map"), mapDiv);
  model.set("selected", keys); safeSaveChanges(model);
  map.sendCustom({ type: "fly-to", … });
}
export default { render };

// after: no copied code
import { widget } from "manywidgets";

export default widget(async ({ model, el }) => {
  const map = await model.widget("map");
  await map.mount(mapDiv, { fill: true });
  model.set("selected", keys);                  // saves
  map.send({ type: "fly-to", … });
});
```

| Old (vendored `@manywidgets/core`) | New (`"manywidgets"`) |
|---|---|
| `resolveModel(model, idOf(model.get("t")))` | `await model.widget("t")` (or `getWidget({ model, host }, ref)` in a plain `render`) |
| a list of refs, `Promise.all(refs.map(resolveModel…))` | `await model.widgets("t")` |
| `handle.set(k, v); handle.save()` | `handle.set(k, v)` |
| `handle.setByPath("a.b", v)` | `setByPath(handle.model, "a.b", v)` |
| `handle.sendCustom(msg)` | `handle.send(msg)` |
| `handle.on("x", fn)` (never removed) | `handle.on("x", fn)` (removed on cleanup; returns an unsubscribe) |
| `renderChild(args, ref, el)` | `handle.mount(el)` (or `mountChild(args, ref, el)`) |
| `safeSaveChanges(model)` | nothing (`model.set` saves), or `model.save_changes()` |
| `onChanges(model, ["a", "b"], fn)` | `model.on("a b", fn)` |
| `applyThemeVars(el, model)` | nothing inside `widget()`; `applyTheme(el, model)` in a plain `render` |
| your own `asNumber`, `idOf`, `setByPath` copies | `import { asNumber, idOf, setByPath } from "manywidgets"` (same behaviour) |

**Parallel lists of references → one dict.** If a widget passed several widgets
as position-aligned lists (`maps=[a, b]` next to `labels=["Before", "After"]`)
because the old helpers could only resolve a flat list, you can now use a dict
trait and `await model.widgets("maps")`, which returns an object with the same
keys. This changes the widget's constructor calls in your notebooks
(`maps={"before": a, "after": b}`), and the notebooks must be re-executed. A
dict does not keep its key order in a static export (the notebook format sorts
keys), so keep a list when order matters.

**`mount()` draws the child in an element of its own.** `handle.mount(el)` and
`mountChild(args, ref, el)` add one wrapper `<div data-mw-mount>` inside `el`
and render the child there (with `renderChild`, the child was rendered onto
`el` itself and could replace `el`'s classes or set theme variables on it).
Your element keeps its classes, so size it however you like. What to check:

- CSS that relied on the child being a *direct* child of your element
  (`.slot > .some-child`): use a descendant selector.
- Without `fill`, the wrapper is `display: contents` and does not affect
  layout. With `fill: true` it is `width: 100%; height: 100%`, so your element
  needs a definite height (a fixed height, a stretched grid or flex cell,
  `position: absolute; inset: 0`). An element whose height is `auto` gives a
  0px-tall child, as before.
- Code that looked for the child with `el.firstElementChild` now finds the
  wrapper.

Also remove, once you are on plugin v0.4.0:

- **Height workarounds.** Search: `fixMapHeights`, `height: 100% !important`,
  `dispatchEvent(new Event("resize"))`. Use `mount(el, { fill: true })`; give
  the mount element a size and nothing else.
- **Polling loops** that re-apply state every 50–100 ms (search: `setTimeout(loop`,
  `POLL_MS`). Use `handle.on("trait", fn)`.
- **`_myst_child_traits`** on your Python classes (search: `_myst_child_traits`).
  It was never read by the plugin.

### Controller widgets no longer need to be displayed

Search: `FilterBinder(`, `LayerToggle(`, `LayerFilter(`

```python
# before: the binder had to be in the layout to do anything in a static export
binder = FilterBinder(slider, layer)
Column(slider, binder, m)

# after (plugin v0.4.0+): create it and forget it
FilterBinder(slider, layer)
Column(slider, m)
```

`LayerToggle`, `LayerFilter` and `FilterBinder` now do their work when they are
created (anywidget's `initialize`), not when they are drawn, so they also work
as invisible controllers driven by a link:
`mw.link((toggle, "value"), (LayerToggle(layer), "value"))`. Displaying them
still works and still shows their UI. With plugin ≤ 0.3.x they run only when
displayed, as before.

To keep `FilterBinder` or an `mw.link` in the layout without its status line,
pass `show_status=False`.

### JS functions in Chart / GeoMap / Table: use a hook

Search your subclasses' JS for copies of a built-in's `render`, or for code
that reaches into its DOM after rendering.

```python
# before: no supported way (JSON options cannot hold functions)
# after
class KmChart(mw.Chart):
    _esm = """
    import { extend } from "manywidgets";
    import Chart from "manywidgets:super";
    export default extend(Chart, {
      configure(config) { config.options.scales.y.ticks.callback = (v) => v + " km"; },
    });
    """
```

| Widget | Hook | Called |
|---|---|---|
| `Chart` | `configure(config, { model })` | with the Chart.js `{ type, data, options }` before the chart is created and before every update; mutate it or return a new one |
| `GeoMap` | `onMap(map, { model, el })` | once, with the MapLibre map after it loads; may return a cleanup |
| `Table` | `formatCell(value, column, row)` | for every cell; return the text, or `undefined` for the built-in format |
| `Stat` | `format(value, { model })` | for the value text |

### lonboard maps from your own JS: use the helpers

Search your widget JS for: `"fly-to"`, `view_state`, `transitionDuration`

```js
// before
map.sendCustom({ type: "fly-to", longitude, latitude, zoom, transitionDuration: 1500 });
a.on("change:view_state", () => { /* copy the camera to b, guard against echo … */ });

// after
import { flyTo, syncCameras, lngLatAt, pointAt } from "manywidgets";

flyTo(map, { longitude, latitude, zoom, duration: 1500 });
const sync = syncCameras([a, b]);     // cleanup(sync) to stop; sync.pause(ms) while you animate both
const [lng, lat] = lngLatAt(a.get("view_state"), x, y, width, height);   // pitch 0
const [px, py] = pointAt(a.get("view_state"), lng, lat, width, height);
```

If you had local helpers with the usual shapes, the runtime's are drop-in:
`flyTo(map, camera, duration)` (duration as a third argument) and
`syncCameras(maps, onMove)` (a function as the second argument) are accepted,
and `lngLatAt` / `pointAt` take the view state first. The one rename: a local
`sync.mute(ms)` becomes `sync.pause(ms)`.

Do not move a map by writing its `view_state` trait; it does not reliably move
a rendered map. Remove any polling you used to keep maps in step.

### Private imports → public

Search: `from manywidgets._base import`

```python
# before
from manywidgets._base import BaseWidget, asset
# after
import manywidgets as mw      # mw.BaseWidget, mw.asset
```

The private path still works.

### Changed text, class names and DOM

Update tests or CSS that looked for the old values.

| Widget | Before | After |
|---|---|---|
| `FilterBinder` status line | `🔗 connecting…`, then `✅ <label> [lo, hi]`, styled inline | `filter: connecting… <label>`, then `filter: <label> [lo, hi]`; classes `manywidgets-filterbinder mw-status`; no inline styles (restyle with CSS or tokens); `show_status=False` hides it |
| `Binder` / `mw.link` status line | `✅ …` in `.manywidgets-binder`, styled inline | `link: a → b (…)`; classes `manywidgets-link mw-status`; no inline styles; `show_status=False` hides it |
| `LayerToggle`, `LayerFilter`, `MapFlyer` | fixed colours | drawn with `--mw-*` tokens: they follow `theme=` / `style=`, their container's theme and dark mode. `MapFlyer`'s label is now the small muted uppercase label the other controls use |
| `LayerFilter` | list items had no class | each item is `.manywidgets-layerfilter__item`; the checkboxes follow `value` when it is changed from outside |
| `MapCompare` | `position` was written when a drag ended | `position` is written during the drag, so a linked slider follows live. The `width/height: 100% !important` rules are gone from its CSS (the maps are sized by `mount(el, { fill: true })`); its root element has the class `manywidgets-mapcompare` |
| `Toggle`, `LayerToggle`, `mw-switch` | the thumb used `--mw-color-surface` (nearly invisible on a dark theme) | the thumb is `--mw-toggle-thumb-color`, default `#ffffff` |
| `mw-label`, `mw-tile__label`, `mw-chip` (pressed) | fixed to the general tokens | same look; now adjustable with `--mw-label-*` and `--mw-chip-pressed-*` |
| every built-in | `margin: 10px 0` hardcoded | `margin: var(--mw-widget-margin, 10px 0)`: set `--mw-widget-margin` (e.g. on a container) to change the spacing |
| `Row`, `Column`, `Grid`, `GridItem`, `Fullscreen`, `MapCompare` | synced a `_myst_child_traits` trait | the trait is removed (nothing read it) |

Every other class name is unchanged. Each widget's page now lists its class
names; those are stable from this release on.

### Themes: an explicit theme now beats the page

Search: `light_theme(`, `dark_theme(`, `radix_theme(`, `themes.light`, `themes.dark`

Before, the colours of `light_theme()` / `dark_theme()` deferred to the page:
on a MyST site (and for text, background and borders in JupyterLab) the page's
own colours won, so `theme=mw.themes.dark_theme(accent="green")` often changed
nothing visible. Now an explicit `theme=` wins over the page, like `style=`
always did.

| | Before | After |
|---|---|---|
| `dark_theme()` on a light page | page's light background and text | dark widgets |
| `light_theme(accent="crimson")` on a MyST site | the site's accent | crimson |
| a partial `Theme(color_accent="…")`, or no theme | follows the page | unchanged: follows the page |

If you applied one of these themes and relied on the widgets still following
the page's light/dark mode, remove the theme or use a partial `Theme(...)` with
only the tokens you want to fix.

The full order, first match wins: `style=` → `theme=` → a token set in the
widget's own `_css` → the nearest container's `style=` / `theme=` → the page's
colours → manywidgets defaults. Two related fixes:

- A token set in a custom widget's own CSS (`.my-widget { --mw-color-accent: … }`)
  used to lose to the built-in defaults when the widget was not inside a
  container. It now wins (the defaults have zero specificity).
- `light_theme()`, `dark_theme()` and `radix_theme()` accept `Theme` fields as
  keywords: `dark_theme(accent="green", color_surface="#101211")`. Before, that
  raised `TypeError`; `.extend(...)` still works.

### Behaviour changes that could surprise

- **Containers now apply `theme=` / `style=`.** `Row`, `Column`, `Grid` and
  `GridItem` accepted these arguments before and ignored them. Now the theme is
  applied and cascades to the children. If you passed a theme to a container
  and separately themed the children to get the same look, nothing changes; if
  you passed one "just in case", the children now pick it up. A child's own
  `theme=` / `style=` still wins over its container's.
- **`_css` of a subclass that extends its parent's JS is appended.** If a
  subclass's `_esm` contains `import … from "manywidgets:super"`, its `_css` is
  added after the parent's CSS. In every other case a subclass's `_css` replaces
  the parent's, as in anywidget.
- **`_esm` text that imports `"manywidgets"` is rewritten** before it is synced:
  the import line becomes a `const`, and the runtime is appended to the module.
  Line numbers in browser stack traces still match your file. An unsupported
  form (`import mw from "manywidgets"`, `export … from "manywidgets"`,
  `import("manywidgets")`) raises a `ValueError` when the class is defined.
- **Controller widgets react to events, not a timer.** `LayerToggle`,
  `LayerFilter`, `FilterBinder` and `MapCompare` used to re-apply their state
  every 50–100 ms. They now act once at start and then on each change. If
  something else overwrites the layer trait they control, they no longer
  silently put it back.
- **Built-in widgets clean up after themselves.** Listeners, timers and
  observers are removed when a view is closed. Code that kept using a built-in's
  DOM after its output was cleared will find it inert.
- **`theme.on(fn)` (in `widget()`) also calls `fn` once when the widget is first
  attached to the page.** Theme values cannot be resolved before that.
- **Each built-in widget's JS is about 14 kB larger** (the shared runtime is
  bundled into each one, and a notebook stores the JS of every widget class it
  uses). An executed notebook with many different widget classes grows by that
  much per class, not per instance.
- **With plugin v0.4.0, setting a trait to the value it already has no longer
  fires a change event in static export** (it never did in a live kernel).
  Code that relied on the extra event to force a redraw should call its redraw
  function directly.

### Deprecated in this release

| Deprecated | Use instead | Warning |
|---|---|---|
| `manywidgets.Binder` | `manywidgets.link` | `DeprecationWarning` at construction |
| JS `safeSaveChanges(model)` | `model.save_changes()`, or `widget()`'s `model.set` | one `console.warn` per page |
| JS `onChanges(model, names, fn)` | `model.on("a b", fn)` | one `console.warn` per page |
| JS `resolveModel(model, id)` | `model.widget("trait")`, or `getWidget({ model, host }, ref)` | one `console.warn` per page |

The JS warnings can only come from your own code: the built-in widgets no
longer call these functions.

`resolveModel` is now a thin alias. It still returns an object with `get`,
`set`, `save`, `setByPath`, `on`, `sendCustom` and `model`, but it resolves one
model (through the same path as `model.widget`) and no longer searches the
static page for copies of a widget. With plugin v0.4.0 there is one model per
widget, so nothing changes; with an older plugin, prefer `getWidget`, which
handles the copies.

Removed from `@manywidgets/core` (they were never importable from a notebook;
this only matters if you build against `packages/core` directly):
`getStaticRegistry`, `findAllInRegistry`.
