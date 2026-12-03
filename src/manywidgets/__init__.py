"""manywidgets — a composable set of anywidget-based widgets for notebooks.

Widgets are plain anywidgets: they work in a live Jupyter kernel and are
authored to also render correctly when statically exported (no kernel) via the
``myst-anywidget-static-export`` plugin. Link them with ``ipywidgets.jslink`` /
``jsdlink`` for the simple cases, or :func:`~manywidgets.link` for transforms
and nested-path targets that jslink can't express.

Write your own widget by subclassing :class:`~manywidgets.BaseWidget`; its
``_esm`` can ``import { widget } from "manywidgets"`` with no build step.

The optional ``manywidgets.lonboard`` subpackage adds control widgets for lonboard
maps; install it with ``pip install "manywidgets[lonboard]"``.
"""

from ._base import BaseWidget, asset
from ._dev import dev
from ._version import __version__
from .binder import Binder
from .button import Button
from .chart import Chart
from .column import Column
from .dropdown import Dropdown
from .fullscreen import Fullscreen
from .geo_map import GeoMap, GridLayer
from .grid import Grid
from .grid_item import GridItem
from .legend import Legend
from .linker import Link, link
from .number_display import NumberDisplay
from .number_input import NumberInput
from .range_slider import RangeSlider
from .row import Row
from .slider import Slider
from .stat import Stat
from .table import Table
from .text import Text
from .themes import Theme
from .toggle import Toggle

__all__ = [
    "BaseWidget",
    "Binder",
    "Button",
    "Chart",
    "Column",
    "Dropdown",
    "Fullscreen",
    "GeoMap",
    "GridLayer",
    "Grid",
    "GridItem",
    "Legend",
    "Link",
    "NumberDisplay",
    "NumberInput",
    "RangeSlider",
    "Row",
    "Slider",
    "Stat",
    "Table",
    "Text",
    "Theme",
    "Toggle",
    "__version__",
    "asset",
    "dev",
    "link",
]
