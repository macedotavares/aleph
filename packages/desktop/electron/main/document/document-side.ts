// The document's side of a take: each record, child list and settings row as its bucket holds it now, which the
// applier writes into the index (`applier.ts`). Moved out of `applier.ts`, which had reached the file's limit.

import type { Database } from 'better-sqlite3'
import { bucketOf, type DocumentEntry } from '@aleph/shared'
import { listIn, recordIn, rowsIn } from './doc-read.js'
import type { Loro } from './loro.js'
import type { BlockRecord, SettingsRow, SettingsTable } from './reader.js'
import type { BucketStore, Projection } from './store.js'
import { noteStranded } from './stranded.js'

/** The document's side: each record, list and settings row as its bucket holds it now. */
export class DocumentSide {
  constructor(private readonly store: BucketStore) {}

  /** `gone` is about to leave the index `db`: what stands under it is written down first (`stranded.ts`). */
  dropping(db: Database, gone: readonly string[]): void {
    noteStranded(db, this.store, gone)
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
