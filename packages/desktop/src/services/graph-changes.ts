// What every write changed, heard by the window from the app's entry on (EA6):
// the change sets land on what the window shows, the search nodes hear when
// writes come and pause, the kept graph and the Map hear their parts, a
// list that searches every text gathers what was named, and the editors
// showing a block a write named take its text once the writes pause. Moved
// out of `local-data-service.ts`, which keeps the reloads' part
// (`listenForWorkspaceReloads`) beside the data service the reload reads.

import { present, type ChangeSet, type GraphDelta } from '@aleph/shared'
import * as ipc from '../lib/ipc.js'
import { showTextInEditors } from '../lib/show-outside-text.js'
import { GRAPH_CHANGED_TOPIC, GRAPH_SETTLED_TOPIC, bridgeHear, bridgeNotify } from './data-version-bridge.js'
import { historyStore } from './history/history-store.js'
import { endTextEditOn } from './history/text-edit-coalesce.js'
import { listenForWorkspaceReloads } from './local-data-service.js'

/**
 * How long writes must pause before the search nodes on screen run again. A
 * burst (a batch, an undo of many steps) runs them once, at its end.
 */
const GRAPH_CHANGED_SETTLE_MS = 50

/** How long writes must pause before the editors showing a block they named take its text. */
const EDITOR_TEXT_SETTLE_MS = 50

/** How long writes must pause before the collapsed search nodes catch up. */
export const GRAPH_SETTLED_MS = 1000

/** What the change sets named since a list that searches every text last read (EA9): their blocks and places, or a reload's everything. */
export interface NamedSince {
  ids: string[]
  all: boolean
}

let heard = 0

/** How many change sets of a write this window has heard: a read asked at the same count has every write heard so far. */
export function writesHeard(): number {
  return heard
}

const trackers = new Set<{ ids: Set<string>; all: boolean }>()

/**
 * What a change set changed of the kept graph (EA14b): its part, null for
 * none, and `all` when the index was built again.
 */
export type GraphListener = (seq: number, delta: GraphDelta | null, all: boolean) => void

const graphListeners = new Set<GraphListener>()

/** Hear the kept graph's part of each change set from now on; returns the unsubscribe. */
export function onGraphDelta(listener: GraphListener): () => void {
  graphListeners.add(listener)
  return () => {
    graphListeners.delete(listener)
  }
}

/** The places whose pin a change set named, or 'all' when the index was built again. */
export type PinsListener = (pins: readonly string[] | 'all') => void

const pinsListeners = new Set<PinsListener>()

/** Hear the Map's part of each change set from now on (docs/plans/map-section.md, part 2); returns the unsubscribe. */
export function onPinChanges(listener: PinsListener): () => void {
  pinsListeners.add(listener)
  return () => {
    pinsListeners.delete(listener)
  }
}

/** Gather what the change sets name from now on, until `stop`; `take` hands it over and starts again. */
export function trackNamed(): { take(): NamedSince; stop(): void } {
  const tracker = { ids: new Set<string>(), all: false }
  trackers.add(tracker)
  return {
    take() {
      const since = { ids: [...tracker.ids], all: tracker.all }
      tracker.ids = new Set()
      tracker.all = false
      return since
    },
    stop() {
      trackers.delete(tracker)
    },
  }
}

/**
 * What every write changed, from any caller (history replay and the typing
 * autosave included), heard from the app's entry on: the change sets land
 * on what the window shows (`DataVersion`, EA6), and `GRAPH_CHANGED_TOPIC`
 * and `GRAPH_SETTLED_TOPIC` go to the search nodes at each, and once the
 * writes pause. Called once, by the app's entry.
 */
export function listenForGraphChanges(): void {
  listenForWorkspaceReloads()
  const debounced = (topic: string, ms: number) => {
    let timer: ReturnType<typeof setTimeout> | null = null
    return () => {
      if (timer !== null) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        bridgeNotify([topic])
      }, ms)
    }
  }
  const changed = debounced(GRAPH_CHANGED_TOPIC, GRAPH_CHANGED_SETTLE_MS)
  const settled = debounced(GRAPH_SETTLED_TOPIC, GRAPH_SETTLED_MS)
  // A write another window made (W1, docs/plans/tabs-and-windows.md) lands
  // once its writes pause. A write from any window, or the main process's
  // own, lands in the editors once the writes pause: those showing a block
  // it named take the block's text unless they are being typed in
  // (`showTextInEditors`, docs/plans/open-editors-take-their-text.md). A
  // write with no window named is this window's or the main process's own.
  let own: number | null = null
  void ipc.windowId().then((id) => {
    own = id
  })
  const repaint = editorRepaint()
  ipc.onGraphChanged((changes) => {
    const others = own !== null && changes.from.some((id) => id !== own)
    heard++
    bridgeHear(changes, !others)
    tellListeners(changes)
    // A semantic pass's end names what it changed and writes nothing: no
    // pause in the writes follows from it (EA9).
    if (changes.related.length > 0 || changes.globals.includes('meaning')) return
    changed()
    settled()
    if (changes.device === true) landFromDevice(changes.blocks)
    else repaint(changes.blocks, changes.all === true)
  })
}

/** What a change set tells this window's own listeners: the Graph's, the map's pins', and the trackers of what was named since. */
function tellListeners(changes: ChangeSet): void {
  const all = changes.all === true
  if (changes.graph !== undefined || all) {
    for (const listener of graphListeners) listener(changes.seq, changes.graph ?? null, all)
  }
  if ((changes.pins?.length ?? 0) > 0 || all) {
    for (const listener of pinsListeners) listener(all ? 'all' : present(changes.pins))
  }
  for (const tracker of trackers) {
    if (all) tracker.all = true
    for (const id of [...changes.blocks, ...changes.places]) tracker.ids.add(id)
  }
}

/** Another device's writes (EA13b) land as a reload's do on what they changed: no undo step reverts them, and the row being typed in hears. */
function landFromDevice(named: readonly string[]): void {
  const blocks = new Set(named)
  endTextEditOn(blocks)
  historyStore.forget(named)
  void showTextInEditors(blocks, false, 'device')
}

/** The editors showing a block the writes named, gathered until the writes pause, then given its text. */
function editorRepaint(): (named: readonly string[], all: boolean) => void {
  let settle: ReturnType<typeof setTimeout> | null = null
  const repaint = new Set<string>()
  let repaintAll = false
  return (named, all) => {
    for (const id of named) repaint.add(id)
    if (all) repaintAll = true
    if (repaint.size === 0 && !repaintAll) return
    if (settle !== null) clearTimeout(settle)
    settle = setTimeout(() => {
      settle = null
      const blocks = new Set(repaint)
      const every = repaintAll
      repaint.clear()
      repaintAll = false
      void showTextInEditors(blocks, every, 'window')
    }, EDITOR_TEXT_SETTLE_MS)
  }
}
