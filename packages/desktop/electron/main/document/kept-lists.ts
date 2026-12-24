// The long lists the translator wrote last, as their buckets hold them (backlog #1955, E46).
//
// Reading a list out of its bucket costs about 2 µs an entry: a page of
// 100,000 rows read twice at every Enter held the main process about 180 ms
// for nothing, since the translator had just written that list itself. So a
// list of `KEPT_FROM` entries or more is kept here as the translator left it,
// with its bucket's version right after the commit. It is read again only
// while the bucket still stands at that version: an import from another
// computer, a seed, a rejoin or any write here that went around the
// translator moves the version, and the list is read from the bucket again.

import type { DocumentEntry } from '@aleph/shared'
import type { Loro } from './loro.js'

/** A list this long or longer is kept: below it, a read costs under a millisecond. */
const KEPT_FROM = 500
/** How many lists are kept at once, the most recently written first. */
const KEPT_LISTS = 8

/** A version as one string: frontiers hold a few peers at most. */
function versionKey(frontiers: readonly Loro.OpId[]): string {
  return frontiers
    .map((f) => `${f.peer}:${String(f.counter)}`)
    .sort()
    .join(',')
}

export class KeptLists {
  private readonly kept = new Map<string, { entries: readonly DocumentEntry[]; version: string }>()
  private pending = new Map<string, { entries: readonly DocumentEntry[]; doc: Loro.LoroDoc }>()

  /** The entries of `parent`'s list, when its bucket stood at `version` (read before this pass wrote to it) as the translator left it. */
  read(parent: string, version: readonly Loro.OpId[]): readonly DocumentEntry[] | null {
    const k = this.kept.get(parent)
    if (k === undefined) return null
    if (k.version === versionKey(version)) return k.entries
    this.kept.delete(parent)
    return null
  }

  /** `parent`'s list as this pass wrote it into `doc`, kept once the pass commits. Null, or a short list, keeps nothing. */
  wrote(parent: string, doc: Loro.LoroDoc, entries: readonly DocumentEntry[] | null): void {
    this.kept.delete(parent)
    if (entries === null || entries.length < KEPT_FROM) this.pending.delete(parent)
    else this.pending.set(parent, { entries, doc })
  }

  /** A pass begins: what an earlier one left unsettled (it threw before its commit) is forgotten. */
  begin(): void {
    this.pending.clear()
  }

  /** The pass committed: each list it wrote is kept with its bucket's version now. */
  settle(): void {
    for (const [parent, { entries, doc }] of this.pending) {
      this.kept.delete(parent)
      this.kept.set(parent, { entries, version: versionKey(doc.oplogFrontiers()) })
    }
    this.pending.clear()
    for (const parent of this.kept.keys()) {
      if (this.kept.size <= KEPT_LISTS) break
      this.kept.delete(parent)
    }
  }
}
