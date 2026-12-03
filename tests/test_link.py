"""mw.link, the Link widget, and the deprecated Binder wrapper."""

import warnings

import ipywidgets
import pytest
from ipywidgets import widget_serialization

import manywidgets as mw
from manywidgets.linker.widget import Link, _links


def test_plain_link_is_jsdlink():
    s, c = mw.Slider(), mw.Chart()
    made = mw.link((s, "value"), (c, "height"))
    assert isinstance(made, ipywidgets.widgets.widget_link.DirectionalLink)
    assert made.source == (s, "value") and made.target == (c, "height")
    assert made in _links  # kept alive


def test_plain_two_way_link_is_jslink():
    a, b = mw.Slider(), mw.Slider()
    made = mw.link((a, "value"), (b, "value"), both=True)
    assert type(made) is ipywidgets.widgets.widget_link.Link


def test_js_expression_creates_a_link_widget_holding_references():
    s, c = mw.Slider(), mw.Chart()
    made = mw.link((s, "value"), (c, "height"), js=" v * 1000 ")
    assert isinstance(made, Link)
    assert made.source is s and made.target is c
    assert (made.source_field, made.target_field, made.js, made.both) == (
        "value", "height", "v * 1000", False,
    )
    # The browser gets MODEL ids (what a live widget manager can resolve).
    state = made.get_state()
    assert state["source"] == f"IPY_MODEL_{s.model_id}"
    assert state["target"] == f"IPY_MODEL_{c.model_id}"
    assert made in _links


def test_dotted_target_path_creates_a_link_widget():
    s, c = mw.Slider(), mw.Chart()
    made = mw.link((s, "value"), (c, "chart_options.scales"), both=True)
    assert isinstance(made, Link) and made.both and made.js == ""


def test_works_for_any_ipywidgets_endpoint():
    a = ipywidgets.IntSlider()
    b = ipywidgets.IntText()
    made = mw.link((a, "value"), (b, "value"), js="v + 1")
    assert made.get_state()["target"] == f"IPY_MODEL_{b.model_id}"


def test_link_js_is_the_runtime_bundle_not_an_inline_import():
    assert 'from "manywidgets"' not in Link()._esm


@pytest.mark.parametrize(
    ("args", "kwargs", "error", "match"),
    [
        (lambda s, c: ((s, "valu"), (c, "height")), {}, ValueError, "no synced trait 'valu'"),
        (lambda s, c: ((s, "value"), (c, "nope.zoom")), {}, ValueError, "no synced trait 'nope'"),
        (lambda s, c: (s, (c, "height")), {}, TypeError, "pair"),
        (lambda s, c: (("slider_1", "value"), (c, "height")), {}, TypeError, "widget instance"),
        (lambda s, c: ((s, "value"), (c, "height")), {"js": "v", "both": True}, ValueError, "one-way"),
        (lambda s, c: ((s, "value"), (c, "height")), {"js": 3}, TypeError, "string"),
    ],
)
def test_link_validates_its_arguments(args, kwargs, error, match):
    s, c = mw.Slider(), mw.Chart()
    with pytest.raises(error, match=match):
        mw.link(*args(s, c), **kwargs)


# ── Binder ───────────────────────────────────────────────────────────────────


def test_binder_warns_and_names_the_replacement():
    with pytest.warns(DeprecationWarning, match=r"manywidgets\.link"):
        mw.Binder(source=mw.Slider(), target=mw.Chart(), target_field="height")


def test_binder_is_a_link_that_references_models_not_widget_ids():
    """The live-kernel bug: the browser can only look widgets up by model id."""
    s, c = mw.Slider(), mw.Chart()
    with pytest.warns(DeprecationWarning):
        b = mw.Binder(source=s, target=c, target_field="height", multiplier=100, offset=200)
    assert isinstance(b, Link)
    state = b.get_state()
    assert state["source"] == f"IPY_MODEL_{s.model_id}"
    assert state["target"] == f"IPY_MODEL_{c.model_id}"
    assert b.js == 'typeof v === "number" ? v * 100 + 200 : v'
    assert b._esm == Link()._esm  # same browser code as mw.link


def test_binder_resolves_explicit_id_strings_to_the_widgets():
    s, c = mw.Slider(), mw.Chart()
    with pytest.warns(DeprecationWarning):
        by_widget_id = mw.Binder(source=s.widget_id, target=c.widget_id, target_field="height")
        by_model_id = mw.Binder(source=s.model_id, target=c.model_id, target_field="height")
        by_kwarg = mw.Binder(
            source_widget_id=s.widget_id, target_widget_id=c.widget_id, target_field="height"
        )
    for b in (by_widget_id, by_model_id, by_kwarg):
        assert b.source is s and b.target is c
        assert b.source_widget_id == s.widget_id


def test_binder_passes_unknown_ids_through_for_the_browser():
    with pytest.warns(DeprecationWarning):
        b = mw.Binder(source="not_here_1", target="not_here_2", target_field="x")
    assert b.source is None and b.source_ref == "not_here_1" and b.target_ref == "not_here_2"


def test_binder_without_transform_has_no_js():
    with pytest.warns(DeprecationWarning):
        b = mw.Binder(source=mw.Slider(), target=mw.Chart(), target_field="view.zoom")
    assert b.js == ""


def test_link_does_not_warn():
    with warnings.catch_warnings():
        warnings.simplefilter("error")
        mw.link((mw.Slider(), "value"), (mw.Chart(), "height"), js="v")


def test_widget_reference_traits_use_widget_serialization():
    assert Link.source.metadata["to_json"] is widget_serialization["to_json"]
