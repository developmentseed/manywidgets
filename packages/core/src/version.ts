// Build-time constants. scripts/build.mjs (and vitest.config.ts) inject these
// with esbuild `define`; the values come from src/manywidgets/_version.py and
// src/manywidgets/_compat.py, so they are defined in exactly one place.

declare const __MW_VERSION__: string | undefined;
declare const __MW_MIN_PLUGIN__: string | undefined;
declare const __MW_HOST_PROTOCOL__: number | undefined;

/** The manywidgets release this runtime was built for. */
export const VERSION: string =
  typeof __MW_VERSION__ !== "undefined" ? (__MW_VERSION__ as string) : "0.0.0-dev";

/** Oldest myst-anywidget-static-export release this runtime fully supports. */
export const MIN_PLUGIN_VERSION: string =
  typeof __MW_MIN_PLUGIN__ !== "undefined" ? (__MW_MIN_PLUGIN__ as string) : "0.4.0";

/** The static `host.protocol` this runtime is written against. */
export const HOST_PROTOCOL: number =
  typeof __MW_HOST_PROTOCOL__ !== "undefined" ? (__MW_HOST_PROTOCOL__ as number) : 1;
