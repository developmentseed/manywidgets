"""`import … from "manywidgets"` / `"manywidgets:super"` resolution in `_esm`."""

import pathlib
import re

import anywidget
import pytest
import traitlets

import manywidgets as mw
from manywidgets import _compat, _esm
from manywidgets._esm import EsmImportError, resolve_esm

RUNTIME_CALL = "__manywidgets_runtime__()"
ROOT = pathlib.Path(__file__).resolve().parent.parent


def body(resolved: str) -> str:
    """The author's part of a resolved module (without the appended runtime)."""
    return resolved.split("function __manywidgets_runtime__()", 1)[0]


# ── the text transformation ──────────────────────────────────────────────────


def test_module_without_the_import_is_returned_unchanged():
    src = 'import * as d3 from "https://esm.sh/d3@7";\nexport default { render() {} };\n'
    assert resolve_esm(src) is src


@pytest.mark.parametrize(
    "src",
    [
        # mentions the word, but is not an import of it
        'const cls = "manywidgets-stat"; export default {};',
        '// import { widget } from "manywidgets";\nexport default {};\n',
        'import x from "https://esm.sh/manywidgets-extras";\nexport default {};\n',
        'import { a } from "@manywidgets/core";\n',
    ],
)
def test_lookalikes_are_untouched(src):
    assert resolve_esm(src) == src


@pytest.mark.parametrize(
    ("statement", "expected"),
    [
        ('import { widget } from "manywidgets";', f"const {{ widget }} = {RUNTIME_CALL};"),
        ("import { widget } from 'manywidgets';", f"const {{ widget }} = {RUNTIME_CALL};"),
        ('import { widget } from "manywidgets"', f"const {{ widget }} = {RUNTIME_CALL};"),
        ('import {widget,extend} from "manywidgets";', f"const {{ widget, extend }} = {RUNTIME_CALL};"),
        (
            'import { widget as w, extend } from "manywidgets";',
            f"const {{ widget: w, extend }} = {RUNTIME_CALL};",
        ),
        ('import{widget}from"manywidgets";', f"const {{ widget }} = {RUNTIME_CALL};"),
        ('import * as mw from "manywidgets";', f"const mw = {RUNTIME_CALL};"),
        ('import { widget, } from "manywidgets";', f"const {{ widget }} = {RUNTIME_CALL};"),
    ],
)
def test_named_and_namespace_imports(statement, expected):
    out = resolve_esm(statement + "\nexport default widget(() => {});\n")
    assert body(out).splitlines()[0] == expected
    assert out.endswith(_esm.runtime_source())


def test_multiline_import_keeps_line_numbers():
    src = (
        "// my widget\n"
        "import {\n"
        "  widget as w,\n"
        "  extend,\n"
        '} from "manywidgets";\n'
        'import confetti from "https://esm.sh/canvas-confetti@1";\n'
        "export default w(() => {});\n"
    )
    out = body(resolve_esm(src))
    lines = out.split("\n")
    assert lines[1] == f"const {{ widget: w, extend }} = {RUNTIME_CALL};"
    assert lines[2:5] == ["", "", ""]
    # everything else is where it was, byte for byte
    assert lines[5] == 'import confetti from "https://esm.sh/canvas-confetti@1";'
    assert lines[6] == "export default w(() => {});"
    assert lines[0] == "// my widget"


def test_indented_import_inside_a_python_string():
    src = '\n    import { widget } from "manywidgets";\n    export default widget(() => {});\n    '
    out = body(resolve_esm(src))
    assert out.split("\n")[1] == f"    const {{ widget }} = {RUNTIME_CALL};"


def test_runtime_is_appended_once_and_installs_on_a_versioned_global():
    src = 'import { widget } from "manywidgets";\nimport { extend } from "manywidgets";\n'
    out = resolve_esm(src)
    assert out.count("function __manywidgets_runtime__()") == 1
    runtime = _esm.runtime_source()
    assert "__manywidgets_runtimes__" in runtime
    assert re.search(rf'k="{re.escape(mw.__version__)}\+[0-9a-f]{{8}}"', runtime)
    # resolving again changes nothing (no import statements are left)
    assert resolve_esm(out) == out


def test_runtime_embeds_the_minimum_plugin_version():
    runtime = _esm.runtime_source()
    assert f'"{_compat.MIN_PLUGIN_VERSION}"' in runtime
    assert "Update the plugin in myst.yml to v" in runtime


@pytest.mark.parametrize(
    ("src", "hint"),
    [
        ('import mw from "manywidgets";', "no default export"),
        ('import mw, { widget } from "manywidgets";', "no default export"),
        ('import "manywidgets";', "imports nothing"),
        ('export { widget } from "manywidgets";', "not supported"),
        ('const m = await import("manywidgets");', "dynamic"),
        ('import { widget } from "manywidgets:nope";', "unknown module"),
        ('import { 1bad } from "manywidgets";', "did not understand"),
    ],
)
def test_unsupported_forms_raise_a_helpful_error(src, hint):
    with pytest.raises(EsmImportError, match=hint) as info:
        resolve_esm(src + "\n", owner="Gauge")
    assert isinstance(info.value, ValueError)
    assert "manywidgets" in str(info.value)


def test_super_needs_a_parent():
    with pytest.raises(EsmImportError, match="parent widget"):
        resolve_esm('import Base from "manywidgets:super";\n')


def test_super_embeds_the_parent_module_and_binds_the_default_export():
    parent = 'export default { render({ el }) { el.textContent = "</script> \\"hi\\""; } };\n'
    out = resolve_esm(
        'import Base, { helper as h } from "manywidgets:super";\nexport default Base;\n',
        parent_esm=parent,
    )
    first = out.split("\n")[0]
    assert first.startswith("const __manywidgets_super__ = await (function(s){")
    assert "const Base = __manywidgets_super__.default;" in first
    assert "const { helper: h } = __manywidgets_super__;" in first
    # the parent source is embedded as a JSON string literal
    import json

    assert json.dumps(parent) in first
    # no runtime needed when "manywidgets" itself is not imported
    assert "__manywidgets_runtime__" not in out


# ── on widget classes ────────────────────────────────────────────────────────


def test_inline_string_esm_is_resolved_on_the_class_and_synced():
    class Counter(mw.BaseWidget):
        _esm = """
        import { widget } from "manywidgets";
        export default widget(({ model, el }) => {});
        """
        value = traitlets.Int(0).tag(sync=True)

    assert isinstance(Counter._esm, str)
    synced = Counter()._esm
    assert f"const {{ widget }} = {RUNTIME_CALL};" in synced
    assert 'from "manywidgets"' not in body(synced)
    assert synced.endswith(_esm.runtime_source())


def test_plain_widget_is_byte_for_byte_unchanged():
    src = "export default { render({ model, el }) { el.textContent = 'hi'; } };\n"

    class Plain(mw.BaseWidget):
        _esm = src

    class Reference(anywidget.AnyWidget):
        _esm = src

    assert Plain._esm is src
    assert Plain()._esm == Reference()._esm == src


def test_unsupported_import_fails_at_class_definition():
    with pytest.raises(ValueError, match="no default export"):

        class Bad(mw.BaseWidget):
            _esm = 'import mw from "manywidgets";\nexport default {};\n'


def test_file_based_esm_is_resolved_and_plain_files_are_untouched(tmp_path):
    using = tmp_path / "using.js"
    using.write_text('import { widget } from "manywidgets";\nexport default widget(() => {});\n')
    plain = tmp_path / "plain.js"
    plain.write_text("export default { render() {} };\n")

    class Using(mw.BaseWidget):
        _esm = using

    class Plain(mw.BaseWidget):
        _esm = mw.asset(str(plain), "plain.js")

    assert Using()._esm.startswith(f"const {{ widget }} = {RUNTIME_CALL};")
    assert Plain()._esm == plain.read_text()


def test_builtin_widgets_ship_their_bundle_unchanged():
    dist = ROOT / "src" / "manywidgets" / "slider" / "dist" / "widget.js"
    assert mw.Slider()._esm == dist.read_text(encoding="utf-8")


def test_hot_reload_reresolves_a_changed_file(tmp_path):
    js = tmp_path / "gauge.js"
    js.write_text("export default { render() {} };\n")

    class Gauge(mw.BaseWidget):
        _esm = js

    g = Gauge()
    assert g._esm == "export default { render() {} };\n"

    # What anywidget's file watcher does when the file changes on disk.
    wrapper = Gauge.__dict__["_esm"]
    inner = wrapper._own
    js.write_text('import { widget } from "manywidgets";\nexport default widget(() => {});\n')
    inner._contents = None
    inner.changed.emit(str(inner))
    assert g._esm.startswith(f"const {{ widget }} = {RUNTIME_CALL};")

    # An unsupported import written during a reload is shown in the browser,
    # not raised in the watcher thread.
    js.write_text('import mw from "manywidgets";\n')
    inner._contents = None
    inner.changed.emit(str(inner))
    assert g._esm.startswith("throw new Error(")
    assert "no default export" in g._esm


def test_super_resolves_to_the_nearest_ancestor_with_esm_and_appends_css():
    class KmStat(mw.Stat):
        _esm = """
        import { extend } from "manywidgets";
        import Stat from "manywidgets:super";
        export default extend(Stat, { format(v) { return v + " km"; } });
        """
        _css = ".km { color: red; }"

    class Mid(KmStat):  # no _esm of its own: inherits KmStat's
        pass

    class Deeper(Mid):
        _esm = """
        import Km from "manywidgets:super";
        export default Km;
        """

    import json

    stat_js = str(mw.Stat._esm)
    km = KmStat()
    assert json.dumps(stat_js) in km._esm
    # CSS rule: extending the parent's JS appends to the parent's CSS
    stat_css = str(mw.Stat._css)
    assert km._css.startswith(stat_css.rstrip())
    assert km._css.endswith(".km { color: red; }")

    assert Mid()._esm == km._esm
    assert Mid()._css == km._css
    assert json.dumps(km._esm) in Deeper()._esm
    assert Deeper()._css == km._css  # inherited, nothing of its own to append


def test_css_is_replaced_as_in_anywidget_when_not_extending_the_parent_js():
    class Restyled(mw.Stat):  # inherits JS, replaces CSS (unchanged behaviour)
        _css = ".only { color: blue; }"

    class Rewritten(mw.Stat):  # own JS without manywidgets:super
        _esm = "export default { render() {} };\n"
        _css = ".mine { color: green; }"

    assert Restyled()._css == ".only { color: blue; }"
    assert Rewritten()._css == ".mine { color: green; }"


def test_string_parent_and_string_child_css_are_joined_statically():
    class Base(mw.BaseWidget):
        _esm = "export default { render() {} };\n"
        _css = ".base {}"

    class Child(Base):
        _esm = 'import B from "manywidgets:super";\nexport default B;\n'
        _css = ".child {}"

    assert Child._css == ".base {}\n\n.child {}"
    assert isinstance(Child._esm, str)


def test_asset_is_public():
    assert mw.asset(__file__, "x.js") == pathlib.Path(__file__).parent / "x.js"
    assert "asset" in mw.__all__


def test_npm_package_version_matches_python():
    import json

    pkg = json.loads((ROOT / "packages" / "core" / "package.json").read_text())
    assert pkg["name"] == "manywidgets"
    assert pkg["version"] == mw.__version__
