// A child list set in the document by the fewest deletes, inserts and moves (`setList`, backlog #1955):
// the same operations as a search of the list from its start for every entry made, in the same order, so
// a merge reads them as it did, and a long list set in time that grows with its length.

import { describe, expect, it } from 'vitest'
import { present, type DocumentEntry } from '@aleph/shared'
import { loro, type Loro } from './loro.js'
import { setList } from './translator.js'

/** The walk as it stood before #1955: each entry searched for from the list's start. */
function setListBySearch(list: Loro.LoroMovableList, target: readonly DocumentEntry[], moved: (b: string) => Partial<DocumentEntry> | null): void {
  const want = new Set(target.map((e) => e.b))
  const cur = entries(list)
  for (let i = cur.length - 1; i >= 0; i--) {
    if (!want.has(present(cur[i]).b)) {
      list.delete(i, 1)
      cur.splice(i, 1)
    }
  }
  const mark = (at: number, r: 1 | undefined) => {
    if ((present(cur[at]).r ?? 0) === (r ?? 0)) return
    const entry: DocumentEntry = { ...present(cur[at]) }
    if (r === 1) entry.r = 1
    else delete entry.r
    list.set(at, value(entry))
    cur[at] = entry
  }
  let prev = -1
  for (const e of target) {
    const j = cur.findIndex((c) => c.b === e.b)
    if (j === -1) {
      const entry: DocumentEntry = { ...e, ...moved(e.b) }
      list.insert(prev + 1, value(entry))
      cur.splice(prev + 1, 0, entry)
      prev++
      continue
    }
    if (j > prev) {
      mark(j, e.r)
      prev = j
      continue
    }
    list.move(j, prev)
    const [moving] = cur.splice(j, 1)
    cur.splice(prev, 0, present(moving))
    mark(prev, e.r)
  }
}

type SetList = (list: Loro.LoroMovableList, target: readonly DocumentEntry[], moved: (b: string) => Partial<DocumentEntry> | null) => unknown

/** An entry as the list holds it, and back. */
const value = (e: DocumentEntry): Loro.Value => ({ ...e })
const entries = (list: Loro.LoroMovableList): DocumentEntry[] => list.toArray().map((v) => v as DocumentEntry)

/** A document whose list holds `start`, written by one peer, and the bytes of what `set` then wrote. */
function written(start: readonly DocumentEntry[], target: readonly DocumentEntry[], set: SetList): { update: Uint8Array; after: DocumentEntry[] } {
  const doc = new loro.LoroDoc()
  doc.setPeerId(7n)
  const list = doc.getMap('lists').ensureMergeableMovableList('parent')
  start.forEach((e, i) => {
    list.insert(i, value(e))
  })
  doc.commit()
  const from = doc.oplogVersion()
  set(list, target, (b) => (b.startsWith('n') ? { from: 'elsewhere' } : null))
  doc.commit()
  const update = doc.export({ mode: 'update', from })
  const after = entries(list)
  list.free()
  from.free()
  doc.free()
  return { update, after }
}

/** A small seeded random source, so a failing case repeats. */
function random(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const entry = (b: string, r: boolean): DocumentEntry => (r ? { b, r: 1 } : { b })

describe('setList', () => {
  it('writes the operations the search from the start wrote, in their order, for lists shuffled, cut, grown and marked', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const rnd = random(seed)
      const size = Math.floor(rnd() * 24)
      const start = Array.from({ length: size }, (_, i) => entry(`b${i}`, rnd() < 0.2))
      // A block twice in the document's list, as a merge of two computers can leave it.
      if (size > 3 && rnd() < 0.2) start.splice(Math.floor(rnd() * size), 0, { ...present(start[1]) })
      const kept = start.filter(() => rnd() < 0.8).map((e) => entry(e.b, rnd() < 0.2))
      const unique = [...new Map(kept.map((e) => [e.b, e])).values()]
      for (let i = unique.length - 1; i > 0; i--) {
        if (rnd() < 0.3) {
          const j = Math.floor(rnd() * (i + 1))
          ;[unique[i], unique[j]] = [present(unique[j]), present(unique[i])]
        }
      }
      const added = Math.floor(rnd() * 4)
      for (let k = 0; k < added; k++) unique.splice(Math.floor(rnd() * (unique.length + 1)), 0, entry(`n${seed}-${k}`, rnd() < 0.2))
      const before = written(start, unique, setListBySearch)
      const now = written(start, unique, setList)
      expect(now.after, `seed ${seed}`).toEqual(before.after)
      expect(Buffer.from(now.update).equals(Buffer.from(before.update)), `seed ${seed}`).toBe(true)
    }
  })

  it('sets the list to its target, with what a new entry was moved from', () => {
    const { after } = written([entry('b0', false), entry('b1', false), entry('b2', true)], [entry('b2', false), entry('n1', false), entry('b0', true)], setList)
    expect(after).toEqual([{ b: 'b2' }, { b: 'n1', from: 'elsewhere' }, { b: 'b0', r: 1 }])
  })

  it('sets a page of 100,000 rows with a row made under its third in under 2 s (backlog #1955)', () => {
    const rows = Array.from({ length: 100_000 }, (_, i) => entry(`b${i}`, false))
    const target = [...rows.slice(0, 3), entry('n-made', false), ...rows.slice(3)]
    const doc = new loro.LoroDoc()
    doc.setPeerId(7n)
    const list = doc.getMap('lists').ensureMergeableMovableList('parent')
    rows.forEach((e, i) => {
      list.insert(i, value(e))
    })
    doc.commit()
    const t = performance.now()
    setList(list, target, () => null)
    const ms = performance.now() - t
    // The search from the start took 97 s here on 2026-12-24; the walk by counts well under a second.
    expect(ms).toBeLessThan(2_000)
    expect(list.length).toBe(100_001)
    expect(entries(list)[3]?.b).toBe('n-made')
    list.free()
    doc.free()
  })
})
