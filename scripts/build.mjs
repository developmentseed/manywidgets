// One root build for every manywidgets widget, plus the JS runtime.
//
// Widgets: each lives at src/manywidgets/<…>/ and exposes a src/index.ts entry
// point (nested, e.g. lonboard/<name>/, is supported). We esbuild-bundle each
// into that widget's dist/widget.js (ESM, browser, es2020). The runtime
// (packages/core) is resolved via the `@manywidgets/core` alias and bundled
// into each built-in widget.
//
// Runtime: packages/core is also built on its own, twice:
//   - packages/core/dist/index.js (+ .d.ts)  the npm package `manywidgets`
//   - src/manywidgets/_runtime/dist/runtime.js  shipped in the wheel; Python
//     appends it to a widget's `_esm` when that widget imports "manywidgets"
//     (see src/manywidgets/_esm.py for the contract of this file).
//
// Usage: node scripts/build.mjs [--watch]

import { build, context } from "esbuild";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const widgetsDir = path.join(root, "src", "manywidgets");
const coreEntry = path.join(root, "packages", "core", "src", "index.ts");

const watch = process.argv.includes("--watch");

// Version and compatibility constants live in Python (one place each); read
// them here so the JS runtime is built with the same values.
function pyConstant(file, name) {
  const text = readFileSync(path.join(widgetsDir, file), "utf8");
  const m = text.match(new RegExp(`^${name}\\s*=\\s*["']?([^"'\\n]+?)["']?\\s*$`, "m"));
  if (!m) throw new Error(`[manywidgets] ${name} not found in ${file}`);
  return m[1];
}
const version = pyConstant("_version.py", "__version__");
const define = {
  __MW_VERSION__: JSON.stringify(version),
  __MW_MIN_PLUGIN__: JSON.stringify(pyConstant("_compat.py", "MIN_PLUGIN_VERSION")),
  __MW_HOST_PROTOCOL__: String(Number(pyConstant("_compat.py", "HOST_PROTOCOL"))),
};

// Recursively discover every widget directory that has a src/index.ts entry
// point (skips dist/, node_modules/, tests/, __pycache__). Returns absolute dirs.
function findWidgetDirs(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (["dist", "node_modules", "tests", "__pycache__", "src"].includes(entry.name)) {
      continue;
    }
    const child = path.join(dir, entry.name);
    if (existsSync(path.join(child, "src", "index.ts"))) {
      found.push(child);
    }
    found.push(...findWidgetDirs(child));
  }
  return found;
}

const widgetDirs = findWidgetDirs(widgetsDir).sort();

if (widgetDirs.length === 0) {
  console.error(`[manywidgets] no widgets found under ${widgetsDir}`);
  process.exit(1);
}

function optionsFor(dir) {
  return {
    entryPoints: [path.join(dir, "src", "index.ts")],
    outfile: path.join(dir, "dist", "widget.js"),
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2020",
    sourcemap: false,
    // The bundle text is stored in every executed notebook (the `_esm` trait) and
    // shipped in each static page's assets, so size matters more than readability.
    minify: true,
    // Resolve `import ... from "@manywidgets/core"` to the shared TS source.
    alias: { "@manywidgets/core": coreEntry },
    define,
    // A widget wrapping a library that ships its own stylesheet (geomap +
    // maplibre-gl) imports that .css as a string and injects it into the shadow
    // root with `ensureShadowCss` — a <link> would never reach the shadow DOM.
    loader: { ".css": "text" },
    logLevel: "info",
  };
}

// ── the runtime ──────────────────────────────────────────────────────────────

const corePkgDir = path.join(root, "packages", "core");
const runtimeOut = path.join(widgetsDir, "_runtime", "dist", "runtime.js");

async function buildRuntime() {
  const corePkg = JSON.parse(readFileSync(path.join(corePkgDir, "package.json"), "utf8"));
  if (corePkg.version !== version) {
    throw new Error(
      `[manywidgets] packages/core/package.json is ${corePkg.version} but ` +
        `src/manywidgets/_version.py is ${version}; they must match.`,
    );
  }

  // 1. The npm package: readable ESM + type declarations.
  await build({
    entryPoints: [coreEntry],
    outfile: path.join(corePkgDir, "dist", "index.js"),
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2020",
    define,
    logLevel: "warning",
  });
  execFileSync(
    process.execPath,
    [path.join(root, "node_modules", "typescript", "bin", "tsc"), "-p", path.join(corePkgDir, "tsconfig.build.json")],
    { stdio: "inherit" },
  );

  // 2. The wheel copy. A single hoisted function declaration that installs the
  //    runtime once per page on a global keyed by version + content hash, and
  //    returns its exports. Python appends this text to a widget's module and
  //    rewrites `import { … } from "manywidgets"` into a call to it.
  const result = await build({
    entryPoints: [coreEntry],
    bundle: true,
    format: "iife",
    globalName: "__mw",
    platform: "browser",
    target: "es2020",
    minify: true,
    define,
    write: false,
    logLevel: "warning",
  });
  const code = result.outputFiles[0].text.trim();
  const key = `${version}+${createHash("sha256").update(code).digest("hex").slice(0, 8)}`;
  const wrapped =
    "function __manywidgets_runtime__(){" +
    "var g=globalThis,r=g.__manywidgets_runtimes__||(g.__manywidgets_runtimes__={})," +
    `k=${JSON.stringify(key)};` +
    `return r[k]||(r[k]=(function(){${code}\nreturn __mw})())}\n`;
  mkdirSync(path.dirname(runtimeOut), { recursive: true });
  writeFileSync(runtimeOut, wrapped);
  console.log(
    `[manywidgets] runtime ${key}: ${(wrapped.length / 1024).toFixed(1)} kB -> ` +
      path.relative(root, runtimeOut),
  );
}

const names = widgetDirs.map((d) => path.relative(widgetsDir, d));
console.log(`[manywidgets] building ${widgetDirs.length} widget(s): ${names.join(", ")}`);

if (watch) {
  const contexts = await Promise.all(widgetDirs.map((d) => context(optionsFor(d))));
  await Promise.all(contexts.map((c) => c.watch()));
  await buildRuntime(); // built once; re-run the build after editing packages/core
  console.log("[manywidgets] watching for changes…");
} else {
  await Promise.all([buildRuntime(), ...widgetDirs.map((d) => build(optionsFor(d)))]);
  console.log("[manywidgets] build complete.");
}
