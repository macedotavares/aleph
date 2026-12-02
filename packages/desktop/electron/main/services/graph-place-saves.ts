// The Graph's places as a window saves them, by slot (EA14d, parts 3 and 5;
// E84, docs/plans/e84-graph-drag-saves.md).
//
// A node's place is its own (`graph_node_positions`, which the shared
// document keeps) or its layout's (`graph_layout`, by slot, which the
// document never holds); `graph-kept.ts` says which a window sees. A save
// is one of three:
//
// - a drag's: each place its node's own;
// - a run of the whole graph's (`whole`): each its node's layout place,
//   and the own places of the nodes it placed go;
// - a settle's (`hand`): the slots a person placed (a drop's node dragged
//   and the nodes pushed from under it; none for an open's settle of new
//   nodes) are own places, and so is each other slot whose node holds one
//   already. The rest are nodes the settle moved: layout places, written by
//   chunk and one statement, and sent to the windows a record a slot.
//
// A run's and a settle's layout places are written in one statement a call
// (`writeLayoutRows`), so a save's statements don't grow with its places.
//
// Each names the change set its window's copy held (`slotsHeard`), so a slot
// another node took since keeps none.

import type { Database } from 'better-sqlite3'
import type { GraphPlaces } from '@aleph/shared'
import { GRAPH_CHUNK, GRAPH_NODE_WORDS } from '@aleph/shared'
import { statement } from '../db/statements.js'
import type { Ctx } from './context.js'
import { writeGraphPositions } from './graph.js'
import { NODES, sendChunkWhole, sendPlaced, slotsHeard } from './graph-kept.js'

type Heard = (slot: number) => boolean
type Placed = [slot: number, x: number, y: number]

/**
 * Places a window found by slot, each saved under the id its slot holds
 * (EA14d, part 3). A slot whose node the window's copy hadn't heard of
 * keeps none (`slotsHeard`). A run of the whole graph's places are its
 * layout (`saveLayout`); a drag's are each node's own; a drop's settle names
 * the slots a person placed (`places.hand`, `saveSettled`). Returns how many
 * were saved.
 */
export function saveGraphPlaces(ctx: Ctx, places: GraphPlaces, floor: number): number {
  const heard = slotsHeard(ctx.db, places.seq, floor)
  if (heard === null) return 0
  if (places.whole === true) return saveLayout(ctx, places, heard)
  if (places.hand !== undefined) return saveSettled(ctx, places, places.hand, heard)
  return saveOwn(
    ctx,
    places,
    places.slots.flatMap((slot, i) => (heard(slot) ? [i] : [])),
  )
}

/** The places at `indices` saved as their nodes' own, each under the id its slot holds; how many. */
function saveOwn(ctx: Ctx, places: GraphPlaces, indices: readonly number[]): number {
  const idOf = statement(ctx.db, 'SELECT id FROM graph_nodes WHERE slot = ?', { pluck: true })
  const rows: Array<[id: string, x: number, y: number]> = []
  for (const i of indices) {
    const id = idOf.get(places.slots[i]) as string | undefined
    if (id !== undefined) rows.push([id, places.x[i] ?? NaN, places.y[i] ?? NaN])
  }
  writeGraphPositions(ctx, rows)
  return rows.length
}

/** `slots`' indices in `places`, by the node chunk each slot sits in. */
function byChunk(slots: Iterable<[slot: number, index: number]>): Map<number, number[]> {
  const out = new Map<number, number[]>()
  for (const [slot, i] of slots) {
    const chunk = Math.floor(slot / GRAPH_CHUNK)
    const held = out.get(chunk)
    if (held === undefined) out.set(chunk, [i])
    else held.push(i)
  }
  return out
}

/**
 * Places written into their node chunks from what a window sent, no node
 * read: each chunk read, patched and written once. `chunks` names, by
 * chunk, the indices of `places` to write. A slot no node holds takes none,
 * nor a place that isn't a number. Returns the places written, in whole
 * units. Its caller holds the transaction, writes the rows, and says how
 * the windows hear them: a run's chunks whole, a drop's slots a record each.
 */
function patchNodeChunks(db: Database, places: GraphPlaces, chunks: ReadonlyMap<number, readonly number[]>): Placed[] {
  const read = statement(db, 'SELECT data FROM graph_chunks WHERE part = ? AND chunk = ?', { pluck: true })
  const write = statement(db, 'INSERT OR REPLACE INTO graph_chunks (part, chunk, data) VALUES (?, ?, ?)')
  const placed: Placed[] = []
  for (const [chunk, at] of chunks) {
    const stored = read.get(NODES, chunk) as Buffer | undefined
    if (stored === undefined) continue
    const bytes = new Uint8Array(stored)
    const ints = new Int32Array(bytes.buffer)
    const floats = new Float32Array(bytes.buffer)
    for (const i of at) {
      const slot = places.slots[i] ?? -1
      const w = (slot - chunk * GRAPH_CHUNK) * GRAPH_NODE_WORDS
      // No node holds it: an empty slot's kind is 0, and a word outside the chunk reads as none.
      if ((ints[w] ?? 0) === 0) continue
      const x = Math.round(places.x[i] ?? NaN)
      const y = Math.round(places.y[i] ?? NaN)
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue
      floats[w + 2] = x
      floats[w + 3] = y
      placed.push([slot, x, y])
    }
    write.run(NODES, chunk, bytes)
  }
  return placed
}

/**
 * A run of the whole graph's places (EA14d, part 5): each its node's layout
 * place, by slot, written into its chunk from the places sent, no node
 * read, and the chunks sent whole with the change set. The own places of the
 * nodes it placed go: the run placed them since. In whole units, as own
 * places are. A batch's places are written in one statement, so its
 * statements don't grow with them, and the window sends a run's batches of
 * 20,000 one at a time (`src/lib/graph-saves.ts`, E105).
 */
function saveLayout(ctx: Ctx, places: GraphPlaces, heard: Heard): number {
  const db = ctx.db
  const chunks = byChunk(places.slots.flatMap((slot, i) => (heard(slot) ? [[slot, i] as [number, number]] : [])))
  if (chunks.size === 0) return 0
  // The nodes with an own place, by slot: few, a person's.
  const own = new Map<number, string>()
  for (const [slot, id] of statement(db, 'SELECT n.slot, p.node_id FROM graph_node_positions p JOIN graph_nodes n ON n.id = p.node_id', {
    raw: true,
  }).all() as Array<[number, string]>) {
    own.set(slot, id)
  }
  const unplace = statement(db, 'DELETE FROM graph_node_positions WHERE node_id = ?')
  let saved = 0
  db.transaction(() => {
    const placed = patchNodeChunks(db, places, chunks)
    writeLayoutRows(db, placed)
    for (const [slot] of placed) {
      const id = own.get(slot)
      if (id !== undefined) unplace.run(id)
    }
    saved = placed.length
    for (const chunk of chunks.keys()) sendChunkWhole(db, chunk)
  })()
  // The windows' copies hear the places (EA14b).
  ctx.requestOrgSync()
  return saved
}

/** Layout places written in one statement, whatever their count (E84, E105). */
function writeLayoutRows(db: Database, placed: readonly Placed[]): void {
  if (placed.length === 0) return
  // `WHERE 1`: without it SQLite reads ON CONFLICT after the select's FROM as a join's clause.
  statement(
    db,
    `INSERT INTO graph_layout (slot, x, y)
     SELECT json_extract(j.value, '$[0]'), json_extract(j.value, '$[1]'), json_extract(j.value, '$[2]')
       FROM json_each(?) j WHERE 1
     ON CONFLICT(slot) DO UPDATE SET x = excluded.x, y = excluded.y`,
  ).run(JSON.stringify(placed))
}

/** The connections whose layout write is a drop's neighbours (`layoutIsQuiet`). */
const quiet = new WeakSet<Database>()

/**
 * Whether the layout rows being written are a drop's neighbours (E84): the
 * places' files (`../graph-places.ts`) mark no group for them, and write
 * them at the close.
 */
export function layoutIsQuiet(db: Database): boolean {
  return quiet.has(db)
}

/**
 * A drop's settle (E84): the slots a person placed (`hand`: the node
 * dragged, the nodes pushed from under it) are saved as own places, and so
 * is each other slot whose node holds one already, found in one statement.
 * The rest are neighbours the settle moved: layout places, by slot, patched
 * into their chunks and written in one statement, so the save runs the same
 * statements whatever the neighbours' count. The windows hear each by its
 * slot's record, so the change set follows what moved. The shared document
 * keeps the own places alone.
 */
function saveSettled(ctx: Ctx, places: GraphPlaces, hand: readonly number[], heard: Heard): number {
  const db = ctx.db
  const byHand = new Set(hand)
  const ownAt: number[] = []
  /** The other slots, each with its index in `places`. */
  const rest = new Map<number, number>()
  places.slots.forEach((slot, i) => {
    if (!heard(slot)) return
    if (byHand.has(slot)) ownAt.push(i)
    else rest.set(slot, i)
  })
  if (rest.size > 0) {
    const holding = statement(
      db,
      `SELECT j.value FROM json_each(?) j
        WHERE EXISTS (SELECT 1 FROM graph_nodes n JOIN graph_node_positions p ON p.node_id = n.id WHERE n.slot = j.value)`,
      { pluck: true },
    ).all(JSON.stringify([...rest.keys()])) as number[]
    for (const slot of holding) {
      const i = rest.get(slot)
      if (i !== undefined) ownAt.push(i)
      rest.delete(slot)
    }
  }
  const own = saveOwn(ctx, places, ownAt)
  if (rest.size === 0) return own
  let laid = 0
  db.transaction(() => {
    const placed = patchNodeChunks(db, places, byChunk(rest))
    laid = placed.length
    if (laid === 0) return
    sendPlaced(
      db,
      placed.map(([slot]) => slot),
    )
    quiet.add(db)
    try {
      writeLayoutRows(db, placed)
    } finally {
      quiet.delete(db)
    }
  })()
  // The windows' copies hear the places (EA14b); the own places' write asked already.
  if (own === 0 && laid > 0) ctx.requestOrgSync()
  return own + laid
}
