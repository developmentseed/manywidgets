"""`manywidgets new widget`, `manywidgets doctor`, and `mw.dev()`."""

import importlib
import json
import sys

import pytest

import manywidgets as mw
from manywidgets import _compat
from manywidgets.__main__ import find_plugin, main

URL = "https://github.com/developmentseed/myst-anywidget-static-export/releases/download/v{}/plugin.mjs"


def myst_yml(tmp_path, plugins: str):
    path = tmp_path / "myst.yml"
    path.write_text(f"version: 1\nproject:\n  title: t\n{plugins}site:\n  template: book-theme\n")
    return path


# ── new widget ───────────────────────────────────────────────────────────────


def test_new_widget_scaffolds_a_working_no_build_widget(tmp_path, capsys, monkeypatch):
    assert main(["new", "widget", "speed_gauge", "--dir", str(tmp_path)]) == 0
    folder = tmp_path / "speed_gauge"
    assert sorted(p.name for p in folder.iterdir()) == [
        "__init__.py", "speed_gauge.css", "speed_gauge.js",
    ]
    assert 'import { widget } from "manywidgets";' in (folder / "speed_gauge.js").read_text()
    assert "Created widget SpeedGauge" in capsys.readouterr().out

    monkeypatch.syspath_prepend(str(tmp_path))
    module = importlib.import_module("speed_gauge")
    try:
        w = module.SpeedGauge(value=3)
        assert isinstance(w, mw.BaseWidget)
        assert "__manywidgets_runtime__()" in w._esm  # the import was resolved
        assert "--mw-" in w._css
    finally:
        sys.modules.pop("speed_gauge", None)


def test_new_widget_bundled_adds_a_build(tmp_path):
    assert main(["new", "widget", "gauge", "--dir", str(tmp_path), "--bundled"]) == 0
    folder = tmp_path / "gauge"
    pkg = json.loads((folder / "package.json").read_text())
    assert pkg["dependencies"] == {"manywidgets": mw.__version__}
    assert "esbuild" in pkg["devDependencies"]
    assert "--outfile=dist/gauge.js" in pkg["scripts"]["build"]
    assert (folder / "src" / "index.js").is_file()
    assert 'mw.asset(__file__, "dist", "gauge.js")' in (folder / "__init__.py").read_text()


def test_new_widget_accepts_dashes_and_rejects_bad_names(tmp_path, capsys):
    assert main(["new", "widget", "fire-legend", "--dir", str(tmp_path)]) == 0
    assert (tmp_path / "fire_legend" / "fire_legend.js").is_file()
    for bad in ("Gauge", "1gauge", "class", "my gauge"):
        assert main(["new", "widget", bad, "--dir", str(tmp_path)]) == 1
    assert "not a valid widget name" in capsys.readouterr().err


def test_new_widget_refuses_to_overwrite(tmp_path, capsys):
    assert main(["new", "widget", "gauge", "--dir", str(tmp_path)]) == 0
    assert main(["new", "widget", "gauge", "--dir", str(tmp_path)]) == 1
    assert "already exists" in capsys.readouterr().err


# ── doctor ───────────────────────────────────────────────────────────────────


def test_doctor_ok_at_the_minimum_version(tmp_path, capsys):
    myst_yml(tmp_path, f"  plugins:\n    - {URL.format(_compat.MIN_PLUGIN_VERSION)}\n")
    assert main(["doctor", str(tmp_path)]) == 0
    assert f"OK: plugin v{_compat.MIN_PLUGIN_VERSION}" in capsys.readouterr().out


def test_doctor_flags_an_old_plugin_and_prints_the_fix(tmp_path, capsys):
    path = myst_yml(tmp_path, f"  plugins:\n    - {URL.format('0.3.2')}\n")
    assert main(["doctor", str(path)]) == 1
    out = capsys.readouterr().out
    assert "plugin v0.3.2 is older than" in out
    assert URL.format(_compat.MIN_PLUGIN_VERSION) in out


def test_doctor_names_the_fullscreen_floor_below_0_3_2(tmp_path, capsys):
    path = myst_yml(tmp_path, f"  plugins:\n    - {URL.format('0.3.1')}\n")
    assert main(["doctor", str(path)]) == 1
    assert "Fullscreen" in capsys.readouterr().out
    path = myst_yml(tmp_path, f"  plugins:\n    - {URL.format('0.3.2')}\n")
    assert main(["doctor", str(path)]) == 1
    assert "Fullscreen" not in capsys.readouterr().out


def test_doctor_compares_versions_numerically(tmp_path):
    myst_yml(tmp_path, f"  plugins:\n    - {URL.format('0.10.0')}\n")
    assert main(["doctor", str(tmp_path)]) == 0


def test_doctor_reports_a_missing_plugin_and_a_missing_file(tmp_path, capsys):
    myst_yml(tmp_path, "")
    assert main(["doctor", str(tmp_path)]) == 1
    assert "not listed" in capsys.readouterr().out
    assert main(["doctor", str(tmp_path / "nowhere")]) == 2
    assert "no myst.yml" in capsys.readouterr().err


def test_find_plugin_ignores_comments_and_prose_and_handles_local_builds():
    text = (
        "project:\n"
        "  description: renders via the myst-anywidget-static-export plugin\n"
        f"  # - {URL.format('0.1.0')}\n"
        "  plugins:\n"
        f"    - '{URL.format('0.4.1')}'\n"
    )
    assert find_plugin(text) == (URL.format("0.4.1"), "0.4.1")
    assert find_plugin("plugins:\n  - ../myst-anywidget-static-export/dist/plugin.mjs\n") == (
        "../myst-anywidget-static-export/dist/plugin.mjs", None,
    )
    assert find_plugin("plugins:\n  - other.mjs\n") == (None, None)


def test_minimum_plugin_version_is_defined_once():
    assert _compat.MIN_PLUGIN_VERSION.count(".") == 2
    assert isinstance(_compat.HOST_PROTOCOL, int)


# ── dev ──────────────────────────────────────────────────────────────────────


def test_dev_without_watchfiles_explains_how_to_get_it(monkeypatch, capsys):
    monkeypatch.setitem(sys.modules, "watchfiles", None)  # makes `import watchfiles` fail
    # setenv first: delenv(raising=False) records nothing when the variable is
    # absent, so mw.dev()'s ANYWIDGET_HMR=1 would outlive the test, and every
    # widget class defined later in the session would start a watcher thread.
    monkeypatch.setenv("ANYWIDGET_HMR", "")
    monkeypatch.delenv("ANYWIDGET_HMR")
    assert mw.dev() is False
    out = capsys.readouterr().out
    assert "watchfiles" in out and 'pip install "manywidgets[dev]"' in out
    import os

    assert "ANYWIDGET_HMR" not in os.environ


def test_dev_starts_watching_existing_file_widgets(tmp_path, monkeypatch, capsys):
    pytest.importorskip("watchfiles")
    # setenv first: delenv(raising=False) records nothing when the variable is
    # absent, so mw.dev()'s ANYWIDGET_HMR=1 would outlive the test, and every
    # widget class defined later in the session would start a watcher thread.
    monkeypatch.setenv("ANYWIDGET_HMR", "")
    monkeypatch.delenv("ANYWIDGET_HMR")
    js = tmp_path / "late.js"
    js.write_text("export default { render() {} };\n")

    class Late(mw.BaseWidget):  # defined BEFORE dev(): no watcher yet
        _esm = js

    inner = Late.__dict__["_esm"]._own
    assert inner._background_thread is None
    try:
        assert mw.dev() is True
        import os

        assert os.environ["ANYWIDGET_HMR"] == "1"
        assert inner._background_thread is not None
        assert "hot reload is ON" in capsys.readouterr().out
    finally:
        import anywidget
        from manywidgets._dev import _subclasses, _watchable_files

        for cls in _subclasses(anywidget.AnyWidget):
            for key in ("_esm", "_css"):
                for contents in _watchable_files(cls.__dict__.get(key)):
                    contents.stop_thread()
