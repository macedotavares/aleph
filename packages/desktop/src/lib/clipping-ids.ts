// The clippings, read synchronously by whatever draws a link: a link to a
// clipping ends in a quote mark, as a web link ends in its own (TASKS.md,
// 2026-10-18; design-system D100). Filled with the file nodes
// (`FileNodesProvider`) before the outline paints, and again after writes,
// since an editor draws its first paint from text alone.

let ids = new Set<string>()

/** The clippings as the main process lists them. */
export function setClippingIds(list: readonly string[]): void {
  ids = new Set(list)
}

/** Whether `id` names a clipping. */
export function isClipping(id: string): boolean {
  return ids.has(id)
}
