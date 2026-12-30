// A document's child lists as the translator writes them (EA7, EA13; D1 of
// docs/plans/shared-node.md): a list set to a target by the fewest moves,
// inserts and deletes, the stretch where a list and its target differ, a
// moved block's stamp, and the entries a list keeps while their block waits.
// The workspace's document and every shared node's write their lists with
// these, through the one translator (`translator.ts`).

import { present, type DocumentEntry } from '@aleph/shared'
import type { Loro } from './loro.js'

/**
 * The index's entries for a list, `target`, with the entries of the
 * document's list `cur` whose block `waits` for an import to bring it
 * (#111, `Applied.awaited`): each after the entry it follows in `cur`, or
 * first. The index writes such a list without them, so an edit to it would
 * otherwise take them out of the document on every computer. A shared node
 * keeps the entries its member's index can't hold the same way
 * (`../sharing/translate.ts`).
 */
export function withWaiting(cur: readonly DocumentEntry[], target: readonly DocumentEntry[], waits: (b: string) => boolean): DocumentEntry[] {
  const out = [...target]
  const has = new Set(out.map((e) => e.b))
  cur.forEach((e, i) => {
    if (has.has(e.b) || !waits(e.b)) return
    let at = 0
    for (let j = i - 1; j >= 0; j--) {
      const k = out.findIndex((o) => o.b === present(cur[j]).b)
      if (k !== -1) {
        at = k + 1
        break
      }
    }
    out.splice(at, 0, e)
    has.add(e.b)
  })
  return out
}

/**
 * What a moved block's new entry says (EA7, Moves): the parent it left, the
 * place it continues where that is another (`o`, EA13b), when, and by which
 * device. The workspace's lists and a shared node's stamp a move alike
 * (`../sharing/translate.ts`), so `entryOutranks` ranks both the same way.
 */
export function movedEntry(from: { parent: string; origin: string }, stamp: { t: number; p: string }): Partial<DocumentEntry> {
  return from.origin === from.parent ? { from: from.parent, ...stamp } : { from: from.parent, o: from.origin, ...stamp }
}

/**
 * How many entries stand at a list's slots, summed over the slots before
 * one in a logarithmic number of steps (a Fenwick tree). `setList` asks it
 * where an entry stands now: before, it searched the list from its start
 * for every entry, which cost a page of 100,000 rows some 30 s of the main
 * process at each Enter (backlog #1955, E46).
 */
class SlotCounts {
  private readonly tree: Int32Array
  constructor(size: number) {
    this.tree = new Int32Array(size + 1)
  }
  add(slot: number, by: number): void {
    for (let i = slot + 1; i < this.tree.length; i += i & -i) this.tree[i] = (this.tree[i] ?? 0) + by
  }
  /** The entries standing at the slots before `slot`. */
  before(slot: number): number {
    let sum = 0
    for (let i = slot; i > 0; i -= i & -i) sum += this.tree[i] ?? 0
    return sum
  }
}

/**
 * A movable list set to `target`, in order, by the fewest deletes, inserts
 * and moves. A new entry takes what `moved` gives it: where it came from.
 * With `start`, `had` and `target` are a stretch of the list from there
 * (`stretchOf`), and the list's entries around it stay where they are.
 *
 * The walk keeps the entries placed so far at the list's front, each new
 * one just after the one before it (`prev`), and leaves every entry not yet
 * placed where it stood, in its order. So an entry's index now is the count
 * of entries at the slots before its own, where slot 0 holds the entries
 * placed before the walk kept any where it stood, and slot `o + 1` the entry
 * that stood at `o`, with the entries placed after it once it was kept.
 *
 * `had` is the list as it stands, when the caller read it already or kept
 * it (`KeptLists`). The answer is `target` as written, each entry as the
 * list now holds it: with what `moved` gave it, or the stamps it kept.
 */
export function setList(
  list: Loro.LoroMovableList,
  target: readonly DocumentEntry[],
  moved: (b: string) => Partial<DocumentEntry> | null,
  had: readonly DocumentEntry[] = list.toArray() as unknown as DocumentEntry[],
  start = 0,
): DocumentEntry[] {
  const want = new Set(target.map((e) => e.b))
  const all = had
  for (let i = all.length - 1; i >= 0; i--) if (!want.has(present(all[i]).b)) list.delete(start + i, 1)
  const cur = all.filter((e) => want.has(e.b))
  // Where each block first stood; a block twice in the list is found at its first, as a search from the start finds it.
  const stood = new Map<string, number>()
  cur.forEach((e, o) => {
    if (!stood.has(e.b)) stood.set(e.b, o)
  })
  const counts = new SlotCounts(cur.length + 1)
  for (let o = 0; o < cur.length; o++) counts.add(o + 1, 1)
  // A reference's mark set where it changed.
  const mark = (o: number, at: number, r: 1 | undefined) => {
    if ((present(cur[o]).r ?? 0) === (r ?? 0)) return
    const entry: DocumentEntry = { ...present(cur[o]) }
    if (r === 1) entry.r = 1
    else delete entry.r
    list.set(start + at, entry as unknown as Loro.Value)
    cur[o] = entry
  }
  let prev = -1
  let slot = 0
  const out: DocumentEntry[] = []
  for (const e of target) {
    const o = stood.get(e.b)
    if (o === undefined) {
      const entry: DocumentEntry = { ...e, ...moved(e.b) }
      list.insert(start + prev + 1, entry as unknown as Loro.Value)
      counts.add(slot, 1)
      prev++
      out.push(entry)
      continue
    }
    stood.delete(e.b)
    const j = counts.before(o + 1)
    if (j > prev) {
      mark(o, j, e.r)
      prev = j
      slot = o + 1
    } else {
      // Before the previous entry: moved down to just after it.
      list.move(start + j, start + prev)
      counts.add(o + 1, -1)
      counts.add(slot, 1)
      mark(o, prev, e.r)
    }
    out.push(present(cur[o]))
  }
  return out
}

/** Where a list and its target differ: from `start`, the list's `had` set to `target`, with `after` entries past it alike in both. */
export interface Stretch {
  start: number
  had: readonly DocumentEntry[]
  target: readonly DocumentEntry[]
  after: number
}

/** Two entries alike: the same block, marked a reference or not alike. */
const alike = (x: DocumentEntry, y: DocumentEntry): boolean => x.b === y.b && (x.r ?? 0) === (y.r ?? 0)

/**
 * The stretch where a list and its target differ, both holding each block
 * once (backlog #1978): the entries before it and after it are alike in
 * both. The whole walk leaves those where they stand and writes nothing for
 * them, and no block of the stretch stands outside it in either, so
 * `setList` given the stretch alone writes the whole walk's operations, in
 * its order (`set-list.test.ts`). A list that holds a block twice has no
 * such stretch: a block there can stand both inside and outside it.
 *
 * `basis`, when given, is the copy of the index's list `had` was written
 * from, which holds `had`'s blocks entry by entry. The copy keeps each entry
 * it didn't change as the same object, so an entry of the target that is the
 * copy's own there is alike with no compare of its block: a page of 100,000
 * rows compared by their blocks cost about 5 ms a write.
 */
export function stretchOf(had: readonly DocumentEntry[], target: readonly DocumentEntry[], basis: readonly DocumentEntry[] | null = null): Stretch {
  const same = (i: number, j: number) => (basis !== null && basis[i] === target[j]) || alike(present(had[i]), present(target[j]))
  const most = Math.min(had.length, target.length)
  let start = 0
  while (start < most && same(start, start)) start++
  let after = 0
  while (after < most - start && same(had.length - 1 - after, target.length - 1 - after)) after++
  return { start, had: had.slice(start, had.length - after), target: target.slice(start, target.length - after), after }
}

/** The movable list of `parent` in its bucket; made only when it will hold entries. */
export function listOf(doc: Loro.LoroDoc, parent: string, make: boolean): Loro.LoroMovableList | undefined {
  const lists = doc.getMap('lists')
  try {
    const had = lists.get(parent) as Loro.LoroMovableList | undefined
    if (had !== undefined || !make) return had
    return lists.ensureMergeableMovableList(parent)
  } finally {
    lists.free()
  }
}
