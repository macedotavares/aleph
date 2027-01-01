// The document's side of an import (`applier.ts`): each record, list and settings row as its bucket holds it now, and
// what the applier writes down in the store before the index commits a change (`stranded.ts`, `unplaced.ts`,
// `waiting-values.ts`).

import type { Database } from 'better-sqlite3'
import { bucketOf, type DocumentEntry } from '@aleph/shared'
import { deletedIn, listIn, recordIn, rowsIn } from './doc-read.js'
import type { Loro } from './loro.js'
import type { BlockRecord, SettingsRow, SettingsTable } from './reader.js'
import { TAKING_META, type BucketStore, type Projection } from './store.js'
import { noteStranded } from './stranded.js'
import { noteUnplaced, type Placed } from './unplaced.js'
import { holdersAwaiting, noteWaitingValues, readWaitingValues, type WaitingValues } from './waiting-values.js'

/** The document's side: each record, list and settings row as its bucket holds it now. */
export class DocumentSide {
  constructor(private readonly store: BucketStore) {}

  /** `gone` is about to leave the index `db`: what stands under it is written down first (`stranded.ts`). */
  dropping(db: Database, gone: readonly string[]): void {
    noteStranded(db, this.store, gone)
  }

  /** What an import left with no place in the index `db`, written down before the index commits it (`unplaced.ts`). */
  standing(db: Database, applied: Placed): void {
    noteUnplaced(db, this.store, applied)
  }

  /** A take that landed in parts is in: what it left with no place is written down, and its record goes. */
  landed(db: Database, applied: Placed): void {
    this.standing(db, applied)
    this.store.setMeta(TAKING_META, null)
  }

  /** `id`'s bucket, the least used going past the cache's size: a whole read keeps no more loaded than a write. */
  private doc(id: string): Loro.LoroDoc {
    const doc = this.store.doc(bucketOf(id, this.store.n))
    this.store.trim()
    return doc
  }

  /** A block's record, or null when its bucket holds none. */
  record(id: string): BlockRecord | null {
    return recordIn(this.doc(id), id)
  }

  /** A parent's child list, in order. */
  list(parent: string): DocumentEntry[] {
    return listIn(this.doc(parent), parent)
  }

  /** Whether the document deleted `id`'s record for good, as against never holding it (`deletedIn`). */
  deleted(id: string): boolean {
    return deletedIn(this.doc(id), id)
  }

  /** `ids`, with each holder whose values wait for one of them (#2128, `waiting-values.ts`): it is read again with them. */
  withAwaiting(ids: ReadonlySet<string>): Set<string> {
    return new Set([...ids, ...holdersAwaiting(readWaitingValues(this.store), ids)])
  }

  /** The holders in `read` wait for what `late` names of them, written down before the index commits (`noteWaitingValues`); what waits after. */
  valuesWait(read: Iterable<string>, late: WaitingValues): WaitingValues {
    return noteWaitingValues(this.store, read, late)
  }

  /** What the document holds for each block, as the translator reads it against the index. */
  project(projections: Iterable<[id: string, p: Projection | null]>): void {
    this.store.transaction(() => {
      for (const [id, p] of projections) this.store.project(id, p)
    })
  }

  /** The rows of `table` that belong to `owner`, by their key. */
  settings(table: SettingsTable, owner: string): SettingsRow[] {
    return rowsIn(this.doc(owner), table, owner)
  }
}
