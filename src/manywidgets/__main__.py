"""``manywidgets`` command-line entry point.

``new widget`` scaffolds a custom widget folder::

    manywidgets new widget gauge              # ./gauge/ (no build step)
    manywidgets new widget gauge --dir widgets
    manywidgets new widget gauge --bundled    # adds package.json + esbuild

``doctor`` checks that a MyST project pins a static-export plugin new enough for
this manywidgets::

    manywidgets doctor                        # ./myst.yml
    manywidgets doctor docs/                  # docs/myst.yml

``install-skill`` copies the bundled agent skill (``manywidgets/skill/``) into a
location your coding agent discovers. Claude Code looks in ``.claude/skills/``
(project) and ``~/.claude/skills/`` (personal), but the skill is plain Markdown —
use ``--path`` to drop it wherever another agent expects it.

    manywidgets install-skill                 # ./.claude/skills/manywidgets/
    manywidgets install-skill --user          # ~/.claude/skills/manywidgets/
    manywidgets install-skill --path DIR      # DIR/manywidgets/
    manywidgets install-skill --force         # overwrite an existing copy
"""

from __future__ import annotations

import argparse
import pathlib
import re
import shutil
import sys
from importlib import resources

from . import _compat, _scaffold
from ._version import __version__


def _bundled_skill_dir() -> pathlib.Path:
    """Path to the skill files shipped inside the installed package."""
    return pathlib.Path(str(resources.files("manywidgets") / "skill"))


def _resolve_target(args: argparse.Namespace) -> pathlib.Path:
    """Where the ``manywidgets/`` skill folder should be written."""
    if args.path:
        base = pathlib.Path(args.path).expanduser()
    elif args.user:
        base = pathlib.Path.home() / ".claude" / "skills"
    else:
        base = pathlib.Path.cwd() / ".claude" / "skills"
    return base / "manywidgets"


def install_skill(args: argparse.Namespace) -> int:
    src = _bundled_skill_dir()
    if not (src / "SKILL.md").is_file():
        print(
            f"error: bundled skill not found at {src}. "
            "Reinstall manywidgets, or run from a source checkout after "
            "`npm run skill:gen`.",
            file=sys.stderr,
        )
        return 1

    dest = _resolve_target(args)
    if dest.exists():
        if not args.force:
            print(
                f"error: {dest} already exists. Re-run with --force to overwrite.",
                file=sys.stderr,
            )
            return 1
        shutil.rmtree(dest)

    dest.parent.mkdir(parents=True, exist_ok=True)
    # Copy only the skill content (SKILL.md + references/*.md), not stray files.
    shutil.copytree(
        src,
        dest,
        ignore=shutil.ignore_patterns("__pycache__", "*.pyc"),
    )
    print(f"Installed manywidgets skill to {dest}")
    return 0


def new_widget(args: argparse.Namespace) -> int:
    """Scaffold a custom widget folder."""
    name = args.name.strip().replace("-", "_")
    problem = _scaffold.validate_name(name)
    if problem:
        print(f"error: {problem}", file=sys.stderr)
        return 1

    target = pathlib.Path(args.dir).expanduser() / name
    if target.exists() and any(target.iterdir()):
        print(f"error: {target} already exists and is not empty.", file=sys.stderr)
        return 1

    written = _scaffold.write(target, _scaffold.files_for(name, bundled=args.bundled))
    cls = _scaffold.class_name(name)
    print(f"Created widget {cls} in {target}/")
    for path in written:
        print(f"  {path.relative_to(target.parent)}")
    print()
    if args.bundled:
        print(f"Build it:   cd {target} && npm install && npm run build")
        print(
            f"  (needs the npm package manywidgets@{__version__}; if it is not on npm yet,\n"
            "   use the no-build scaffold instead: drop --bundled)"
        )
    print(f"Use it:     from {name} import {cls}; {cls}(label=\"Speed\", value=42)")
    print("Hot reload: call mw.dev() in the notebook, then edit the .js / .css files.")
    return 0


def _version_tuple(text: str) -> tuple[int, ...]:
    return tuple(int(n) for n in re.findall(r"\d+", text)[:3])


_PLUGIN_VERSION_RE = re.compile(r"(?:/v|@v?)(\d+\.\d+\.\d+)")


def find_plugin(myst_yml_text: str) -> tuple[str | None, str | None]:
    """Return ``(entry, version)`` for the static-export plugin in a ``myst.yml``.

    ``entry`` is the plugin line as written (``None`` if the plugin is not
    listed); ``version`` is ``None`` when it cannot be read from the entry (a
    local file path, for example).
    """
    for line in myst_yml_text.splitlines():
        stripped = line.strip()
        if stripped.startswith("#") or _compat.PLUGIN_NAME not in stripped:
            continue
        entry = stripped.lstrip("-").strip()
        entry = re.sub(r"^(path|url)\s*:\s*", "", entry).strip("'\" ")
        if not re.search(r"\.m?js\b", entry):
            continue  # prose (description, comment), not a plugin entry
        m = _PLUGIN_VERSION_RE.search(entry)
        return entry, (m.group(1) if m else None)
    return None, None


def doctor(args: argparse.Namespace) -> int:
    """Check a MyST project's static-export plugin against this manywidgets."""
    path = pathlib.Path(args.path).expanduser()
    if path.is_dir():
        path = path / "myst.yml"
    if not path.is_file():
        print(f"error: no myst.yml at {path}", file=sys.stderr)
        return 2

    minimum = _compat.MIN_PLUGIN_VERSION
    wanted = _compat.PLUGIN_RELEASE_URL.format(version=minimum)
    print(f"manywidgets {__version__}  (needs {_compat.PLUGIN_NAME} >= v{minimum}, "
          f"host.protocol {_compat.HOST_PROTOCOL})")
    print(f"checking {path}")

    entry, version = find_plugin(path.read_text(encoding="utf-8"))
    if entry is None:
        print(f"  PROBLEM: the {_compat.PLUGIN_NAME} plugin is not listed, so widgets will "
              "not render in the built site.")
        print("  Add it under `project:` in myst.yml:")
        print(f"    plugins:\n      - {wanted}")
        return 1
    if version is None:
        print(f"  UNKNOWN: plugin entry `{entry}` does not carry a version (a local build?).")
        print(f"  Make sure it is v{minimum} or later.")
        return 0
    if _version_tuple(version) < _version_tuple(minimum):
        print(f"  PROBLEM: plugin v{version} is older than v{minimum}.")
        print("  Widgets still render, in a reduced compatibility mode: mw.link(...) and "
              "other widgets that are not displayed do not run.")
        if _version_tuple(version) < (0, 3, 2):
            print("  Also, with a plugin older than v0.3.2 the Fullscreen widget's expand "
                  "button and ?fullscreen= links do not open (v0.3.2 is the hard floor).")
        print("  Change the plugin line in myst.yml to:")
        print(f"      - {wanted}")
        return 1
    print(f"  OK: plugin v{version}")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="manywidgets")
    parser.add_argument("--version", action="version", version=f"manywidgets {__version__}")
    sub = parser.add_subparsers(dest="command", required=True)

    new = sub.add_parser("new", help="Scaffold something new (currently: widget).")
    new_sub = new.add_subparsers(dest="what", required=True)
    w = new_sub.add_parser(
        "widget",
        help="Create a custom widget folder (Python + JS + CSS).",
        description=new_widget.__doc__,
    )
    w.add_argument("name", help="Widget name in snake_case, e.g. `gauge`.")
    w.add_argument("--dir", default=".", metavar="DIR", help="Parent directory (default: .).")
    w.add_argument(
        "--bundled",
        action="store_true",
        help="Add package.json + esbuild, importing the `manywidgets` npm package "
        "(for TypeScript or npm dependencies). Default is no build step.",
    )
    w.set_defaults(func=new_widget)

    d = sub.add_parser(
        "doctor",
        help="Check the static-export plugin version pinned in a myst.yml.",
        description=doctor.__doc__,
    )
    d.add_argument("path", nargs="?", default=".", help="myst.yml, or its directory (default: .).")
    d.set_defaults(func=doctor)

    p = sub.add_parser(
        "install-skill",
        help="Copy the bundled agent skill into a discoverable location.",
        description=install_skill.__doc__,
    )
    where = p.add_mutually_exclusive_group()
    where.add_argument(
        "--user",
        action="store_true",
        help="Install to ~/.claude/skills/ instead of the current project.",
    )
    where.add_argument(
        "--path",
        metavar="DIR",
        help="Install under an arbitrary directory (for agents other than Claude).",
    )
    p.add_argument(
        "--force",
        action="store_true",
        help="Overwrite an existing installation.",
    )
    p.set_defaults(func=install_skill)
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
