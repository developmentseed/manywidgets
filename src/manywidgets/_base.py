"""Shared base class and small helpers for every manywidgets widget.

``BaseWidget`` is a thin ``anywidget.AnyWidget`` subclass; widgets remain plain
anywidgets. It adds three things:

* a stable, readable ``widget_id`` trait (``slider_1``, ``chart_2``, …);
* ``theme=`` / ``style=`` keyword arguments, synced as ``theme_vars``;
* resolution of ``import { … } from "manywidgets"`` (the JS runtime) and
  ``import Base from "manywidgets:super"`` (the parent class's JS) inside
  ``_esm``, with no build step. See :mod:`manywidgets._esm`.
"""

from __future__ import annotations

import pathlib
import threading
import weakref
from collections import defaultdict

import anywidget
import traitlets

from . import _esm
from .themes._theme import _normalize_vars

# Per-class monotonic counters so auto-generated ids are stable and readable
# (``chart_1``, ``chart_2``, ``slider_1``, …) within a kernel session.
_id_counters: dict[str, int] = defaultdict(int)
_id_lock = threading.Lock()


def _next_id(prefix: str) -> str:
    with _id_lock:
        _id_counters[prefix] += 1
        return f"{prefix}_{_id_counters[prefix]}"


# widget_id -> widget, so an explicit id string can be turned back into the
# widget (and from there into its model id, which is what the browser knows).
_widgets_by_id: "weakref.WeakValueDictionary[str, BaseWidget]" = weakref.WeakValueDictionary()


def find_widget(widget_id: str):
    """Return the live widget with this ``widget_id``, or ``None``."""
    return _widgets_by_id.get(widget_id)


def _flatten(children) -> list:
    """Flatten one level of list/tuple args into a flat list of children.

    Lets layout widgets accept a mix of widgets and lists of widgets, e.g.
    ``Column(slider, binders, m)`` where ``binders`` is itself a list.
    """
    flat: list = []
    for child in children:
        if isinstance(child, (list, tuple)):
            flat.extend(child)
        else:
            flat.append(child)
    return flat


def asset(module_file: str, *parts: str) -> pathlib.Path:
    """Resolve a path next to the Python file that defines a widget.

    Usage inside a widget module::

        import manywidgets as mw

        class Gauge(mw.BaseWidget):
            _esm = mw.asset(__file__, "gauge.js")
            _css = mw.asset(__file__, "gauge.css")
    """
    return pathlib.Path(module_file).parent.joinpath(*parts)


class BaseWidget(anywidget.AnyWidget):
    """Base class for all manywidgets widgets.

    Adds an auto-populated ``widget_id`` (``f"{classname_lower}_{n}"``) used for
    cross-widget linking. Subclasses set their own ``_esm`` / ``_css`` (relative
    to their own file, via :func:`asset`) exactly like the golden-example
    structure.

    Widgets also accept optional ``theme`` and ``style`` keyword arguments.
    Both resolve to a flat ``{"--mw-*": value}`` dict synced to the frontend as
    ``theme_vars``. Individual widgets opt into using those variables from their
    own render/CSS layer.

    ``_esm`` may import the JS runtime with no build step::

        _esm = '''
        import { widget } from "manywidgets";
        export default widget(({ model, el }) => { … });
        '''

    and a subclass may extend its parent's JS with
    ``import Base from "manywidgets:super"``. When it does, the subclass's
    ``_css`` is appended to the parent's instead of replacing it. A widget that
    imports neither is passed to anywidget unchanged.
    """

    def __init_subclass__(cls, **kwargs) -> None:
        super().__init_subclass__(**kwargs)  # anywidget: file paths -> FileContents
        _esm.install(cls)

    widget_id = traitlets.Unicode(
        help="Stable unique id used for cross-widget linking (auto-assigned)."
    ).tag(sync=True)

    theme_vars = traitlets.Dict(
        help="Resolved manywidgets CSS custom properties from theme/style kwargs."
    ).tag(sync=True)

    def __init__(self, **kwargs):
        theme = kwargs.pop("theme", None)
        style = kwargs.pop("style", None)
        super().__init__(**kwargs)
        if not self.widget_id:
            self.widget_id = _next_id(type(self).__name__.lower())
        _widgets_by_id[self.widget_id] = self

        resolved = dict(self.theme_vars)
        if theme is not None:
            if not hasattr(theme, "to_vars"):
                raise TypeError("theme must expose a to_vars() method")
            resolved.update(_normalize_vars(theme.to_vars()))
        if style:
            resolved.update(_normalize_vars(style))
        if resolved:
            self.theme_vars = resolved
