// The blocks a take left with no place (backlog #2100, docs/plans/waiting-for-a-place.md): a row whose record came
// before the list that places it, or a row taken out of one list before the list it moved to came. Each waits in the
// index for the rest, through any restart: the open drops none of them and a rebuild names none, since a block that
// goes from this index goes from every computer. Kept in the store's meta, so a restart and a rebuilt index forget none.

import Sqlite, { type Database } from 'better-sqlite3'
import { join } from 'node:path'
import { ownBelow, standingNowhere } from '../services/node-places.js'
import { DOCUMENT_DB, TAKING_META, type BucketStore } from './store.js'
import type { Dropped } from './triggers.js'

/** The store's meta key that keeps them. */
const UNPLACED_META = 'unplaced'

/** What a take wrote that can leave a block with no place (`Applied`): the blocks it made, and those it put in a list or took out of one. */
export interface Placed {
  readonly made: readonly string[]
  readonly placed: readonly string[]
}

function idsIn(raw: string | null): string[] {
  if (raw === null) return []
  try {
    const v: unknown = JSON.parse(raw)
    return Array.isArray(v) ? v.filter((e): e is string => typeof e === 'string') : []
  } catch (err) {
    // why: a key this build can't read names nothing; the next take that leaves a block with no place writes it again.
    console.warn('[document] the blocks waiting for their place could not be read:', err)
    return []
  }
}

/** The blocks takes left with no place, as the store keeps them: one that has its place since is still named until the next take. */
export function readUnplaced(store: Pick<BucketStore, 'meta'>): string[] {
  return idsIn(store.meta(UNPLACED_META))
}

/**
 * What a take left with no place joins the blocks that wait, and each that has its place, went to the Trash or left the
 * index waits no more. Called inside the index's transaction, so the store names a block before the index commits it
 * without a place: a stop between the two leaves a name the index doesn't hold, which reads as nothing.
 */
export function noteUnplaced(db: Database, store: BucketStore, applied: Placed): void {
  const was = readUnplaced(store)
  if (was.length === 0 && applied.made.length === 0 && applied.placed.length === 0) return
  const now = standingNowhere(db, [...new Set([...was, ...applied.made, ...applied.placed])])
  if (now.length === was.length && now.every((id, i) => id === was[i])) return
  store.setMeta(UNPLACED_META, now.length === 0 ? null : JSON.stringify(now))
}

/** What waits in a store: the blocks takes left with no place, and whether a take is half landed. */
function waitingForPlace(store: Pick<BucketStore, 'meta'>): { ids: string[]; taking: boolean } {
  return { ids: readUnplaced(store), taking: store.meta(TAKING_META) !== null }
}

/** `waitingForPlace` of the store in the index folder `dir`, read without opening the session's stores; nothing waits in one that can't be read. */
export function waitingForPlaceAt(dir: string): { ids: string[]; taking: boolean } {
  let db: Database | null = null
  try {
    db = new Sqlite(join(dir, DOCUMENT_DB), { readonly: true, fileMustExist: true })
    const value = db.prepare('SELECT value FROM meta WHERE key = ?').pluck()
    const taking = db.prepare('SELECT 1 FROM meta WHERE key = ?').pluck().get(TAKING_META) === 1
    return { ids: idsIn((value.get(UNPLACED_META) as string | undefined) ?? null), taking }
  } catch {
    // why: a probe before the session opens the store; a workspace with no document yet, or one that won't open here, has taken nothing from another computer.
    return { ids: [], taking: false }
  } finally {
    db?.close()
  }
}

/**
 * Of `unwritten`, what the open of the index `db` drops (`compactUnwritten`): everything, but the blocks a take left
 * with no place and what stands under them, which wait for the rest (#2100); nothing while a take is half landed,
 * whose blocks stand in no list until its lists are in.
 */
export function dropsAtThisOpen(db: Database, dir: string, unwritten: readonly string[]): string[] {
  if (unwritten.length === 0) return []
  const waits = waitingForPlaceAt(dir)
  if (waits.taking) return []
  const roots = standingNowhere(db, waits.ids)
  if (roots.length === 0) return [...unwritten]
  const kept = new Set(roots.flatMap((id) => ownBelow(db, id)))
  return unwritten.filter((id) => !kept.has(id))
}

/**
 * What a rebuild names for the record (`nameDropped`, #2031) of what it built the index without: nothing while a block
 * waits for its place or a take is half landed. A waiting block is in no file, so every rebuild from the files lacks it.
 */
export function namedWhileWaiting(store: Pick<BucketStore, 'meta'>, dropped: Dropped): Dropped {
  const waits = waitingForPlace(store)
  return waits.taking || waits.ids.length > 0 ? { blocks: [], lists: [] } : dropped
}
