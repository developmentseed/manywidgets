# Changelog

All notable changes to manywidgets. Upgrade steps for each release are in
[UPGRADING.md](UPGRADING.md).

## Unreleased

### Added

- **A JS runtime for custom widgets, with no build step.** A widget's `_esm`
  (inline string or file) can now `import { widget, extend, applyTheme,
  getWidget, mountChild } from "manywidgets";`. `BaseWidget` resolves the import
  when it loads `_esm`, including on hot reload. A widget that does not import
  `"manywidgets"` is passed to anywidget unchanged.
  - `widget(render)`: `model.set` saves, `model.on("value", fn)` is removed on
    cleanup, `model.widget("trait")` / `model.widgets("trait")` reach other
    widgets (`get`, `set`, `on`, `send`, `mount`), `ctx.theme` resolves theme
    tokens for canvas code, `theme=` / `style=` are applied automatically, and a
    JS error shows as a readable box in the cell.
  - `mount(el, { fill: true })` makes a mounted child (a map, a chart) fill its
    mount element; no height workarounds.
  - `extend(Base, { … })` with `import Base from "manywidgets:super"` extends
    the parent class's JS. Hooks the built-ins publish: `Stat.format(value)`,
    `Chart.configure(config)` (tick callbacks, plugins and other functions JSON
    options cannot hold), `Table.formatCell(value, column, row)` and
    `GeoMap.onMap(map)` (the MapLibre map, once loaded).
  - `widget({ initialize, render })`: `initialize` runs once per widget whether
    or not it is displayed, for widgets that connect other widgets.
  - lonboard helpers: `flyTo(map, { longitude, latitude, zoom, duration })`,
    `syncCameras(maps)` (returns a stop function with `.pause(ms)`),
    `lngLatAt(viewState, x, y, width, height)` and
    `pointAt(viewState, lng, lat, width, height)`.
  - `mw-*` classes (`mw-button`, `mw-card`, `mw-chip`, `mw-switch`, `mw-tile`,
    `mw-input`, `mw-label`, `mw-row`, `mw-stack`, `mw-muted`, `mw-status`) style custom
    widgets like the built-ins.
- **`mw.link((src, "field"), (dst, "field.or.path"), js=None, both=False)`**:
  browser-side links with a JavaScript transform or a nested target. Works for
  any ipywidgets/anywidget endpoints and does not need to be displayed.
- **`mw.dev()`**: turns on hot reload for file-based widgets from inside a
  notebook. New `watchfiles` dependency in the `dev` extra.
- **`mw.asset`** is public (`_esm = mw.asset(__file__, "gauge.js")`).
- **CLI**: `manywidgets new widget <name> [--dir DIR] [--bundled]` and
  `manywidgets doctor [path]` (checks the static-export plugin pinned in
  `myst.yml`).
- Kit: `mw-range` and `mw-tooltip` classes; tokens `--mw-toggle-thumb-color`,
  `--mw-chip-pressed-bg/-color/-border`, `--mw-label-color/-size/-weight/-transform/-spacing`,
  `--mw-tooltip-bg/-color`.
- `light_theme()`, `dark_theme()` and `radix_theme()` accept `Theme` fields as
  keywords (`dark_theme(accent="green", color_surface="#101211")`).
- `manywidgets doctor` says that `Fullscreen` does not open with a plugin older
  than v0.3.2.
- `show_status=False` on `FilterBinder`, `Binder` and the `Link` widget hides
  the status line.
- `--mw-widget-margin` token: the space around every built-in widget (default
  `10px 0`).
- Docs: a notebook-first [Create your own widget](docs/guides/create-your-own-widget.md)
  guide, a [Theming](docs/guides/theming.md) guide, and
  [Contributing a widget](docs/guides/contributing-a-widget.md). Every widget
  page lists the widget's CSS class names; the agent skill is rewritten around
  the same material and gains a theming reference.
- The runtime is also built as the npm package `manywidgets`
  (`packages/core`, ESM + type declarations). Not published yet.

### Fixed

- A token set in a custom widget's own `_css` lost to the built-in defaults
  when the widget was top-level; the defaults now have zero specificity.
- `ctx.theme.color(...)` returned nothing on the first draw in a live notebook
  (the view is not attached yet); `theme.on(fn)` now also fires once on attach.

- `Binder` did not work in a live kernel ("widget model not found"): the browser
  looked the widgets up by `widget_id`, which a live widget manager does not
  know. Links now reference widgets by model id.
- `Row`, `Column`, `Grid` and `GridItem` ignored `theme=` / `style=`. They now
  apply them, and the theme cascades to their children (live too: a child view
  is themed by its container even though it renders before it is attached).
- `grid_item/dist/widget.js` was missing from the wheel build's
  `ensured-targets`.
- Docs said space-separated event names fail and `save_changes()` must be
  wrapped in static export; both have worked since plugin v0.2.0.

### Changed

- **An explicit theme beats the page.** `light_theme()` / `dark_theme()` /
  `radix_theme()` no longer defer their colours to the page's `--myst-color-*`
  / `--jp-*` variables, so they have a visible effect on MyST sites and in
  JupyterLab. Widgets with no theme, or a partial `Theme(...)`, still follow
  the page. See UPGRADING.md.
- **`mount()` / `mountChild()` render the child into a wrapper element** inside
  the element you pass, so a child can no longer replace that element's classes
  or set theme variables on it.
- The `Toggle` / `LayerToggle` thumb is white (`--mw-toggle-thumb-color`)
  instead of the surface colour.
- **Every built-in widget is written with the runtime** (`widget()`): listeners,
  timers and observers are removed when a view closes, and the per-widget
  static-export workarounds are gone.
- **`LayerToggle`, `LayerFilter` and `FilterBinder` work without being
  displayed** (static export: plugin v0.4.0+). They do their work in
  `initialize`; their UI is optional.
- **No more polling.** `LayerToggle`, `LayerFilter`, `FilterBinder` and
  `MapCompare` re-applied their state every 50–100 ms; they now react to change
  events.
- **`MapCompare`** keeps its maps in step with `syncCameras` (zero-duration
  fly-to messages driven by `view_state` changes), sizes them with
  `mount(el, { fill: true })` instead of `!important` CSS, and writes `position`
  while the divider is dragged.
- `LayerToggle`, `LayerFilter` and `MapFlyer` are drawn with theme tokens and
  follow `theme=` / `style=`.
- `FilterBinder` and link status lines: new text (`filter: …`, `link: …`), the
  `mw-status` class, no inline styles. See UPGRADING.md for the before/after.
- `_myst_child_traits` is removed from the built-in containers.
- `theme.on(fn)` also calls `fn` once when the widget is first attached.
- Each built-in's bundled JS grew by about 14 kB (the runtime is inlined).

- The docs site pins `myst-anywidget-static-export` v0.3.2; the `Fullscreen`
  workaround for the plugin's registry key (fixed in v0.3.2) is removed.
  `Fullscreen` deep links (`?fullscreen=…`) need plugin v0.3.2 or later.
- A subclass that extends its parent's JS (`manywidgets:super`) has its `_css`
  appended to the parent's rather than replacing it.

### Deprecated

- `Binder`: use `mw.link`. It keeps working (as a thin wrapper over the same
  code) and emits a `DeprecationWarning`.
- JS helpers `safeSaveChanges`, `onChanges` and `resolveModel` remain as thin
  aliases and log one console warning per page when called. Use
  `model.save_changes()`, `model.on("a b", fn)` and `model.widget("trait")` /
  `getWidget(...)`.

### Removed

- `getStaticRegistry` and `findAllInRegistry` from `@manywidgets/core`
  (internal; the runtime now reaches a static page only through `host`).
