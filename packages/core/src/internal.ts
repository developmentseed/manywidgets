// Not part of the public API (index.ts does not re-export this file).

/** `model.save_changes()` that never throws (no kernel, closed comm, …). */
export function saveQuietly(model: { save_changes?: () => void } | null | undefined): void {
  try {
    model?.save_changes?.();
  } catch {
    // Nothing to sync with.
  }
}

/**
 * Warn in the console, once per page per name, that a helper is deprecated.
 * The flag is page-global because every bundled widget carries its own copy
 * of this module.
 */
export function deprecated(name: string, instead: string): void {
  const g = globalThis as { __manywidgets_deprecated__?: Record<string, boolean> };
  const seen = (g.__manywidgets_deprecated__ ??= {});
  if (seen[name]) return;
  seen[name] = true;
  console.warn(`[manywidgets] ${name} is deprecated: use ${instead}. See UPGRADING.md.`);
}
