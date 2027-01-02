// Tell the windows what the graph's writes changed (EA6,
// docs/plans/ea6-every-write-says-what-it-changed.md).
//
// Every write asks the flusher to rewrite the org file (`requestOrgSync`),
// which tells this module a write was made, whoever made it. The session's
// change sets (`../change-sets.ts`) recorded what it changed: a call's writes
// go to every window as one change set when the call is done
// (`./index.ts`), and the writes made outside a call (a filed capture, a
// write after an await) in a microtask. A search node on screen listens and
// runs its query again (docs/plans/live-search-results.md).
//
// Each window lands what a change set names on what it shows
// (`src/contexts/DataVersion.tsx`). A call's answer carries `upTo`, the last
// change set sent while it ran, so the window that made it lands its edit
// with them in one commit, whichever of the two arrives first. A change set
// names the windows whose calls wrote (W1, docs/plans/tabs-and-windows.md):
// another window lands it once the writes pause. A write with no known
// window (one finishing after an await, the flusher's own) names none; one
// taken from another device's log says so (EA13b). A listener in the main
// process hears each set after the windows (`onChangeSet`): the publishing
// keeper (docs/plans/n4-publish.md, 4.6).

import { BrowserWindow } from 'electron'
import type { ChangeSet, LongWriteProgress } from '@aleph/shared'
import type { ChangeSetBody } from '../change-sets.js'
import type { NodeChange } from '../remote/indexes.js'

/** The preload listens on the same name. */
export const GRAPH_CHANGED_CHANNEL = 'aleph:graph-changed'

/** The index reloaded from the file (LR1); the preload listens on the same name. */
export const WORKSPACE_RELOADED_CHANNEL = 'aleph:workspace-reloaded'

/** Files in the folder the load leaves out (EA12a); the preload listens on the same name. */
export const WORKSPACE_LEFT_OUT_CHANNEL = 'aleph:workspace-left-out'

/** Files and folders the session couldn't read (#1362); the preload listens on the same name. */
export const WORKSPACE_UNREAD_CHANNEL = 'aleph:workspace-unread'

/** A large write's progress (EA15b part 3, `../services/write-line.ts`); the preload listens on the same name. */
const LONG_WRITE_CHANNEL = 'aleph:long-write'

/** The session's record of what its writes changed: the one open now. */
export interface ChangeSource {
  drain(): ChangeSetBody | null
}

let source: ChangeSource | null = null
/** The last change set's number. */
let seq = 0
/** The number of the last change set that told every window to read everything. */
let everything = 0
/** A write was made since the last drain. */
let pending = false
/** A microtask will drain. */
let scheduled = false
const writers = new Set<number>()
let current: number | null = null
/** Another device's writes are being taken; and some were, since the last drain. */
let taking = false
let fromDevice = false

/** Whether the window's call running now is your gesture (`isGesture`). */
let gesturing = true

/** What hears a change set as the windows do: a set the writes made, or null for one that tells them to read everything. */
type ChangeSetListener = (set: ChangeSet | null) => void
const listeners = new Set<ChangeSetListener>()

/**
 * Hears every change set the windows are sent, and `null` each time they are
 * told to read everything (`sendEverything`): the publishing keeper's way to
 * know that a published node changed (docs/plans/n4-publish.md, 4.6).
 * Answers the way to stop hearing. A listener that throws is logged, and no
 * send stops for it.
 */
export function onChangeSet(listener: ChangeSetListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Each listener told of `set`, after the windows were sent it. */
function tell(set: ChangeSet | null): void {
  for (const listener of listeners) {
    try {
      listener(set)
    } catch (err) {
      console.error('[graph-changed] a listener of the change sets failed:', err)
    }
  }
}

/**
 * Runs `fn` as a call from the window `webContentsId`: its writes name it.
 * `gesture` false: the call is a read or Aleph's own upkeep, whose writes
 * move no role (E103).
 */
export function asWindow<T>(webContentsId: number, fn: () => T, gesture = true): T {
  const before = current
  const wasGesturing = gesturing
  current = webContentsId
  gesturing = gesture
  try {
    return fn()
  } finally {
    current = before
    gesturing = wasGesturing
  }
}

/** The window whose call is running now, or null: a large write's slices run as it (EA15b part 3). */
export function currentWindow(): number | null {
  return current
}

/**
 * Whether a write now is a window's own call and your gesture, which pulls
 * the role of writing the files to this computer (EA13b,
 * docs/plans/ea13-devices-in-sync.md, §6). A filed capture runs as no
 * window (a negative id), and a take, a reload or the flusher's own
 * outside any call. A window's read or upkeep (today's page made to open
 * it, labels settling, the Graph's whole layout) is no gesture (E103,
 * `isGesture` in `../services/activity-channels.ts`).
 */
export function inWindow(): boolean {
  return current !== null && current >= 0 && !taking && gesturing
}

/** Runs `fn` as the take of another device's writes (EA13b): the change set says so. */
export function asDevice<T>(fn: () => T): T {
  const before = taking
  taking = true
  try {
    return fn()
  } finally {
    taking = before
  }
}

/** Record changes from the session's index open now, or from none. What wasn't sent goes. */
export function setChangeSource(next: ChangeSource | null): void {
  source = next
  pending = false
  fromDevice = false
  writers.clear()
}

/** A write was made: what it changed goes when its call is done, or in a microtask. */
export function notifyGraphChanged(): void {
  if (current !== null) writers.add(current)
  if (taking) fromDevice = true
  pending = true
  if (scheduled) return
  scheduled = true
  queueMicrotask(() => {
    scheduled = false
    sendChangeSet()
  })
}

/** The last change set's number: a call's answer carries it as `upTo` once its writes went out. */
export function changeSeq(): number {
  return seq
}

/**
 * The last change set that told every window to read everything (an open,
 * a reload, a swap): what a window found before it, by slot, names
 * another index's slots (EA14d, part 3).
 */
export function everythingSeq(): number {
  return everything
}

/** Send what the writes since the last drain changed to every window, if they changed anything. */
export function sendChangeSet(): void {
  if (!pending) return
  pending = false
  const from = [...writers]
  writers.clear()
  const device = fromDevice
  fromDevice = false
  const body = source?.drain() ?? null
  if (body === null) return
  const changes: ChangeSet = device ? { ...body, seq: ++seq, from, device } : { ...body, seq: ++seq, from }
  send(changes)
  tell(changes)
}

/**
 * The index was built again, by an open or a reload from the file: every
 * window reads everything it shows.
 */
export function sendEverything(): void {
  pending = false
  fromDevice = false
  writers.clear()
  everything = ++seq
  send({ seq, from: [], blocks: [], lists: [], places: [], tags: [], tagNames: [], fields: [], refs: [], queries: [], results: [], related: [], globals: [], all: true })
  tell(null)
}

/**
 * Search nodes whose results may have changed with the writes just paused:
 * their queries read past a block or the clock, so no re-test kept them
 * (EA8, `../services/search-kept.ts`). A window showing one reads it again.
 */
export function sendSearchResults(nodes: readonly string[]): void {
  if (nodes.length === 0) return
  send({ seq: ++seq, from: [], blocks: [], lists: [], places: [], tags: [], tagNames: [], fields: [], refs: [], queries: [], results: [...nodes], related: [], globals: [] })
}

/**
 * A semantic pass ended (EA9, docs/plans/ea9-semantic-index-by-change.md,
 * §4): the pages whose Related its vectors could have changed, which a
 * window showing one reads again, and the index's status.
 */
export function sendMeaning(related: readonly string[]): void {
  send({ seq: ++seq, from: [], blocks: [], lists: [], places: [], tags: [], tagNames: [], fields: [], refs: [], queries: [], results: [], related: [...related], globals: ['meaning'] })
}

/**
 * Formulas whose values changed with no write (FX2, `../services/formula-kept.ts`):
 * a long list's read landed, the clock passed midnight, a rebuild of the
 * keeper ended; or every formula's, worked out again (the first build's end,
 * a change of the numbers settings).
 * A window showing one reads its value again.
 */
export function sendFormulas(ids: readonly string[] | 'all'): void {
  if (ids !== 'all' && ids.length === 0) return
  const base = { seq: ++seq, from: [], blocks: [], lists: [], places: [], tags: [], tagNames: [], fields: [], refs: [], queries: [], results: [], related: [] }
  send(ids === 'all' ? { ...base, globals: ['formulas'] } : { ...base, formulas: [...ids], globals: [] })
}

/**
 * Lists whose rows changed with no write: a filtered list letting go of a
 * row you stopped typing in (`list-filter.ts`). A window reads them again.
 * `filter` names the filtered list that let the row go (#1828): a window
 * reads again every list it shows under it, and lets no row travel for it.
 */
export function sendLists(lists: ReadonlyArray<string | null>, filter?: string): void {
  if (lists.length === 0) return
  send({
    seq: ++seq,
    from: [],
    blocks: [],
    lists: [...lists],
    places: [],
    tags: [],
    tagNames: [],
    fields: [],
    refs: [],
    queries: [],
    results: [],
    related: [],
    globals: [],
    ...(filter === undefined ? {} : { filters: [filter] }),
  })
}

/**
 * What reads differently in a newer copy of another person's node
 * (`../remote/indexes.ts`): its rows, tags and properties, and its lists. Only
 * the windows hear it: no write made it, and nothing of the reader's changed.
 */
export function sendNodeChange({ blocks, lists }: NodeChange): void {
  const all = [...blocks]
  send({ seq: ++seq, from: [], blocks: all, lists: [...lists], places: [...all], tags: [...all], tagNames: [], fields: [...all], refs: [...all], queries: [], results: [], related: [], globals: [] })
}

/** How far a large write of your own has got, and its end, to every window. */
export function sendLongWrite(progress: LongWriteProgress): void {
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send(LONG_WRITE_CHANNEL, progress)
}

function send(changes: ChangeSet): void {
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send(GRAPH_CHANGED_CHANNEL, changes)
}
