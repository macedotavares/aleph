// The sections this computer can turn off (Settings › Features, your answers
// of 2026-11-18, backlog 01a1ee41): with one off, nothing in Aleph leads to
// it, the sidebar, the shortcuts, the palette and every menu included, and
// the Cmd+digit keys close up over the sections left. This computer's alone,
// kept beside its other preferences in app data.

export interface Features {
  /** The Graph; off, the main process stops keeping it as you write, and builds it again when it comes back. */
  graph: boolean
  /** The Map; off, it stops nothing in the background, since it reads nothing until it opens. */
  map: boolean
}

export const FEATURES_DEFAULT: Features = { graph: true, map: true }

/** `raw` as features: each a boolean, on unless written off. */
export function readFeatures(raw: unknown): Features {
  const r = raw !== null && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return { graph: r['graph'] !== false, map: r['map'] !== false }
}
