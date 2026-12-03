"""FilterBinder — drive a lonboard layer's ``filter_range`` from a slider.

Reads ``[low, high]`` from a source widget (a :class:`~manywidgets.RangeSlider`, or
a :class:`~manywidgets.Slider` with ``low_field == high_field == "value"``) and
writes it to a layer's ``filter_range`` (from ``DataFilterExtension``). Works live
and in static export.

The binding runs in the browser when the widget's model is created, so the
binder does not need to be displayed (static export: plugin v0.4.0 or later;
with an older plugin it must be rendered, e.g. inside a ``Column``). Displaying
it shows a one-line status; ``show_status=False`` hides that. In a live kernel
a Python observer also keeps the layer's trait in sync on the Python side.
"""

from __future__ import annotations

import traitlets
from ipywidgets import Widget, widget_serialization

from ..._base import BaseWidget, asset


class FilterBinder(BaseWidget):
    """Bind a (Range)Slider to one or more lonboard layers' ``filter_range``.

    ``layer`` may be a single layer or a list of layers; one slider then drives
    them all.
    """

    _esm = asset(__file__, "dist", "widget.js")

    source = traitlets.Instance(
        Widget, allow_none=True, help="The slider providing low/high values."
    ).tag(sync=True, **widget_serialization)
    layer = traitlets.Union(
        [
            traitlets.Instance(Widget),
            traitlets.List(traitlets.Instance(Widget)),
        ],
        allow_none=True,
        help="A single lonboard layer, or a list of layers, to filter.",
    ).tag(sync=True, **widget_serialization)
    low_field = traitlets.Unicode("low", help="Source trait for the low bound.").tag(sync=True)
    high_field = traitlets.Unicode("high", help="Source trait for the high bound.").tag(sync=True)
    filter_field = traitlets.Unicode(
        "filter_range", help="Layer trait to write [low, high] to."
    ).tag(sync=True)
    label = traitlets.Unicode("", help="Optional status label.").tag(sync=True)
    show_status = traitlets.Bool(
        True, help="Show the one-line status when the binder is displayed."
    ).tag(sync=True)

    def __init__(self, source=None, layer=None, **kwargs):
        if source is not None:
            kwargs.setdefault("source", source)
        if layer is not None:
            kwargs.setdefault("layer", layer)
        super().__init__(**kwargs)
        # Keep ``filter_range`` right on the Python side too (so an executed
        # notebook stores the filtered state). The browser does the same in JS,
        # which is what a static export relies on. (The observer attaches only
        # if ``source`` is set here.)
        if self.source is not None:
            names = list(dict.fromkeys([self.low_field, self.high_field]))
            self.source.observe(self._sync_filter, names=names)
            self._sync_filter()

    def _sync_filter(self, change=None):
        """Mirror the source's ``[low, high]`` onto each layer's ``filter_range``."""
        if self.source is None:
            return
        low = getattr(self.source, self.low_field)
        high = getattr(self.source, self.high_field)
        layers = self.layer if isinstance(self.layer, list) else [self.layer]
        for layer in layers:
            if layer is not None:
                setattr(layer, self.filter_field, [low, high])
