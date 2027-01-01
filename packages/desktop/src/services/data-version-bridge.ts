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

import type { BlockWithPlacement, ChangeSet, OutlineOp } from '@aleph/shared'
import type { SwappedPlacement } from '../lib/row-presence.js'
import type { HeldAt } from './held-rows.js'
import { tellTrashChange } from './trash-changes.js'

// What a bump and an edit made at the key say of how they land. They live
// here, beside the calls that carry them, so a service that lands rows
// imports nothing of the provider's.

/**
 * `afterNotify` runs right after the topics are notified, before React paints
 * what they changed: undo writes a row's text into its editor there, in the
 * frame its lists land.
 *
 * `travel: false` says the bump moves no rows (typing's autosave refreshing
 * its list), so it doesn't let them travel. A refresh of everything always
 * does.
 *
 * `still` names blocks whose new rows arrive without a fade, since their
 * text was on screen already: a split's tail (`lib/row-presence.ts`).
 */
export interface BumpOptions {
  travel?: boolean
  still?: string[]
  /** Placements replaced in their slot, `[from, to]`: one row to the user (`lib/row-presence.ts`). */
  swapped?: SwappedPlacement[]
}

/** How an edit made at the key lands (`landEdit`). */
export interface EditLanding {
  keep?: readonly string[]
  still?: readonly string[]
  swapped?: readonly SwappedPlacement[]
  /**
   * The caret's row as its editor holds it: typing whose save is on its way
   * (`closeTypingRun` sent it before the edit). A row the edit remounts
   * shows it, where the list's copy holds the text from before.
   */
  live?: { blockId: string; content: string }
  /** The rows the edit makes, by placement, as the main process will read them back. */
  made?: ReadonlyMap<string, BlockWithPlacement>
  /**
   * Lists as the main process read them ahead with the edit made (a list a
   * view orders, `viewAhead`): landed as they are, the ranks and groups its
   * view gives them with them.
   */
  overrides?: ReadonlyMap<string, readonly BlockWithPlacement[]>
  /** The rows it makes stay beside a row of a list, by the list's key, whatever its view says of them (#2153). */
  hold?: readonly HeldAt[]
}

/** As the provider's `bump`: `afterNotify` runs once the lists are notified, before React paints them. */
type BumpFn = (topics?: string[], afterNotify?: () => void, options?: BumpOptions) => void

/** What the provider lands from outside React. */
export interface LandingBridge {
  bump: BumpFn
  /** A change set heard; `own` when this window's calls wrote it, or no window's did. */
  hear: (changes: ChangeSet, own: boolean) => void
  /** Notify topics, landing nothing: the writes' own signals for the search nodes. */
  notify: (topics: string[]) => void
  /** An edit made at the key, landed now (P4, `DataVersion`'s `landEdit`): its number, or null. */
  landEdit: (ops: readonly OutlineOp[], extra?: ReadonlyMap<string, readonly BlockWithPlacement[]>, options?: EditLanding) => number | null
  /** The main process's answer to an edit made at the key. */
  settleEdit: (seq: number, ok: boolean) => void
  /** The rows an edit made at the key moved, took away or made, by placement, as it found them. */
  editRows: (seq: number) => ReadonlyMap<string, BlockWithPlacement> | undefined
  /** The rows a list on screen holds, by its key; undefined for a list no row shows. */
  shownList: (parentKey: string) => readonly BlockWithPlacement[] | undefined
}

let bridge: LandingBridge | null = null

export function setBumpBridge(next: LandingBridge | null): void {
  bridge = next
}

/**
 * An edit is done: land what its writes changed, with `topics`. `options` say how the rows land: placements swapped
 * in their slot are one row to the user (a take-out's new ids, `taken-out-rows.ts`).
 */
export function bridgeBump(topics?: string[], ...how: [afterNotify?: () => void, options?: BumpOptions]): void {
  bridge?.bump(topics, ...how)
}

/** Notify topics without landing anything. */
export function bridgeNotify(topics: string[]): void {
  bridge?.notify(topics)
}

/** Land an edit made at the key (P4): its number, or null when no window shows what it changes. */
export function bridgeLandEdit(
  ops: readonly OutlineOp[],
  extra?: ReadonlyMap<string, readonly BlockWithPlacement[]>,
  options?: EditLanding,
): number | null {
  return bridge?.landEdit(ops, extra, options) ?? null
}

/** The main process's answer to an edit made at the key. */
export function bridgeSettleEdit(seq: number, ok: boolean): void {
  bridge?.settleEdit(seq, ok)
}

/** The rows an edit made at the key moved, took away or made, by placement. */
export function bridgeEditRows(seq: number): ReadonlyMap<string, BlockWithPlacement> | undefined {
  return bridge?.editRows(seq)
}

/** The rows a list on screen holds, by its key (`listKey`); undefined for a list no row shows. */
export function bridgeShownList(parentKey: string): readonly BlockWithPlacement[] | undefined {
  return bridge?.shownList(parentKey)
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
  tellTrashChange(changes)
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

/**
 * Forget what was heard. Tests only: data-version-bridge.test.ts,
 * DataVersion.test.tsx, useChildren.test.tsx and useCalendarDays.test.tsx
 * reset it between cases, since what was heard and what waits are the
 * module's own state (test audit RA11).
 */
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
 * Any write the main process made, whoever made it. A field whose options
 * come from a search reads them again on it (`useResolvedOptions`); a search
 * node's own list reads again where a change set names it (EA8). The graph
 * view's own `graph` topic is a different one.
 */
export const GRAPH_CHANGED_TOPIC = 'graph-changed'

/**
 * The same writes, once they have paused for a second: what reads a whole
 * search of its own (References, Related, the Graph) listens to this one,
 * so it runs nothing while the user types and is current again when they
 * stop.
 */
export const GRAPH_SETTLED_TOPIC = 'graph-settled'
