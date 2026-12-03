"""Resolve ``import … from "manywidgets"`` inside a widget's ``_esm``.

A widget's JavaScript reaches the browser as a string, so a bare import such as
``import { widget } from "manywidgets"`` has nothing to resolve against: there
is no ``node_modules`` and no import map. This module makes that import work
with no build step, by rewriting the module text before anywidget syncs it.

What is rewritten
-----------------
Only import statements for these two specifiers; everything else (including
``https://`` imports) is left alone, and a module that imports neither is
returned unchanged, byte for byte.

``"manywidgets"`` — the JS runtime (``widget``, ``extend``, …)
    ::

        import { widget, extend as ext } from "manywidgets";
        import * as mw from "manywidgets";

    becomes a ``const`` on the same line(s)::

        const { widget, extend: ext } = __manywidgets_runtime__();

    and the built runtime (``_runtime/dist/runtime.js``) is appended to the end
    of the module. It is one hoisted function that installs the runtime once per
    page, on a global keyed by runtime version, and returns its exports, so
    every widget on a page shares one runtime instance. Line numbers of the
    author's code do not change.

``"manywidgets:super"`` — the parent class's JS
    ::

        import Base from "manywidgets:super";

    becomes a dynamic import of the nearest ancestor class's (already resolved)
    ``_esm``, loaded from a ``blob:`` URL exactly as anywidget loads a widget,
    and shared between widgets on the page.

Limits (by design: this is pattern matching, not a JavaScript parser)
--------------------------------------------------------------------
* The import must start its own line (leading spaces are fine).
* The rewritten ``const`` lives where the import was, so (unlike a real import)
  it cannot be used above that line. Keep imports at the top.
* ``import mw from "manywidgets"`` (default import), ``export … from`` and
  dynamic ``import("manywidgets")`` are rejected with a ``ValueError``.

Where it runs
-------------
``BaseWidget.__init_subclass__`` wraps a class's ``_esm`` (and, when the class
extends its parent's JS, ``_css``) so the rewrite is applied every time
anywidget reads the value: for inline strings, for files, and on every hot
reload of a file.
"""

from __future__ import annotations

import json
import re
from functools import lru_cache
from importlib import resources

from anywidget._file_contents import FileContents, VirtualFileContents

RUNTIME_SPECIFIER = "manywidgets"
SUPER_SPECIFIER = "manywidgets:super"

_RUNTIME_CALL = "__manywidgets_runtime__()"

# `import <clause> from "<specifier>"`, anchored at the start of a line. The
# clause cannot contain quotes or semicolons, so a match can never swallow an
# earlier, unrelated import statement.
_IMPORT_RE = re.compile(
    r"""^(?P<indent>[ \t]*)import(?=[\s{*])\s*
        (?P<clause>[^;'"]*?)\s*
        \bfrom\s*
        (?P<quote>['"])(?P<spec>manywidgets(?::[\w-]+)?)(?P=quote)
        [ \t]*;?""",
    re.MULTILINE | re.VERBOSE,
)

# Forms we do not rewrite; finding one is an error rather than a silent failure
# in the browser ("Failed to resolve module specifier").
_SIDE_EFFECT_RE = re.compile(
    r"""^[ \t]*import\s*(?P<quote>['"])manywidgets(?::[\w-]+)?(?P=quote)""", re.MULTILINE
)
_REEXPORT_RE = re.compile(
    r"""^[ \t]*export\b[^;'"]*\bfrom\s*(?P<quote>['"])manywidgets(?::[\w-]+)?(?P=quote)""",
    re.MULTILINE,
)
_DYNAMIC_RE = re.compile(r"""\bimport\s*\(\s*(?P<quote>['"])manywidgets(?::[\w-]+)?(?P=quote)""")

_IDENT = r"[A-Za-z_$][\w$]*"
_NAMED_RE = re.compile(rf"^({_IDENT})(?:\s+as\s+({_IDENT}))?$")

# Loads a module from source text once per page (keyed by the text), the same
# way anywidget itself loads a widget: a blob: URL and a dynamic import.
_IMPORT_SOURCE_JS = (
    "(function(s){var g=globalThis,m=g.__manywidgets_modules__||"
    "(g.__manywidgets_modules__=new Map()),p=m.get(s);"
    'if(!p){p=import(URL.createObjectURL(new Blob([s],{type:"text/javascript"})));m.set(s,p)}'
    "return p})"
)


class EsmImportError(ValueError):
    """An ``import`` of ``"manywidgets"`` written in a form that is not supported."""


@lru_cache(maxsize=1)
def runtime_source() -> str:
    """The built JS runtime shipped in the package (``_runtime/dist/runtime.js``)."""
    path = resources.files("manywidgets") / "_runtime" / "dist" / "runtime.js"
    try:
        return path.read_text(encoding="utf-8")
    except FileNotFoundError as exc:
        raise RuntimeError(
            'The manywidgets JS runtime is missing, so `import … from "manywidgets"` '
            "cannot be resolved. In a source checkout run `npm ci && npm run build`; "
            "otherwise reinstall manywidgets."
        ) from exc


def mentions_manywidgets(source: str) -> bool:
    """Cheap pre-check: could ``source`` contain an import we handle?"""
    return any(
        needle in source
        for needle in ('"manywidgets"', "'manywidgets'", '"manywidgets:', "'manywidgets:")
    )


def uses_super(source: str) -> bool:
    """True if ``source`` imports ``"manywidgets:super"``."""
    if "manywidgets:super" not in source:
        return False
    return any(m.group("spec") == SUPER_SPECIFIER for m in _IMPORT_RE.finditer(source))


def _parse_clause(clause: str, statement: str):
    """Split an import clause into ``(default, namespace, [(name, alias), …])``."""
    default = namespace = None
    named: list[tuple[str, str]] = []
    rest = clause.strip()

    def bad(reason: str) -> EsmImportError:
        return EsmImportError(f"manywidgets cannot resolve this import ({reason}):\n    {statement}")

    brace = rest.find("{")
    head = rest if brace == -1 else rest[:brace]
    body = None
    if brace != -1:
        if not rest.endswith("}"):
            raise bad("unbalanced braces")
        body = rest[brace + 1 : -1]

    for part in (p.strip() for p in head.split(",")):
        if not part:
            continue
        ns = re.match(rf"^\*\s*as\s+({_IDENT})$", part)
        if ns:
            namespace = ns.group(1)
        elif re.match(rf"^{_IDENT}$", part):
            default = part
        else:
            raise bad(f"did not understand {part!r}")

    if body is not None:
        for part in (p.strip() for p in body.split(",")):
            if not part:
                continue
            m = _NAMED_RE.match(part)
            if not m:
                raise bad(f"did not understand {part!r}")
            named.append((m.group(1), m.group(2) or m.group(1)))

    if default is None and namespace is None and body is None:
        raise bad("nothing is imported")
    return default, namespace, named


def _destructure(named: list[tuple[str, str]]) -> str:
    return "{ " + ", ".join(n if n == a else f"{n}: {a}" for n, a in named) + " }"


def resolve_esm(source: str, *, parent_esm: str | None = None, owner: str = "widget") -> str:
    """Return ``source`` with its ``"manywidgets"`` imports resolved.

    Parameters
    ----------
    source
        The widget's ES module text.
    parent_esm
        The parent class's resolved ES module text, needed only when ``source``
        imports ``"manywidgets:super"``.
    owner
        A name for error messages (the widget class).

    Raises
    ------
    EsmImportError
        For an import form that cannot be resolved (see the module docstring).
    """
    if not mentions_manywidgets(source):
        return source

    needs_runtime = False
    super_count = 0

    def replace(match: re.Match) -> str:
        nonlocal needs_runtime, super_count
        statement = match.group(0).strip()
        spec = match.group("spec")
        default, namespace, named = _parse_clause(match.group("clause"), statement)
        lines: list[str] = []

        if spec == RUNTIME_SPECIFIER:
            if default is not None:
                raise EsmImportError(
                    f'{owner}: "manywidgets" has no default export. Write\n'
                    '    import { widget } from "manywidgets";\n'
                    '  or\n    import * as mw from "manywidgets";\n'
                    f"  instead of:\n    {statement}"
                )
            needs_runtime = True
            if namespace:
                lines.append(f"const {namespace} = {_RUNTIME_CALL};")
            if named:
                lines.append(f"const {_destructure(named)} = {_RUNTIME_CALL};")
        elif spec == SUPER_SPECIFIER:
            if parent_esm is None:
                raise EsmImportError(
                    f'{owner}: `import … from "manywidgets:super"` needs a parent widget '
                    "class that defines `_esm`. Subclass the widget you want to extend "
                    "(e.g. `class MyStat(mw.Stat)`)."
                )
            var = "__manywidgets_super__" if super_count == 0 else f"__manywidgets_super_{super_count}__"
            super_count += 1
            lines.append(f"const {var} = await {_IMPORT_SOURCE_JS}({json.dumps(parent_esm)});")
            if default:
                lines.append(f"const {default} = {var}.default;")
            if namespace:
                lines.append(f"const {namespace} = {var};")
            if named:
                lines.append(f"const {_destructure(named)} = {var};")
        else:
            raise EsmImportError(
                f'{owner}: unknown module "{spec}". The specifiers manywidgets resolves are '
                f'"{RUNTIME_SPECIFIER}" and "{SUPER_SPECIFIER}".'
            )

        # One line out, plus as many newlines as the statement spanned, so the
        # author's line numbers survive.
        return match.group("indent") + " ".join(lines) + "\n" * match.group(0).count("\n")

    resolved = _IMPORT_RE.sub(replace, source)

    for pattern, what in (
        (_SIDE_EFFECT_RE, 'a bare `import "manywidgets"` imports nothing'),
        (_REEXPORT_RE, "`export … from` is not supported"),
        (_DYNAMIC_RE, "dynamic `import()` is not supported"),
    ):
        m = pattern.search(resolved)
        if m:
            line = resolved[resolved.rfind("\n", 0, m.start()) + 1 :].split("\n", 1)[0].strip()
            raise EsmImportError(
                f"{owner}: manywidgets cannot resolve this import ({what}):\n    {line[:200]}\n"
                '  Use a static import on its own line, e.g. `import { widget } from "manywidgets";`'
            )

    if needs_runtime:
        resolved = resolved.rstrip("\n") + "\n" + runtime_source()
    return resolved


def error_module(message: str) -> str:
    """An ES module that fails with ``message`` (used when a hot reload cannot be resolved)."""
    return f"throw new Error({json.dumps('[manywidgets] ' + message)});\n"


# ── class-attribute wrappers ─────────────────────────────────────────────────
#
# anywidget stores a file-based `_esm`/`_css` on the class as a `FileContents`
# and, per instance, does `str(value)` and `value.changed.connect(…)` (only for
# `FileContents`/`VirtualFileContents` instances). The wrappers below subclass
# `FileContents` so they take the same path, and transform the text on the way
# out: on first read and on every hot reload.


class _Derived(FileContents):
    """A ``FileContents`` whose text is computed from other contents objects."""

    def __init__(self, *sources: object) -> None:  # deliberately no super().__init__()
        self._sources = sources
        for src in sources:
            if isinstance(src, (FileContents, VirtualFileContents)):
                src.changed.connect(self._on_source_changed)
            if isinstance(src, FileContents):
                src.deleted.connect(self._on_source_deleted)

    def _on_source_changed(self, *_: object) -> None:
        self.changed.emit(str(self))

    def _on_source_deleted(self) -> None:
        self.deleted.emit()

    def _compute(self) -> str:
        raise NotImplementedError

    def __str__(self) -> str:
        return self._compute()

    # The watcher threads belong to the wrapped objects.
    def watch_in_thread(self) -> None:
        for src in self._sources:
            if isinstance(src, FileContents):
                src.watch_in_thread()

    def stop_thread(self) -> None:
        for src in self._sources:
            if isinstance(src, FileContents):
                src.stop_thread()

    def watch(self):
        raise NotImplementedError("watch the wrapped file instead")


class ResolvedEsm(_Derived):
    """A class's ``_esm`` with its ``"manywidgets"`` imports resolved on read."""

    def __init__(self, own: object, parent: object | None, owner: str) -> None:
        self._own = own
        self._parent = parent
        self._owner = owner
        self._cache: tuple[str, str | None, str] | None = None
        super().__init__(*(s for s in (own, parent) if s is not None))

    @property
    def raw(self) -> str:
        """The author's module text, before resolution."""
        return str(self._own)

    def _compute(self) -> str:
        source = str(self._own)
        if not mentions_manywidgets(source):
            return source
        parent = str(self._parent) if self._parent is not None and uses_super(source) else None
        # anywidget reads this once per widget instance; the inputs are the same
        # string objects until a file changes, so an identity check is enough.
        cached = self._cache
        if cached is not None and cached[0] is source and cached[1] is parent:
            return cached[2]
        resolved = resolve_esm(source, parent_esm=parent, owner=self._owner)
        self._cache = (source, parent, resolved)
        return resolved

    def _on_source_changed(self, *_: object) -> None:
        # Runs in anywidget's file-watcher thread; an exception here would kill
        # hot reload silently, so show the problem in the widget instead.
        try:
            text = str(self)
        except EsmImportError as exc:
            text = error_module(str(exc))
        self.changed.emit(text)


class CombinedCss(_Derived):
    """Parent CSS followed by the subclass's own, while the subclass extends the parent's JS."""

    def __init__(self, own: object, parent: object, esm: object) -> None:
        self._own = own
        self._parent = parent
        self._esm = esm
        super().__init__(own, parent)

    def _compute(self) -> str:
        own = str(self._own)
        raw = self._esm.raw if isinstance(self._esm, ResolvedEsm) else str(self._esm)
        if not uses_super(raw):
            return own
        return join_css(str(self._parent), own)


def join_css(parent: str, own: str) -> str:
    return parent.rstrip() + "\n\n" + own if parent.strip() else own


def _nearest_ancestor_value(cls: type, key: str) -> object | None:
    for base in cls.__mro__[1:]:
        if key in base.__dict__:
            return base.__dict__[key]
    return None


def install(cls: type) -> None:
    """Wrap ``cls._esm`` / ``cls._css`` so ``"manywidgets"`` imports resolve.

    Called from ``BaseWidget.__init_subclass__`` after anywidget has turned file
    paths into ``FileContents``. Only attributes defined on ``cls`` itself are
    touched; a class that inherits ``_esm`` inherits its parent's wrapper.

    The CSS rule: when a class's own ``_esm`` imports ``"manywidgets:super"``
    (it extends its parent's JS), its own ``_css`` is *appended* to the nearest
    ancestor's ``_css`` instead of replacing it. In every other case ``_css``
    behaves as in anywidget (a subclass's ``_css`` replaces the parent's).
    """
    owner = cls.__name__
    own_esm = cls.__dict__.get("_esm")
    if own_esm is None:
        return
    dynamic = isinstance(own_esm, (FileContents, VirtualFileContents))
    parent_esm = _nearest_ancestor_value(cls, "_esm")

    if dynamic:
        # A file can gain or lose the import on a hot reload: always wrap.
        esm: object = ResolvedEsm(own_esm, parent_esm, owner)
        str(esm)  # fail at class definition for an unsupported import
        cls._esm = esm
        extends_parent = True  # decided on each read (CombinedCss checks the text)
    else:
        source = str(own_esm)
        if not mentions_manywidgets(source):
            return  # untouched: plain anywidget
        extends_parent = uses_super(source)
        if extends_parent and isinstance(parent_esm, (FileContents, VirtualFileContents)):
            # Inline child of a file-based parent: follow the parent's hot reloads.
            esm = ResolvedEsm(VirtualFileContents(source), parent_esm, owner)
            str(esm)
            cls._esm = esm
        else:
            parent_text = str(parent_esm) if extends_parent and parent_esm is not None else None
            cls._esm = resolve_esm(source, parent_esm=parent_text, owner=owner)
            esm = source

    own_css = cls.__dict__.get("_css")
    parent_css = _nearest_ancestor_value(cls, "_css")
    if own_css is None or parent_css is None or not extends_parent:
        return
    css_dynamic = any(
        isinstance(v, (FileContents, VirtualFileContents)) for v in (own_css, parent_css)
    )
    if dynamic or css_dynamic:
        cls._css = CombinedCss(own_css, parent_css, cls._esm if dynamic else esm)
    else:
        cls._css = join_css(str(parent_css), str(own_css))
