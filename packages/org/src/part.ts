// A changed file read in part (EA15b part 4, docs/plans/ea15-the-budgets.md).
//
// A reload compares the text Aleph last wrote to a file with the text it
// finds there. Both are cut by heading (`scanHeadings`, the writer's cut) and
// walked together from the file's top: a heading that both hold under the
// same parent, with the same text below it, is left out of both, with
// everything under it. What stays is each heading on the way to something
// that differs, and under a heading whose children are no longer the same
// blocks in the same order, every child, by its own lines at least. The two
// shorter texts load as the whole ones do, heading for heading (the parser
// reads a heading from its own lines alone), so the reload reads them with
// the load's walks and writes what differs.
//
// A heading kept with children left out is `ajar`: the reload holds each to
// be one heading under one parent in both texts, and writes no list of
// theirs; where that fails it reads the file whole.

import { scanHeadings, type Headings } from './cut.js'

export interface PartRead {
  /** The text Aleph last wrote, and the text found, each cut down to what differs between them. */
  before: string
  after: string
  /** The headings kept with children left out, by block. */
  ajar: string[]
  /** The node the file's top names in its drawer, null with none, and whether the top's own headings are left out where alike. */
  top: string | null
  topAjar: boolean
  /** How many headings each text holds, and how many its part keeps. */
  headings: { before: number; after: number }
  kept: { before: number; after: number }
}

interface Cut {
  text: string
  h: Headings
  /** Where each heading's subtree ends, and the first heading at or after it. */
  ends: number[]
  next: number[]
  /** Each heading's children, and the file's top-level headings. */
  kids: number[][]
  top: number[]
}

function cut(text: string): Cut {
  const h = scanHeadings(text)
  const n = h.starts.length
  const ends = new Array<number>(n)
  const next = new Array<number>(n)
  const kids: number[][] = new Array<number[]>(n)
  const top: number[] = []
  const open: number[] = []
  for (let i = 0; i < n; i++) {
    kids[i] = EMPTY
    while (open.length > 0 && h.levels[open[open.length - 1]!]! >= h.levels[i]!) {
      const j = open.pop()!
      ends[j] = h.starts[i]!
      next[j] = i
    }
    if (open.length === 0) top.push(i)
    else {
      const up = open[open.length - 1]!
      if (kids[up] === EMPTY) kids[up] = [i]
      else kids[up]!.push(i)
    }
    open.push(i)
  }
  for (const j of open) {
    ends[j] = text.length
    next[j] = n
  }
  return { text, h, ends, next, kids, top }
}

const EMPTY: number[] = []
const SKIP = 0
const OWN = 1
const WHOLE = 2

/** `c` with the headings marked `SKIP` left out, each with what is under it; one marked `OWN` keeps its own lines. */
function emit(c: Cut, mark: Uint8Array): { text: string; kept: number } {
  const { text, h, ends, next } = c
  const n = h.starts.length
  const parts: string[] = [text.slice(0, n === 0 ? text.length : h.starts[0])]
  let kept = 0
  let i = 0
  while (i < n) {
    const m = mark[i]
    if (m === WHOLE) {
      parts.push(text.slice(h.starts[i], ends[i]))
      kept += next[i]! - i
      i = next[i]!
    } else if (m === OWN) {
      parts.push(text.slice(h.starts[i], i + 1 < n ? Math.min(h.starts[i + 1]!, ends[i]!) : ends[i]))
      kept++
      i++
    } else i = next[i]!
  }
  return { text: parts.join(''), kept }
}

/**
 * `before` and `after`, one file as Aleph last wrote it and as found, each
 * cut down to the headings that differ between them and the ones above
 * those.
 */
export function readInPart(before: string, after: string): PartRead {
  const B = cut(before)
  const A = cut(after)
  const markB = new Uint8Array(B.h.starts.length)
  const markA = new Uint8Array(A.h.starts.length)
  const ajar: string[] = []
  let topAjar = false
  const key = (c: Cut, i: number): string | null => {
    const id = c.h.ids[i]
    return id === null || id === undefined ? null : (c.h.full[i] ? 'h' : 'l') + id
  }
  const same = (b: number, a: number): boolean => {
    const length = B.ends[b]! - B.h.starts[b]!
    if (length !== A.ends[a]! - A.h.starts[a]!) return false
    return B.text.slice(B.h.starts[b], B.ends[b]) === A.text.slice(A.h.starts[a], A.ends[a])
  }
  // The pairs still to walk: two headings of one block, or the two tops.
  const walk: Array<[kb: number[], ka: number[], parent: string | null]> = [[B.top, A.top, null]]
  while (walk.length > 0) {
    const [kb, ka, parent] = walk.pop()!
    // The same blocks in the same order, each keyed once: only the ones that differ stay.
    let alike = kb.length === ka.length
    if (alike) {
      const seen = new Set<string>()
      for (let k = 0; k < kb.length; k++) {
        const x = key(B, kb[k]!)
        if (x === null || x !== key(A, ka[k]!) || seen.has(x) || B.h.levels[kb[k]!] !== A.h.levels[ka[k]!]) {
          alike = false
          break
        }
        seen.add(x)
      }
    }
    if (alike) {
      if (parent !== null && kb.length > 0) ajar.push(parent)
      if (parent === null && kb.length > 0) topAjar = true
      for (let k = 0; k < kb.length; k++) {
        const b = kb[k]!
        const a = ka[k]!
        if (same(b, a)) continue
        if (!B.h.full[b]) {
          markB[b] = WHOLE
          markA[a] = WHOLE
          continue
        }
        markB[b] = OWN
        markA[a] = OWN
        walk.push([B.kids[b]!, A.kids[a]!, B.h.ids[b]!])
      }
      continue
    }
    // Otherwise every child stays: one both hold in full, once each, by its
    // own lines, and walked when what is under it differs; any other whole.
    const count = (c: Cut, list: number[]): Map<string, number> => {
      const out = new Map<string, number>()
      for (const i of list) {
        const x = key(c, i)
        if (x !== null) out.set(x, out.has(x) ? -1 : i)
      }
      return out
    }
    const inB = count(B, kb)
    const inA = count(A, ka)
    const paired = new Set<number>()
    for (const b of kb) {
      const x = key(B, b)
      const a = x !== null && B.h.full[b] && inB.get(x) === b ? (inA.get(x) ?? -1) : -1
      if (a < 0 || B.h.levels[b] !== A.h.levels[a]) {
        markB[b] = WHOLE
        continue
      }
      paired.add(a)
      markB[b] = OWN
      markA[a] = OWN
      if (same(b, a)) {
        if (B.kids[b]!.length > 0) ajar.push(B.h.ids[b]!)
      } else walk.push([B.kids[b]!, A.kids[a]!, B.h.ids[b]!])
    }
    for (const a of ka) if (!paired.has(a)) markA[a] = WHOLE
  }
  const b = emit(B, markB)
  const a = emit(A, markA)
  return {
    before: b.text,
    after: a.text,
    ajar,
    top: /^:ID: (\S+)$/mu.exec(before.slice(0, B.h.starts.length === 0 ? before.length : B.h.starts[0]))?.[1] ?? null,
    topAjar,
    headings: { before: B.h.starts.length, after: A.h.starts.length },
    kept: { before: b.kept, after: a.kept },
  }
}
