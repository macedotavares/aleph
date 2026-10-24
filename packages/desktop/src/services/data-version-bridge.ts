// Module-level bump bridge so the service layer can emit topic bumps
// without depending on React context. Mirrors the historyStore pattern:
// the DataVersionProvider calls `setBumpBridge(...)` on mount; service
// methods (createPlacement, removePlacement, etc.) call `bridgeBump(...)`
// to land their edit as a React-side `bump()` lands it.
//
// It also hears what every write changed (EA6,
// docs/plans/ea6-every-write-says-what-it-changed.md): the change sets the
// main process sends, from the app's entry on, before the provider mounts.
// The provider lands them on what the window shows (`DataVersion`), and a
// bump waits here until the window has heard every change set the answers
// it lands named.

import type { ChangeSet } from '@aleph/shared'

/**
 * `lazy`: the bump is a write's side effect on a list that may be off screen
 * (the Library's filing after a move), so it fetches the list only where it
 * is on screen; one that mounts later reads for itself. A bump without it
 * fetches every list it names, since a structural edit names the list it
 * opens so the rows land in one commit (`DataVersion`).
 */
export interface BridgeBumpOptions {
  lazy?: boolean
  /**
   * A write's side effect, named by the service layer (`touchesLibrary`):
   * its topics refresh now, and what the write changed waits for the edit's
   * own bump, which lands it with the edit's caret and travel, in one commit.
   */
  alongside?: boolean
}

type BumpFn = (topics?: string[], afterNotify?: () => void, options?: BridgeBumpOptions) => void

/** What the provider lands from outside React. */
export interface LandingBridge {
  bump: BumpFn
  /** A change set heard; `own` when this window's calls wrote it, or no window's did. */
  hear: (changes: ChangeSet, own: boolean) => void
  /** Notify topics, landing nothing: the writes' own signals for the search nodes. */
  notify: (topics: string[]) => void
}

let bridge: LandingBridge | null = null

export function setBumpBridge(next: LandingBridge | null): void {
  bridge = next
}

/** An edit is done: land what its writes changed, with `topics`. */
export function bridgeBump(topics?: string[], options?: BridgeBumpOptions): void {
  bridge?.bump(topics, undefined, options)
}

/**
 * A write's side effect, from the service layer: `topics` refresh now, and
 * the change sets wait for the edit's own bump (`alongside`).
 */
export function bridgeRefresh(topics: string[], options?: BridgeBumpOptions): void {
  bridge?.bump(topics, undefined, { ...options, alongside: true })
}

/** Notify topics without landing anything. */
export function bridgeNotify(topics: string[]): void {
  bridge?.notify(topics)
}

// The last change set heard, and the bumps waiting for one not heard yet.
let heard = 0
let waiting: Array<{ seq: number; resolve: () => void }> = []

/**
 * How long a bump waits for a change set its answer named. The main process
 * sends it before the answer, so it is never long; a lost one must not hold
 * an edit for ever.
 */
const HEAR_TIMEOUT_MS = 1000

/** A change set from the main process: the provider queues it, then every bump waiting for it lands. */
export function bridgeHear(changes: ChangeSet, own: boolean): void {
  if (changes.seq > heard) heard = changes.seq
  bridge?.hear(changes, own)
  const ready = waiting.filter((w) => w.seq <= heard)
  if (ready.length === 0) return
  waiting = waiting.filter((w) => w.seq > heard)
  for (const w of ready) w.resolve()
}

/** The last change set heard. */
export function heardSeq(): number {
  return heard
}

/** Resolves once the change set `seq` has been heard, or after a moment if it never is. */
export function whenHeard(seq: number): Promise<void> {
  if (seq <= heard) return Promise.resolve()
  return new Promise((resolve) => {
    const entry = { seq, resolve }
    waiting.push(entry)
    setTimeout(() => {
      if (!waiting.includes(entry)) return
      waiting = waiting.filter((w) => w !== entry)
      console.warn(`[changes] change set ${seq} not heard in ${HEAR_TIMEOUT_MS} ms; landing what was`)
      resolve()
    }, HEAR_TIMEOUT_MS)
  })
}

/** Tests only: forget what was heard. */
export function resetHeard(): void {
  heard = 0
  waiting = []
}

/**
 * Which blocks are property definitions (`PropertyDefinitionsContext`).
 * Bumped by every call that can make or unmake one.
 */
export const PROPERTY_DEFINITIONS_TOPIC = 'property-definitions'

/**
 * The tag colour map (`TagColorsContext`). A change to the tags' settings
 * lands it (`TAG_SETTINGS_TOPIC`); the picker bumps this one for immediacy.
 */
export const TAG_COLORS_TOPIC = 'tag-colors'

/**
 * The tags' settings (EA6): colours, lineage, task settings, the tag a
 * tag's new children take, the clippings' tag, and the tag blocks
 * themselves, made, renamed or trashed.
 */
export const TAG_SETTINGS_TOPIC = 'tag-settings'

/** The Trash's list (TV1). */
export const TRASH_TOPIC = 'trash'

/** A file link made or gone anywhere: what Settings › Storage counts. */
export const FILE_LINKS_TOPIC = 'file-links'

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
