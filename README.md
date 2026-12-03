# manywidgets

A composable set of [anywidget](https://anywidget.dev)-based widgets for data
analysis and geospatial work in notebooks. They're self-contained, link and
compose, work well with [lonboard](https://developmentseed.org/lonboard/), and
render statically (no kernel) via the
[`myst-anywidget-static-export`](https://github.com/developmentseed/myst-anywidget-static-export)
MyST plugin.

> **Status:** early. Widgets: `Chart`, input controls (`Slider`, `RangeSlider`,
> `Dropdown`, `Toggle`, `Button`, `NumberInput`), value displays (`Stat`,
> `NumberDisplay`, `Text`, `Legend`), `Table`, `GeoMap` (a MapLibre map with
> GeoJSON, XYZ-tile and client-styled grid-raster layers), layout (`Row`,
> `Column`, `Grid`, `GridItem`, `Fullscreen`), linking (`mw.link`), optional
> lonboard interop (`LayerToggle`, `LayerFilter`, `FilterBinder`, `MapFlyer`,
> `MapCompare`), and a small JS runtime for writing your own widgets in a
> notebook with no build step.

## Install

```bash
pip install manywidgets
# optional lonboard interop widgets:
pip install "manywidgets[lonboard]"
```

## Quick start

```python
import numpy as np
from manywidgets import Chart

chart = Chart(title="Demo", x_label="x", y_label="y", height=320)
chart.add_series(x=np.linspace(0, 10, 100), y=np.sin(np.linspace(0, 10, 100)), name="sin")
chart
```

## Widgets

```python
from manywidgets import (
    Chart,                                   # Chart.js charts
    Slider, RangeSlider, Dropdown, Toggle, Button, NumberInput,  # input controls
    Stat, NumberDisplay, Text, Legend,       # value displays
    Table,                                   # sortable, selectable table of records
    GeoMap, GridLayer,                       # MapLibre map: GeoJSON, XYZ tiles, quantized grid rasters
    Row, Column, Grid, GridItem, Fullscreen, # layout (arrange + keep children linked)
    link,                                    # linking with transforms / nested paths
    BaseWidget, asset, dev,                  # for your own widgets
    themes,                                  # theme= values
)

# Optional lonboard interop (pip install "manywidgets[lonboard]")
from manywidgets.lonboard import LayerToggle, LayerFilter, FilterBinder, MapFlyer, MapCompare
```

## Linking widgets

Links run in the browser, so they work live and in a static export. See
[`docs/guides/linking.md`](docs/guides/linking.md).

```python
import manywidgets as mw
from ipywidgets import jsdlink

slider = mw.Slider(label="Height", min=2, max=6, value=3)

# same value: ipywidgets' jsdlink / jslink
jsdlink((slider, "value"), (mw.Stat(label="Height"), "value"))

# a computed value, or a nested target: mw.link (needs no display)
mw.link((slider, "value"), (chart, "height"), js="v * 100")
```

## Your own widgets

A widget of your own is a Python class and a few lines of JavaScript, written
in a notebook cell. No Node.js, no build step:

```python
import traitlets
import manywidgets as mw

class Counter(mw.BaseWidget):
    _esm = """
    import { widget } from "manywidgets";

    export default widget(({ model, el }) => {
      const button = document.createElement("button");
      button.className = "mw-button";
      button.onclick = () => model.set("value", model.get("value") + 1);
      const draw = () => { button.textContent = `count is ${model.get("value")}`; };
      model.on("value", draw);
      draw();
      el.append(button);
    });
    """
    value = traitlets.Int(0).tag(sync=True)

Counter()
```

It links, themes, nests in layouts and exports statically like a built-in.
[`docs/guides/create-your-own-widget.md`](docs/guides/create-your-own-widget.md)
goes from this to files, folders (`manywidgets new widget gauge`), reaching
other widgets from JS, and extending a built-in widget
(`Chart.configure`, `GeoMap.onMap`, `Table.formatCell`, `Stat.format`).
Theming is in [`docs/guides/theming.md`](docs/guides/theming.md).

## Agent skill

manywidgets ships an [agent skill](src/manywidgets/skill/SKILL.md) so coding
agents can help you build widgets and dashboards. Install it into a location your
agent discovers:

```bash
manywidgets install-skill            # ./.claude/skills/manywidgets/ (this project)
manywidgets install-skill --user     # ~/.claude/skills/manywidgets/ (all projects)
manywidgets install-skill --path DIR # anywhere else (other agents)
```

The skill (an entrypoint plus `references/` on widget API, usage, and authoring)
travels inside the wheel, so it always matches the installed version. The
per-widget API reference is generated from widget traits — never hand-edited.

## How it works / design

Every widget extends a thin `BaseWidget` (a stable `widget_id`, `theme=` /
`style=`, and the `"manywidgets"` JS import) and is a plain anywidget. The
built-ins are TypeScript (`src/index.ts`, bundled by esbuild into
`dist/widget.js`) and are written with the same small runtime
(`packages/core`: `widget()`, `extend()`, `model.widget()`, `mount()`, theming)
that custom widgets import.

The package has **no code dependency** on the static-export plugin. The runtime
talks to an exported page through the documented `host` object the plugin
passes to each widget (`host.protocol` 1, plugin v0.4.0 or later); a single
compatibility path covers older plugins. `manywidgets doctor` checks the plugin
pinned in a `myst.yml`.

## Upgrading

See [UPGRADING.md](UPGRADING.md) for what to change between versions (including the
manywidgets ↔ static-export plugin compatibility table) and [CHANGELOG.md](CHANGELOG.md).

## Development

```bash
npm install
npm run build          # esbuild every widget src/index.ts -> dist/widget.js
npm run typecheck      # tsc --noEmit
npm test               # vitest (JS unit tests)
pip install -e ".[dev]"
pytest
```

### Docs

Each widget owns its docs in `src/manywidgets/<name>/doc.md` (prose + a
`{code-cell}` example + an `{api-table}` placeholder). `npm run docs:gen` builds
`docs/widgets/<name>.ipynb` from those — auto-generating the API table from trait
introspection — so the per-widget pages are **generated build artifacts**
(gitignored), not hand-maintained. The agent skill's API reference is generated
the same way (`npm run skill:gen` → `src/manywidgets/skill/references/widgets-api.md`,
which **is** committed and CI-checked for drift) — regenerate it after changing
any widget's traits. Build and view:

```bash
# lonboard + geopandas + pyarrow are only needed for the lonboard interop example
pip install -e ".[numpy,lonboard]" ipykernel nbconvert nbformat geopandas pyarrow
python -m ipykernel install --user --name manywidgets-venv
npm run docs:gen       # generate docs/widgets/*.ipynb from each widget's doc.md
jupyter nbconvert --to notebook --execute --inplace docs/examples/*.ipynb docs/widgets/*.ipynb
cd docs && npx myst build --html && cd ..
npm run serve          # serve over HTTP at http://localhost:3030 (NOT file://)
```

> Serve the built site over HTTP — opening the HTML via `file://` breaks asset and
> widget loading (absolute paths + dynamic `import()`).

Releases are cut by publishing a GitHub Release (CI builds the wheel — with JS
compiled by the build hook — and publishes to PyPI). The JS bundles are
gitignored and rebuilt by the build; they ship inside the wheel.

## License

MIT — see [LICENSE](LICENSE).
