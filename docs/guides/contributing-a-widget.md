---
title: Contributing a widget
---

# Contributing a widget

This page is for adding a widget to the manywidgets package itself. To write a
widget for your own notebook or project, see
[Create your own widget](create-your-own-widget.md); everything there applies
here too. The differences: built-ins are TypeScript, bundled by esbuild, and
each one carries its own docs and tests.

## Layout

Copy an existing widget directory and rename it:

```bash
cp -r src/manywidgets/slider src/manywidgets/my_widget
```

```
src/manywidgets/my_widget/
├── __init__.py        # re-export the class
├── widget.py          # the BaseWidget subclass (traits + methods)
├── doc.md             # the widget's docs page
├── src/index.ts       # the widget's JS
├── style.css          # its styles (the _css trait)
├── dist/widget.js     # built by esbuild (gitignored)
└── tests/
    ├── test_my_widget.py    # pytest
    └── my_widget.test.ts    # vitest + jsdom
```

Then:

1. Rename the class in `widget.py` and `__init__.py`; export it from
   `src/manywidgets/__init__.py`.
2. Add `dist/widget.js` to the `ensured-targets` and `skip-if-exists` lists in
   `pyproject.toml`. (The build finds any widget directory with a
   `src/index.ts` by itself.)
3. Add the page to the toc in `docs/myst.yml` and the widget to the group lists
   in `scripts/build_skill_reference.py`.

## Python

```python
import traitlets

from .._base import BaseWidget, asset


class MyWidget(BaseWidget):
    """One-line summary (used in the generated reference)."""

    _esm = asset(__file__, "dist", "widget.js")
    _css = asset(__file__, "style.css")
    value = traitlets.Float(0.0, help="Current value.").tag(sync=True)
```

Give every synced trait a `help="…"`: the API tables are generated from it.

## JavaScript

```ts
import { widget } from "@manywidgets/core";

export default widget(({ model, el }) => {
  const root = document.createElement("div");
  root.className = "manywidgets-mywidget";
  // …
  el.append(root);
});
```

- Import the runtime as `@manywidgets/core` (an alias for `packages/core/src`,
  inlined into the bundle). It is the same API a notebook author imports from
  `"manywidgets"`.
- Use `model.on` / `handle.on` for every listener and `cleanup(...)` for timers
  and observers, so nothing outlives the view. No polling loops.
- A widget whose job is to connect other widgets does that work in
  `widget({ initialize, render })`'s `initialize`, so it works without being
  displayed; `render` only draws its optional UI.
- Class names are `manywidgets-<widget>` for the root and
  `manywidgets-<widget>__<part>` for its parts. They are public: the docs list
  them, and users target them from CSS. Do not rename them casually.
- Style with `--mw-*` tokens only (see [Theming](theming.md)); the outer margin
  is `margin: var(--mw-widget-margin, 10px 0)`.
- To let subclasses customise one piece of behaviour, read a hook:
  `const format = hook(ctx, "format") ?? defaultFormat`. Keep hooks few and
  document each in `doc.md`.
- Keep traits JSON-serialisable (no binary buffers) so the widget exports
  statically without extra steps.
- Do not touch the static host's internals. `model.widget()`, `mount()` and
  `send()` are the only cross-widget API; `packages/core/src/host.ts` is the
  single place that knows about old plugin versions.

## Docs (`doc.md`)

`npm run docs:gen` turns each `doc.md` into `docs/widgets/<name>.ipynb` (a
gitignored build artifact). In `doc.md`:

- Write prose as Markdown.
- A ` ```{code-cell} python ` fence becomes an executed cell, so a live widget
  renders on the page. Plain ` ```python ` fences stay illustrative.
- `{api-table}` is replaced by the trait table.
- A "Styling" section listing the widget's class names is appended
  automatically (collected from `src/*.ts` and `style.css`).

After changing traits, hooks or class names, also run `npm run skill:gen`; the
generated `src/manywidgets/skill/references/widgets-api.md` is committed and
checked in CI.

## Tests

- `tests/test_<name>.py`: traits, defaults, methods (pytest).
- `tests/<name>.test.ts`: the JS, with the helpers in `@manywidgets/test-utils`
  (`tests/js/index.ts`): `fakeModel` for a single widget; `liveWidget` /
  `staticWidget` + `protocolHost` for widgets that reach other widgets, so the
  same test runs against the live and the static lookup.

```bash
npm run build && npm run typecheck && npm test
pytest
```

Before a release, also check the widget in a browser both ways: in JupyterLab,
and in a static build of the docs site (`scripts/browser_check.py`).
