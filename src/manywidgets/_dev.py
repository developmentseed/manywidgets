"""``mw.dev()`` — turn on hot reload for file-based widgets in this session."""

from __future__ import annotations

import os
import pathlib

import anywidget
from anywidget._file_contents import FileContents

_INSTALLED_DIRS = ("site-packages", "dist-packages")


def _subclasses(cls: type):
    seen: set[type] = set()
    stack = [cls]
    while stack:
        for sub in stack.pop().__subclasses__():
            if sub not in seen:
                seen.add(sub)
                stack.append(sub)
                yield sub


def _watchable_files(value: object):
    """The real ``FileContents`` behind a class's ``_esm`` / ``_css`` value."""
    sources = getattr(value, "_sources", None)  # a manywidgets wrapper
    if sources is not None:
        for src in sources:
            yield from _watchable_files(src)
    elif isinstance(value, FileContents):
        yield value


def dev(quiet: bool = False) -> bool:
    """Enable hot reload: editing a widget's ``.js`` / ``.css`` file updates it live.

    Call it once, anywhere in a notebook::

        import manywidgets as mw
        mw.dev()

    It sets ``ANYWIDGET_HMR=1`` for widget classes defined from now on, and
    starts watching the files of widget classes that already exist (including
    ones already displayed), so it does not matter whether you call it before or
    after defining your widget. Only files outside ``site-packages`` are watched.

    Hot reload applies to widgets whose ``_esm`` / ``_css`` is a file
    (``mw.asset(__file__, "gauge.js")`` or a path). An inline string is reloaded
    by re-running its cell.

    Returns ``True`` if hot reload is on. Needs the ``watchfiles`` package
    (``pip install "manywidgets[dev]"``); without it, prints how to get it and
    returns ``False``.
    """
    say = (lambda *_: None) if quiet else print
    try:
        import watchfiles  # noqa: F401
    except ImportError:
        say(
            "manywidgets: hot reload is OFF because the 'watchfiles' package is not "
            'installed.\n  Install it with:  pip install "manywidgets[dev]"   '
            "(or: pip install watchfiles)\n  then restart the kernel and call mw.dev() again."
        )
        return False

    os.environ["ANYWIDGET_HMR"] = "1"

    watched: set[pathlib.Path] = set()
    for cls in _subclasses(anywidget.AnyWidget):
        for key in ("_esm", "_css"):
            for contents in _watchable_files(cls.__dict__.get(key)):
                path = contents._path
                if any(part in _INSTALLED_DIRS for part in path.parts):
                    continue
                contents.watch_in_thread()  # no-op if already watching
                watched.add(path)

    if watched:
        names = ", ".join(sorted(p.name for p in watched)[:6])
        more = "" if len(watched) <= 6 else f", … ({len(watched)} files)"
        say(f"manywidgets: hot reload is ON. Watching {names}{more}.")
    else:
        say(
            "manywidgets: hot reload is ON. Widgets defined from now on with a file-based "
            "_esm/_css (mw.asset(__file__, 'name.js')) reload when the file is saved."
        )
    return True
