// Which of a node's places is its home: where its heading is written, every
// other place a link line.

import type { Database } from 'better-sqlite3'
import { FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID, SHARED_BLOCK_ID } from '@aleph/org'
import { present } from '@aleph/shared'
import { NO_PLACE, theirsBlocks } from '../db/shared-rows.js'
import { unplacedNodes } from '../services/shared-placed.js'
import { privateNodes } from './private-reads.js'

/**
 * The blocks of the nodes someone else shared with this person, for one render: where each such block's heading goes,
 * and whether a block is one. They are read at the first ask (`theirsBlocks`), once a save (`oneSave`).
 */
export interface Theirs {
  /**
   * The home of `id` among `places`, every parent it stands under in the order its places were made, when it is a
   * block of a node someone else shared; null for any other block. Such a node's home is the Shared node, and a row
   * of it has its home at its first place inside the node, or the Shared node when it has none there: either way its
   * heading is written in `shared/<id>.org` alone, and every other place is a link line (docs/plans/network-1-people.md,
   * 1b.1, point 7). Asked only of a block in two places or more, or under a parent that gives such a node no place
   * (`NO_PLACE`): one with its single place elsewhere is written where it sits, so a render that meets none reads nothing.
   */
  home(id: string, places: readonly string[]): string | null
  /** Whether `id` is a node someone else shared, or a row of one. */
  holds(id: string): boolean
  /** The nodes someone else shared that hold a block. */
  nodes(): string[]
}

const NO_PLACE_IDS: ReadonlySet<string> = new Set(NO_PLACE)

/** `Theirs` for one render of the index `db`: the blocks of the nodes someone else shared are read on its first ask, and kept. */
function freshTheirs(db: Database): Theirs {
  let blocks: ReadonlyMap<string, string> | null = null
  const read = (): ReadonlyMap<string, string> => (blocks ??= theirsBlocks(db))
  const nodeOf = (id: string): string | undefined => read().get(id)
  return {
    home: (id, places) => {
      if (places.length < 2 && !places.some((parent) => NO_PLACE_IDS.has(parent))) return null
      const node = nodeOf(id)
      if (node === undefined) return null
      if (node === id) return SHARED_BLOCK_ID
      return places.find((parent) => nodeOf(parent) === node) ?? SHARED_BLOCK_ID
    },
    holds: (id) => nodeOf(id) !== undefined,
    nodes: () => [...new Set(read().values())],
  }
}

/** What a render reads of shared nodes: whose each block is, whether the writer takes a place, and which nodes this person lacks. */
export interface RenderReads {
  theirs: Theirs
  /** Whether the writer takes a place (`writtenPlace`), with the unplaced nodes it read kept. */
  written: (place: PlaceRow) => boolean
  /** The nodes a shared node's list holds a private place for, read at the first ask (`./private-reads.ts`). */
  privates: () => ReadonlySet<string>
}

/** A render's own reads of the index `db`, each made at its first ask. */
function freshReads(db: Database): RenderReads {
  const theirs = freshTheirs(db)
  let privates: ReadonlySet<string> | null = null
  return { theirs, written: writtenPlace(db, theirs), privates: () => (privates ??= privateNodes(db)) }
}

/** The reads every walk of the save or catch-up step under way takes, by index (`oneSave`). */
const saves = new WeakMap<Database, RenderReads>()

/**
 * Runs `fn`, a save's render or a step of a rename's catch-up (`OrgWriter.stepLabels`), with one `RenderReads` for
 * every walk and file it makes of the index `db`: whose the nodes are is read once a run, at the first block that
 * asks, and none at all by a run that meets no such block (docs/plans/network-1-people.md, 1b.1, Cost). A run inside
 * another takes the outer one's. The answer goes when `fn` returns, so the next save or step reads again: a room or a
 * shared block may change between them, and a walk the writer keeps takes the reads afresh at each start
 * (`IndexWalk.startWalk`).
 */
export function oneSave<T>(db: Database, fn: () => T): T {
  if (saves.has(db)) return fn()
  saves.set(db, freshReads(db))
  try {
    return fn()
  } finally {
    saves.delete(db)
  }
}

/** The reads of the save under way (`oneSave`), or a render's own outside one. */
export function renderReads(db: Database): RenderReads {
  return saves.get(db) ?? freshReads(db)
}

/**
 * The home among `parents`, the parents a node is reached under, in the order
 * its places were made. Both renderers ask it (`IndexWalk.canonical` and
 * `SerializeModel.setCanonical`), so they agree.
 *
 * A block of a node someone else shared has the home `theirs` names
 * (`Theirs.home`) whatever its places, even where the walk reaches none of
 * them: the writer writes the node's heading and its rows in `shared/<id>.org`
 * once the person places it, and nowhere before, and each other place is a
 * link line (docs/plans/network-1-people.md, 1b.1, point 7). So a stub a load
 * made of the person's link or pin, before the sharing service lands the node,
 * writes no heading either, nor does a pin of one of its rows.
 *
 * Otherwise the Shared node's place wins over every other: a node shared with
 * other people has its home there, in a file of its own, and each place it has
 * in the outline is a link line (docs/plans/shared-node.md, D8). Then a node's
 * Library entry: the Library is its home, and every other placement is a clone
 * (docs/plans/library-home-clones.md, D1, 2026-09-27; this reverses O7's
 * "keeps its full heading where the user put it"). With no Library entry, the
 * earliest-made place wins, which is the one that came first in the file, and
 * a pin only when nothing else is reached: a pin is a bare link line (EA13d; a
 * pin made before a clone, with the row's first place gone, wrote the heading
 * in Favorites, and a load put the clone first, so the save after it moved the
 * heading). The Library rule also keeps a save stable: the earliest-made rule
 * alone moved a heading on the next load when filing added the Library entry
 * after the node's own placement, since the Library comes earlier in the file.
 */
export function homeAmong(parents: readonly string[], theirs: string | null): string {
  if (theirs !== null) return theirs
  if (parents.includes(SHARED_BLOCK_ID)) return SHARED_BLOCK_ID
  if (parents.includes(LIBRARY_BLOCK_ID)) return LIBRARY_BLOCK_ID
  return parents.find((parent) => parent !== FAVORITES_BLOCK_ID) ?? present(parents[0])
}

/** A place as the index holds it: a block under a parent. */
interface PlaceRow {
  parent_id: string
  block_id: string
}

/**
 * Whether the writer takes a place, asked of each place the index holds. It
 * takes every place but two kinds, both of a node someone else shared
 * (`theirs`): the place in the Library of the node or a row of it, which is no
 * place of theirs (point 7), and its place under the Shared node while the outline holds it
 * nowhere, which has no home in the files until this person places it
 * (`../services/shared-placed.ts`). The Shared node's list without it reaches
 * none of the node's rows, so no file holds them. The unplaced nodes are read
 * at the first place under the Shared node of a node someone else shared: a
 * workspace that holds none reads none.
 */
function writtenPlace(db: Database, theirs: Theirs): (place: PlaceRow) => boolean {
  let unplaced: ReadonlySet<string> | null = null
  return (place) => {
    if (place.parent_id !== SHARED_BLOCK_ID && place.parent_id !== LIBRARY_BLOCK_ID) return true
    if (!theirs.holds(place.block_id)) return true
    return place.parent_id === SHARED_BLOCK_ID && !(unplaced ??= unplacedNodes(db)).has(place.block_id)
  }
}
