"""LayerToggle — a switch that shows/hides a lonboard layer.

Writes the layer's ``visible`` trait from ``value``, in the browser. Works live
and in static export, and does not need to be displayed (static export: plugin
v0.4.0 or later): set ``value`` from another widget with ``jslink`` / ``mw.link``.
"""

from __future__ import annotations

import traitlets
from ipywidgets import Widget, widget_serialization

from ..._base import BaseWidget, asset


class LayerToggle(BaseWidget):
    """Toggle a lonboard layer's visibility."""

    _esm = asset(__file__, "dist", "widget.js")
    _css = asset(__file__, "style.css")

    layer = traitlets.Instance(
        Widget, allow_none=True, help="The lonboard layer to show/hide."
    ).tag(sync=True, **widget_serialization)
    value = traitlets.Bool(True, help="Desired layer visibility.").tag(sync=True)
    label = traitlets.Unicode("Layer", help="Label next to the switch.").tag(sync=True)

    def __init__(self, layer=None, **kwargs):
        if layer is not None:
            kwargs.setdefault("layer", layer)
        super().__init__(**kwargs)
