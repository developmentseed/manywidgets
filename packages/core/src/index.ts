// The `manywidgets` JS runtime.
//
// One module, three ways to reach it:
//   - widget authors, no build step:  import { widget } from "manywidgets";
//     (the Python package resolves that import when it loads `_esm`)
//   - widget authors with a bundler:  the same import, from the npm package
//   - in-repo built-in widgets:       import { ... } from "@manywidgets/core";
//     (an esbuild/vitest/tsconfig alias for this file)
//
// `core.ts` holds the low-level helpers the built-ins have always used;
// `widget.ts` is the authoring API (Appendix B of the authoring plan).

export * from "./core";
export * from "./host";
export * from "./mount";
export * from "./kit";
export * from "./widget";
export * from "./lonboard";
export { VERSION, MIN_PLUGIN_VERSION, HOST_PROTOCOL } from "./version";
