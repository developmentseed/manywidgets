"""Binder — deprecated; use :func:`manywidgets.link`.

``Binder`` was the first way to link widgets with a transform or a nested
target. :func:`manywidgets.link` replaces it::

    Binder(source=slider, target=chart, target_field="height",
           multiplier=100, offset=200)
    # becomes
    mw.link((slider, "value"), (chart, "height"), js="v * 100 + 200")

``Binder`` still works (it is a thin wrapper over the same browser code) and
emits a ``DeprecationWarning``. It will be removed two minor versions after the
release that introduced ``mw.link``.
"""

from __future__ import annotations

import warnings

import traitlets
from ipywidgets import Widget

from .._base import find_widget
from ..linker.widget import Link, _links


def _resolve(widget_or_id):
    """Return ``(widget | None, widget_id, ref)`` for a widget instance or an id string.

    The browser only knows widgets by their *model* id, so an id string is
    turned back into the widget whenever it can be found: by ``widget_id``, or
    as a model id. An unknown string is passed through for the browser to try
    (a static export can resolve a ``widget_id`` itself).
    """
    if widget_or_id is None:
        return None, "", ""
    if isinstance(widget_or_id, Widget):
        return widget_or_id, getattr(widget_or_id, "widget_id", "") or "", ""
    if isinstance(widget_or_id, str):
        found = find_widget(widget_or_id)
        if found is None:
            try:
                from ipywidgets.widgets.widget import _instances

                found = _instances.get(widget_or_id)
            except Exception:  # pragma: no cover - private ipywidgets API moved
                found = None
        if found is not None:
            return found, getattr(found, "widget_id", "") or widget_or_id, ""
        return None, widget_or_id, widget_or_id
    raise TypeError(
        f"{widget_or_id!r} is not a widget; pass a widget instance or an explicit id string."
    )


def _number(value: float) -> str:
    return repr(int(value)) if float(value).is_integer() else repr(float(value))


class Binder(Link):
    """Deprecated: use :func:`manywidgets.link`.

    Link a source widget's trait to a target widget's trait, in the browser,
    with an optional linear transform (``multiplier`` / ``offset``).
    """

    source_widget_id = traitlets.Unicode("", help="widget_id of the source widget.").tag(sync=True)
    target_widget_id = traitlets.Unicode("", help="widget_id of the target widget.").tag(sync=True)
    multiplier = traitlets.Float(1.0, help="Linear transform multiplier.").tag(sync=True)
    offset = traitlets.Float(0.0, help="Linear transform offset.").tag(sync=True)

    def __init__(
        self,
        source=None,
        target=None,
        *,
        source_field="value",
        target_field=None,
        multiplier=1.0,
        offset=0.0,
        **kwargs,
    ):
        warnings.warn(
            "manywidgets.Binder is deprecated; use manywidgets.link((source, 'field'), "
            "(target, 'field.or.path'), js='v * 2') instead (mw.link). "
            "Binder will be removed in a future release.",
            DeprecationWarning,
            stacklevel=2,
        )
        source = kwargs.pop("source_widget_id", source)
        target = kwargs.pop("target_widget_id", target)
        src, src_id, src_ref = _resolve(source)
        dst, dst_id, dst_ref = _resolve(target)

        if "js" not in kwargs and (multiplier != 1.0 or offset != 0.0):
            # The old behaviour: numbers are scaled, anything else passes through.
            kwargs["js"] = (
                f'typeof v === "number" ? v * {_number(multiplier)} + {_number(offset)} : v'
            )
        super().__init__(
            source=src,
            target=dst,
            source_ref=src_ref,
            target_ref=dst_ref,
            source_widget_id=src_id,
            target_widget_id=dst_id,
            source_field=source_field,
            target_field=target_field or "",
            multiplier=multiplier,
            offset=offset,
            **kwargs,
        )
        if not self.target_field:
            raise ValueError("Binder requires a 'target_field'.")
        _links.append(self)
