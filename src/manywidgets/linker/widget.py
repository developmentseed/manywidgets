"""``mw.link`` — link one widget's trait to another's, in the browser.

``ipywidgets.jsdlink`` / ``jslink`` remain the canonical way to make two traits
hold the same value. :func:`link` covers what they cannot express:

* a **transform**, written as a JavaScript expression in ``v`` (the source value)::

      mw.link((slider, "value"), (chart, "x_max"), js="v * 1000")

* a **nested target** (or source), written as a dotted path::

      mw.link((slider, "value"), (map, "view_state.zoom"))

Links run in the browser, so they work in a live kernel and in a static export,
and they do not need to be displayed.
"""

from __future__ import annotations

import traitlets
from ipywidgets import Widget, jsdlink, jslink, widget_serialization

from .._base import BaseWidget, asset

# Links are not displayed, so nothing else holds on to them.
_links: list = []


class Link(BaseWidget):
    """The widget behind :func:`link`. Create it with ``mw.link(...)``.

    It has no visible output of its own (displaying it shows a one-line status).
    Its JavaScript does the linking when the model is created in the browser.
    """

    _esm = asset(__file__, "dist", "widget.js")

    source = traitlets.Instance(Widget, allow_none=True, help="Source widget.").tag(
        sync=True, **widget_serialization
    )
    target = traitlets.Instance(Widget, allow_none=True, help="Target widget.").tag(
        sync=True, **widget_serialization
    )
    source_ref = traitlets.Unicode(
        "", help="Explicit source id (widget_id or model id), used when `source` is unset."
    ).tag(sync=True)
    target_ref = traitlets.Unicode(
        "", help="Explicit target id (widget_id or model id), used when `target` is unset."
    ).tag(sync=True)
    source_field = traitlets.Unicode("value", help="Source trait, or dotted path.").tag(sync=True)
    target_field = traitlets.Unicode("", help="Target trait, or dotted path.").tag(sync=True)
    js = traitlets.Unicode(
        "", help="JavaScript expression in `v` (the source value) giving the target value."
    ).tag(sync=True)
    both = traitlets.Bool(False, help="Also copy target changes back to the source.").tag(sync=True)
    label = traitlets.Unicode("", help="Optional text for the status line.").tag(sync=True)
    show_status = traitlets.Bool(
        True, help="Show the one-line status when the link is displayed."
    ).tag(sync=True)


def _endpoint(pair, role: str):
    try:
        widget, field = pair
    except (TypeError, ValueError):
        raise TypeError(
            f"link() {role} must be a (widget, 'field') pair, got {pair!r}"
        ) from None
    if not isinstance(widget, Widget):
        raise TypeError(f"link() {role} widget must be a widget instance, got {widget!r}")
    if not isinstance(field, str) or not field:
        raise TypeError(f"link() {role} field must be a non-empty string, got {field!r}")
    name = field.split(".", 1)[0]
    if not widget.has_trait(name) or not widget.trait_metadata(name, "sync"):
        synced = sorted(
            n for n in widget.traits(sync=True) if not n.startswith("_") and n != "layout"
        )
        raise ValueError(
            f"link() {role}: {type(widget).__name__} has no synced trait {name!r}. "
            f"Synced traits: {', '.join(synced) or '(none)'}"
        )
    return widget, field


def link(source, target, js: str | None = None, both: bool = False):
    """Link ``source`` to ``target`` in the browser.

    Parameters
    ----------
    source, target
        ``(widget, "field")`` pairs. Any ipywidgets or anywidget widget works.
        ``field`` is a synced trait name, or a dotted path into a dict-valued
        trait (``"view_state.zoom"``): the nested key is read or merged in and
        the whole trait is written back.
    js
        Optional JavaScript expression that computes the target value from
        ``v``, the source value: ``js="v * 1000"``, ``js="v ? 'on' : 'off'"``.
        It runs in the browser.
    both
        Also copy target changes back to the source (not allowed with ``js``,
        because a transform cannot be undone).

    Returns
    -------
    With no ``js`` and plain field names this is exactly ``ipywidgets.jsdlink``
    (or ``jslink`` with ``both=True``) and returns its link object. Otherwise it
    returns a :class:`Link` widget. Either way the link is kept alive for you and
    does not need to be displayed; call ``.close()`` (or ``.unlink()`` on a plain
    link) to remove it.
    """
    src, source_field = _endpoint(source, "source")
    dst, target_field = _endpoint(target, "target")
    if js is not None and not isinstance(js, str):
        raise TypeError("link() js must be a string holding a JavaScript expression in `v`")
    js = (js or "").strip()

    if not js and "." not in source_field and "." not in target_field:
        made = (jslink if both else jsdlink)((src, source_field), (dst, target_field))
    else:
        if js and both:
            raise ValueError(
                "link(): both=True cannot be combined with js=... (a transform is one-way). "
                "Create a second link for the other direction."
            )
        made = Link(
            source=src,
            target=dst,
            source_field=source_field,
            target_field=target_field,
            js=js,
            both=both,
        )
    _links.append(made)
    return made
