// Module-level bump bridge so the service layer can emit topic bumps
// without depending on React context. Mirrors the historyStore pattern:
// the DataVersionProvider calls `setBumpBridge(bump)` on mount; service
// methods (createPlacement, removePlacement, etc.) call `bridgeBump(...)`
// to notify the same subscribers a React-side `bump()` would notify.
//
// Without this, mutations performed inside service methods don't reach
// subscribers that listen to topic-scoped versions (`block:<id>`,
// `children:<id>`) — every caller would otherwise have to remember to
// emit the bump itself, and the easy-to-miss cases (a new placement
// created elsewhere should also notify the target block's renderingCount
// subscribers) are exactly the ones that cause stale-view bugs.

/**
 * `lazy`: the bump is a write's side effect on a list that may be off screen
 * (the Library's filing after a move), so it fetches the list only where it
 * is on screen; one that mounts later reads for itself. A bump without it
 * fetches every list it names, since a structural edit names the list it
 * opens so the rows land in one commit (`DataVersion`).
 */
export interface BridgeBumpOptions {
  lazy?: boolean
}

type BumpFn = (topics?: string[], afterNotify?: () => void, options?: BridgeBumpOptions) => void

let bumpFn: BumpFn | null = null

export function setBumpBridge(fn: BumpFn): void {
  bumpFn = fn
}

export function bridgeBump(topics?: string[], options?: BridgeBumpOptions): void {
  bumpFn?.(topics, undefined, options)
}

/**
 * Which blocks are property definitions (`PropertyDefinitionsContext`).
 * Bumped by every call that can make or unmake one.
 */
export const PROPERTY_DEFINITIONS_TOPIC = 'property-definitions'

/**
 * The tag colour map (`TagColorsContext`). Every main-process write refreshes
 * it through `GRAPH_CHANGED_TOPIC`; the picker bumps this one for immediacy.
 */
export const TAG_COLORS_TOPIC = 'tag-colors'

/**
 * Any write the main process made, whoever made it. A search node on screen
 * listens to it and runs its query again (`useSearchResults`). The graph
 * view's own `graph` topic is a different one.
 */
export const GRAPH_CHANGED_TOPIC = 'graph-changed'

/**
 * The same writes, once they have paused for a second. A collapsed search
 * node listens to this one, so it runs nothing while the user types and is
 * current again when they stop.
 */
export const GRAPH_SETTLED_TOPIC = 'graph-settled'
