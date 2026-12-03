"""Compatibility constants: the ONE place they are defined.

``MIN_PLUGIN_VERSION`` is the oldest ``myst-anywidget-static-export`` release
that provides everything this manywidgets needs in a static export (it is the
first release with ``host.protocol``). It is read by ``manywidgets doctor`` and
embedded into the JS runtime at build time (``scripts/build.mjs`` parses this
file), where it is used for the "update the plugin in myst.yml" console warning.

Keep the assignments on one line each, as plain literals: the JS build reads
them with a regular expression.
"""

MIN_PLUGIN_VERSION = "0.4.0"
HOST_PROTOCOL = 1

PLUGIN_NAME = "myst-anywidget-static-export"
PLUGIN_RELEASE_URL = (
    "https://github.com/developmentseed/myst-anywidget-static-export"
    "/releases/download/v{version}/plugin.mjs"
)
