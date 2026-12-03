"""MapCompare — swipe comparison of two lonboard ``Map`` widgets.

Stacks two maps (e.g. satellite imagery 2010 vs 2026, or before/after a disaster)
and reveals one over the other with a draggable swipe divider — the
mapbox-gl-compare / leaflet-side-by-side experience. The two cameras are locked
together so panning/zooming either map moves both.

It needs no lonboard change. The JS mounts both maps, clips the top one with
CSS, and keeps the cameras together with the runtime's ``syncCameras`` helper:
when one map's ``view_state`` changes, the other receives a zero-duration
``"fly-to"`` message. (Copying ``view_state`` between the maps is not enough: a
lonboard map does not reliably move when its trait is written from outside.)
Works live and in static export.
"""

from __future__ import annotations

import traitlets
from ipywidgets import Widget, widget_serialization

from ..._base import BaseWidget, asset


class MapCompare(BaseWidget):
    """Swipe-compare two lonboard ``Map`` widgets with synchronized cameras.

    Pass the two maps positionally::

        MapCompare(before_map, after_map)

    The ``before`` map is shown on the leading side of the divider (left for a
    vertical split, top for a horizontal one) and ``after`` on the other side.
    """

    _esm = asset(__file__, "dist", "widget.js")
    _css = asset(__file__, "style.css")

    before = traitlets.Instance(
        Widget, allow_none=True, help="Lonboard Map shown on the leading side of the swipe."
    ).tag(sync=True, **widget_serialization)
    after = traitlets.Instance(
        Widget, allow_none=True, help="Lonboard Map shown on the trailing side of the swipe."
    ).tag(sync=True, **widget_serialization)
    position = traitlets.Float(
        0.5, help="Swipe divider position from 0 (start) to 1 (end)."
    ).tag(sync=True)
    orientation = traitlets.Unicode(
        "vertical",
        help='Split direction: "vertical" (left/right) or "horizontal" (top/bottom).',
    ).tag(sync=True)
    sync_views = traitlets.Bool(
        True, help="Keep the two maps' cameras locked together."
    ).tag(sync=True)
    height = traitlets.Unicode(
        "500px", help="CSS height of the compare container."
    ).tag(sync=True)
    initial_view = traitlets.Unicode(
        "before",
        help='Which map\'s view_state to align to on load ("before" or "after").',
    ).tag(sync=True)


    @traitlets.validate("orientation")
    def _validate_orientation(self, proposal):
        if proposal["value"] not in ("vertical", "horizontal"):
            raise traitlets.TraitError(
                "orientation must be 'vertical' or 'horizontal', "
                f"got {proposal['value']!r}"
            )
        return proposal["value"]

    @traitlets.validate("initial_view")
    def _validate_initial_view(self, proposal):
        if proposal["value"] not in ("before", "after"):
            raise traitlets.TraitError(
                "initial_view must be 'before' or 'after', "
                f"got {proposal['value']!r}"
            )
        return proposal["value"]

    @traitlets.validate("position")
    def _clamp_position(self, proposal):
        return max(0.0, min(1.0, proposal["value"]))

    def __init__(self, before=None, after=None, **kwargs):
        if before is not None:
            kwargs.setdefault("before", before)
        if after is not None:
            kwargs.setdefault("after", after)
        super().__init__(**kwargs)
        # Align the two cameras once on creation so the maps start matched (this
        # is what an executed notebook, and so a static export, stores). The JS
        # camera sync handles everything after that. Inert if either map or its
        # view_state is unset.
        self._align_once()

    def _align_once(self):
        """Copy the ``initial_view`` map's ``view_state`` onto the other, once."""
        src = self.before if self.initial_view == "before" else self.after
        dst = self.after if self.initial_view == "before" else self.before
        if src is None or dst is None:
            return
        view_state = getattr(src, "view_state", None)
        if view_state is None:
            return
        try:
            dst.view_state = view_state
        except Exception:  # pragma: no cover - best-effort alignment
            pass
