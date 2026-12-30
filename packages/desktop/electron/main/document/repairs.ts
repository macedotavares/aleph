// The repairs a merge leaves (EA13b, docs/plans/ea13-devices-in-sync.md, §5;
// EA7, Moves). A move is a delete from one list and an insert into another,
// so two devices moving one row apart leave it in both places, and two rows
// each put under the other on two devices leave both out of reach of the
// roots. After each take, every device reads the merged lists and decides
// each repair alike:
//
// - a list holding a block twice keeps the entry that outranks the other
//   (`entryOutranks`);
// - two entries of a block that continue one place (`entryOrigin`) are one
//   row moved two ways: the later move stays, wherever either device moved
//   it after;
// - a block that stands under itself: the latest move on the loop goes back
//   to the parent it came from, at the end of its list.
//
// Every device writes the repairs it finds, so a stray place goes on each as
// soon as it takes the merge, whether or not the device whose move lost is
// awake. A delete made twice is one delete; a row put back twice is a list
// holding it twice, which the first rule takes at the next take.

import type { Database, Statement } from 'better-sqlite3'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, bucketOf, entryOrigin, entryOutranks, type DocumentEntry, present } from '@aleph/shared'
import { noNames, type DocumentNames } from './applier.js'
import type { Loro } from './loro.js'
import type { BucketStore } from './store.js'
import { listOf } from './list-set.js'

/** The buckets a repair writes, each committed once and kept for the log. */
class Writes {
  private readonly touched = new Map<number, { doc: Loro.LoroDoc; from: Loro.VersionVector; frontiers: Loro.OpId[] }>()

  constructor(private readonly store: BucketStore) {}

  doc(id: string): Loro.LoroDoc {
    const b = bucketOf(id, this.store.n)
    let t = this.touched.get(b)
    if (t === undefined) {
      const doc = this.store.doc(b)
      this.touched.set(b, (t = { doc, from: doc.oplogVersion(), frontiers: doc.oplogFrontiers() }))
    }
    return t.doc
  }

  /** `parent`'s entries, and `fn` on its list while it is held. */
  list<T>(parent: string, fn: (list: Loro.LoroMovableList, entries: DocumentEntry[]) => T): T | undefined {
    const list = listOf(this.doc(parent), parent, false)
    if (list === undefined) return undefined
    try {
      return fn(list, list.toArray() as unknown as DocumentEntry[])
    } finally {
      list.free()
    }
  }

  commit(): void {
    this.store.transaction(() => {
      for (const [b, t] of this.touched) {
        t.doc.commit()
        if (t.doc.cmpFrontiers(t.frontiers, t.doc.oplogFrontiers()) !== 0) this.store.keep(b, t.doc.export({ mode: 'update', from: t.from }))
        t.from.free()
      }
    })
    this.touched.clear()
    this.store.trim()
  }
}

export class Repairs {
  /** A block's parents outside the Library. */
  private readonly parents: Statement
  /** Every block a block stands under, through each of its places. */
  private readonly above: Statement
  private readonly live: Statement

  constructor(
    db: Database,
    private readonly store: BucketStore,
    /** Who a repair's move names: this device. */
    private readonly device: string,
    private readonly now: () => number,
    /** Where a row a loop sends back goes when the parent it came from can't take it: Home, or a shared node's own row. */
    private readonly fallback: string = HOME_BLOCK_ID,
  ) {
    this.parents = db.prepare(`SELECT parent_id FROM placements WHERE block_id = ? AND parent_id IS NOT NULL AND parent_id != '${LIBRARY_BLOCK_ID}'`).pluck()
    this.above = db
      .prepare(
        `WITH RECURSIVE up(id) AS (
           SELECT parent_id FROM placements WHERE block_id = ? AND parent_id IS NOT NULL
           UNION SELECT p.parent_id FROM up JOIN placements p ON p.block_id = up.id WHERE p.parent_id IS NOT NULL)
         SELECT id FROM up`,
      )
      .pluck()
    this.live = db.prepare('SELECT 1 FROM blocks WHERE id = ? AND id NOT IN (SELECT block_id FROM trash)').pluck()
  }

  /**
   * The doubles in `lists`, and the rows of `inserted` moved two ways,
   * written into the buckets; what they changed, for the applier. The index
   * reads the merge: a block's places there are the lists holding it.
   */
  places(lists: ReadonlySet<string>, inserted: ReadonlySet<string>): DocumentNames {
    const out = noNames()
    const w = new Writes(this.store)
    for (const parent of lists) {
      if (parent === LIBRARY_BLOCK_ID) continue
      w.list(parent, (list, entries) => {
        const kept = new Map<string, number>()
        const drop: number[] = []
        entries.forEach((e, i) => {
          const k = kept.get(e.b)
          if (k === undefined) {
            kept.set(e.b, i)
          } else if (entryOutranks(e, present(entries[k]))) {
            drop.push(k)
            kept.set(e.b, i)
          } else {
            drop.push(i)
          }
        })
        for (const i of drop.sort((x, y) => y - x)) list.delete(i, 1)
        if (drop.length > 0) out.lists.add(parent)
      })
    }
    for (const b of inserted) {
      const parents = this.parents.all(b) as string[]
      if (parents.length < 2) continue
      const claims = new Map<string, Array<{ parent: string; e: DocumentEntry }>>()
      for (const parent of parents) {
        const e = w.list(parent, (_, entries) => entries.find(x => x.b === b))
        if (e?.from === undefined) continue
        const origin = entryOrigin(e, parent)
        const claim = claims.get(origin)
        if (claim === undefined) claims.set(origin, [{ parent, e }])
        else claim.push({ parent, e })
      }
      for (const claim of claims.values()) {
        if (claim.length < 2) continue
        const best = claim.reduce((x, y) => (entryOutranks(y.e, x.e) ? y : x))
        for (const { parent } of claim) {
          if (parent === best.parent) continue
          w.list(parent, (list, entries) => {
            const i = entries.findIndex(x => x.b === b)
            if (i >= 0) list.delete(i, 1)
          })
          out.lists.add(parent)
        }
      }
    }
    w.commit()
    return out
  }

  /**
   * The first block of `inserted` that stands under itself, its loop broken:
   * the latest move on it goes back to the parent it came from, at the end
   * of its list, where that parent stands outside the loop; else to
   * `fallback`: Home, or a shared node itself. One loop a call, since the
   * next is read from the index the applier writes.
   */
  loops(inserted: ReadonlySet<string>): DocumentNames {
    const out = noNames()
    for (const b of inserted) {
      const above = new Set(this.above.all(b) as string[])
      if (!above.has(b)) continue
      // The loop: the blocks b stands under that stand under b.
      const members = new Set([b, ...[...above].filter(a => a !== b && (this.above.all(a) as string[]).includes(b))])
      const w = new Writes(this.store)
      const edges: Array<{ child: string; parent: string; e: DocumentEntry }> = []
      for (const child of members) {
        for (const parent of this.parents.all(child) as string[]) {
          if (!members.has(parent)) continue
          const e = w.list(parent, (_, entries) => entries.find(x => x.b === child))
          if (e !== undefined) edges.push({ child, parent, e })
        }
      }
      if (edges.length === 0) continue
      edges.sort((x, y) => (entryOutranks(x.e, y.e) ? -1 : entryOutranks(y.e, x.e) ? 1 : x.child < y.child ? -1 : 1))
      const back = (edge: (typeof edges)[number]): string | null => {
        const to = edge.e.from
        if (to === undefined || to === '' || this.live.get(to) === undefined || to === edge.child) return null
        return members.has(to) || (this.above.all(to) as string[]).includes(edge.child) ? null : to
      }
      const pick = edges.find(edge => back(edge) !== null) ?? present(edges[0])
      const to = back(pick) ?? this.fallback
      w.list(pick.parent, (list, entries) => {
        const i = entries.findIndex(x => x.b === pick.child)
        if (i >= 0) list.delete(i, 1)
      })
      const placed = (this.parents.all(pick.child) as string[]).includes(to)
      if (!placed) {
        const origin = entryOrigin(pick.e, pick.parent)
        const entry: DocumentEntry = { b: pick.child, ...(pick.e.r === 1 ? { r: 1 as const } : {}), from: pick.parent }
        if (origin !== pick.parent) entry.o = origin
        entry.t = this.now()
        entry.p = this.device
        const list = present(listOf(w.doc(to), to, true))
        try {
          list.push(entry as unknown as Loro.Value)
        } finally {
          list.free()
        }
        out.inserted.add(pick.child)
      }
      w.commit()
      out.lists.add(pick.parent)
      out.lists.add(to)
      return out
    }
    return out
  }
}
