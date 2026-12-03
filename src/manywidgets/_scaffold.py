"""Templates for ``manywidgets new widget``."""

from __future__ import annotations

import json
import keyword
import pathlib
import re

from ._version import __version__


def class_name(name: str) -> str:
    return "".join(part.capitalize() for part in name.split("_") if part)


def validate_name(name: str) -> str | None:
    """Return an error message if ``name`` is not a usable widget (module) name."""
    if not re.fullmatch(r"[a-z][a-z0-9_]*", name):
        return (
            f"{name!r} is not a valid widget name. Use lowercase letters, digits and "
            "underscores, starting with a letter (e.g. `gauge`, `fire_legend`)."
        )
    if keyword.iskeyword(name):
        return f"{name!r} is a Python keyword; pick another name."
    return None


_INIT = '''"""{cls} — a custom widget built on manywidgets.

    from {name} import {cls}
    {cls}(label="Speed", value=42)

Edit ``{js_path}`` and ``{name}.css`` next to this file. Call ``mw.dev()`` in a
notebook to see edits without re-running cells (hot reload).{bundled_note}
"""

import traitlets

import manywidgets as mw


class {cls}(mw.BaseWidget):
    _esm = mw.asset(__file__, {esm_parts})
    _css = mw.asset(__file__, "{name}.css")

    # Traits tagged sync=True are shared with the JavaScript side.
    label = traitlets.Unicode("{cls}").tag(sync=True)
    value = traitlets.Float(0.0).tag(sync=True)


__all__ = ["{cls}"]
'''

_JS = '''import {{ widget }} from "manywidgets";

// `widget()` gives you the anywidget `model` and `el`, plus:
//   - model.set(...) saves for you; model.on("value", fn) is cleaned up for you
//   - theme= / style= are applied, and the mw-* classes look like built-ins
//   - an error thrown here shows as a readable box in the cell
export default widget(({{ model, el }}) => {{
  const card = document.createElement("div");
  card.className = "mw-card {css}";

  const label = document.createElement("div");
  label.className = "mw-label";

  const value = document.createElement("div");
  value.className = "{css}__value";

  const button = document.createElement("button");
  button.className = "mw-button";
  button.textContent = "+1";
  button.onclick = () => model.set("value", model.get("value") + 1);

  const draw = () => {{
    label.textContent = model.get("label");
    value.textContent = String(model.get("value"));
  }};
  model.on("label value", draw);
  draw();

  card.append(label, value, button);
  el.append(card);
}});
'''

_CSS = '''/* Styles for {cls}. Use the --mw-* variables so theme= / style= and dark mode work. */
.{css} {{
  display: inline-flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}}

.{css}__value {{
  font-size: var(--mw-stat-value-size);
  font-weight: 700;
  color: var(--mw-color-text);
  font-variant-numeric: tabular-nums;
}}
'''


def files_for(name: str, bundled: bool) -> dict[str, str]:
    """Relative path -> contents for a new widget folder."""
    cls = class_name(name)
    css = name.replace("_", "-")
    ctx = {"name": name, "cls": cls, "css": css}
    if not bundled:
        return {
            "__init__.py": _INIT.format(
                **ctx, js_path=f"{name}.js", esm_parts=f'"{name}.js"', bundled_note=""
            ),
            f"{name}.js": _JS.format(**ctx),
            f"{name}.css": _CSS.format(**ctx),
        }

    package = {
        "name": name.replace("_", "-"),
        "private": True,
        "type": "module",
        "scripts": {
            "build": f"esbuild src/index.js --bundle --format=esm --target=es2020 --outfile=dist/{name}.js",
            "dev": f"esbuild src/index.js --bundle --format=esm --target=es2020 --outfile=dist/{name}.js --watch",
        },
        "dependencies": {"manywidgets": __version__},
        "devDependencies": {"esbuild": "^0.25.0"},
    }
    note = (
        "\n\nThis widget is bundled: run ``npm install`` once, then ``npm run build``\n"
        "(or ``npm run dev`` to rebuild on save) in this folder. The JS source is\n"
        f"``src/index.js``; the bundle ``dist/{name}.js`` is what the widget loads."
    )
    return {
        "__init__.py": _INIT.format(
            **ctx, js_path="src/index.js", esm_parts=f'"dist", "{name}.js"', bundled_note=note
        ),
        "src/index.js": _JS.format(**ctx),
        f"{name}.css": _CSS.format(**ctx),
        "package.json": json.dumps(package, indent=2) + "\n",
        ".gitignore": "node_modules/\ndist/\n",
    }


def write(target: pathlib.Path, files: dict[str, str]) -> list[pathlib.Path]:
    written = []
    for rel, text in files.items():
        path = target / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        written.append(path)
    return written
