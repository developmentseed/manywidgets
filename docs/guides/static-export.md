---
title: Static export (no kernel)
---

# Static export (no kernel)

manywidgets widgets are ordinary anywidgets in a live Jupyter kernel, but they
are authored so they also render in a **static MyST site with no kernel** —
using the [`myst-anywidget-static-export`](https://github.com/developmentseed/myst-anywidget-static-export)
plugin. manywidgets has **no code dependency** on the plugin; it just follows the
rules the plugin needs.

## How it works

1. Execute your notebook (live kernel) so widget state — including each widget's
   `_esm` JS — is captured into the notebook's `metadata.widgets`:

   ```bash
   jupyter nbconvert --to notebook --execute --inplace your_notebook.ipynb
   ```

2. Reference the plugin by release URL in `myst.yml`:

   ```yaml
   project:
     plugins:
       - https://github.com/developmentseed/myst-anywidget-static-export/releases/download/v0.4.0/plugin.mjs
   ```

   Use v0.4.0 or later with this version of manywidgets. `manywidgets doctor`,
   run in the folder that holds `myst.yml`, checks the pin for you.

3. Build the site: `myst build --html`. The plugin rewrites each widget output
   into a self-contained anywidget that hydrates in the browser, and lifts
   `jslink`/`jsdlink` links into a page-level registry so links work with no
   kernel.

The [demo notebook](../examples/demo.ipynb) and every page under **Widgets** are
built exactly this way — each widget page is a pre-executed notebook, so its
example renders a real widget with no kernel.

```{important}
**Serve the built site over HTTP — don't open it via `file://`.** The site's asset
URLs are absolute (`/build/...`), and widgets load their JS via dynamic `import()`,
which browsers block on `file://` origins. After `myst build --html`, serve it:

​    npm run serve        # python -m http.server -d docs/_build/html 3030

then open `http://localhost:3030`. If you deploy under a sub-path (e.g. GitHub
Pages project sites), build with a matching `BASE_URL` (see `deploy.yml`).
```

### Making a page render widgets

A page only shows live widgets if it is a **pre-executed notebook**. A plain
Markdown page with a ```python fence shows the code but renders no widget — MyST
does not execute Markdown code into widget outputs. So put runnable examples in
`.ipynb` pages (the Widgets pages do this) and pre-execute them before building.

## What works statically

- Widgets render and are interactive (sliders drag, dropdowns select, charts
  draw, maps pan).
- `jslink` / `jsdlink` and `mw.link` (transforms and nested-path targets),
  between any widgets. See [Linking widgets](linking.md).
- Widgets that reach other widgets from JS: containers (`Row`, `Column`,
  `Grid`, `Fullscreen`, `MapCompare`), the lonboard controls, and your own
  widgets written with [`widget()`](create-your-own-widget.md).
- Links and controller widgets that are **not displayed** (`mw.link(...)`,
  `FilterBinder(slider, layer)`): they run as soon as the page loads.
- `theme=` / `style=` and light/dark mode. See [Theming](theming.md).

## What needs a live kernel

- Python-side callbacks (`Button.on_click`, `observe`, `@validate`) and
  messages to Python: there is no kernel to run them. Browser-side state still
  updates, so links keep working; only the Python callbacks are inert.
- Anything that computes new data in Python. Precompute it, or move the
  computation into a `mw.link(js=…)` expression or a widget's JS.

## Binary data

Widgets with binary traits (lonboard layers carry Arrow buffers) export fine
when the notebook is executed with `jupyter nbconvert --execute` as above, which
stores the buffers in the notebook. mystmd's own executor drops them. The
built-in manywidgets widgets use JSON traits only.

## Older plugin versions

manywidgets needs `myst-anywidget-static-export` **v0.4.0** or later. A page
built with an older plugin still renders, in a reduced mode, and the browser
console says so ("Update the plugin in myst.yml to v0.4.0 or later"). In that
mode:

- a link made with `mw.link(js=…)` or a dotted path, and a controller widget
  (`LayerToggle`, `LayerFilter`, `FilterBinder`, your own
  `widget({ initialize })`), works only if it is displayed on the page;
- everything displayed works as before.

See [UPGRADING.md](https://github.com/developmentseed/manywidgets/blob/main/UPGRADING.md)
for the compatibility table.
