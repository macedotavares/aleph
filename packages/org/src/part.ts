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
//
// With `window` (EA15b part 4c), a list whose children differ leaves out the
// alike children at its start and its end, but for the one nearest what
// differs on each side: its parent is `windowed`, and the list is written
// between those two neighbours. With `keep`, every heading of an id asked
// for is kept by its own lines with each heading above it, and one that
// falls in a window's left-out run widens the window to reach it. A file
// that didn't change, read for the headings asked of it, is cut once: its
// two parts are one.
//
// With `open` (EA15b part 4d), a heading asked for comes with its rows:
// every child of it stays, by its own lines at least, so its list is there
// in full, and it is neither ajar nor windowed.
//
// With `topSpans` (EA15b part 4d), the file's top list is part of a list
// that spans files (a Library month's pages): a heading kept in its
// window's left-out run stays alone, the window as it was, since such a
// list is written between two neighbours whatever the files hold between
// them.

import { fileTopNode, scanHeadings, type Headings } from './cut.js'
import { present } from '@aleph/shared'

export interface PartRead {
  /** The text Aleph last wrote, and the text found, each cut down to what differs between them. */
  before: string
  after: string
  /** The headings kept with children left out, by block. */
  ajar: string[]
  /** The node the file's top names (`fileTopNode`), null with none, and whether the top's own headings are left out where alike. */
  top: string | null
  topAjar: boolean
  /** How many headings each text holds, and how many its part keeps. */
  headings: { before: number; after: number }
  kept: { before: number; after: number }
  /** The headings whose list is read by its window, by block, and whether the file's top list is: none unless `window` is asked for. */
  windowed: string[]
  topWindowed: boolean
}

export interface PartOptions {
  /** Read a list that differs by its window: its alike start and end left out, but for a neighbour on each side. */
  window?: boolean
  /** The ids to keep: each heading of one by its own lines, with the headings above it. */
  keep?: ReadonlySet<string>
  /** The ids to keep with their rows: each heading of one as `keep` keeps it, and every child of it by its own lines at least, so its list is there in full. The node the file's top names opens the file's top list. */
  open?: ReadonlySet<string>
  /** The file's top list is part of one that spans files (a Library month's pages): a heading kept in its window's left-out run stays alone, and the window as it was. */
  topSpans?: boolean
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
  /** Each heading's Properties outlines, by where their lines stand: its own lines, wherever they are. */
  outlines: Map<number, Array<[number, number]>>
  /** The headings whose Properties outline holds a heading asked for: a value written in full, or a row under one. */
  asked: number[]
}

/**
 * Whether the heading at `at` is a node's Properties outline: a drawer that
 * says `:KIND: properties` (docs/plans/fields-as-rows.md).
 */
function isPropertiesNode(text: string, at: number): boolean {
  const line = text.indexOf('\n', at)
  if (line === -1 || !text.startsWith(':PROPERTIES:\n', line + 1)) return false
  const end = text.indexOf('\n:END:', line)
  const kind = text.indexOf('\n:KIND: properties\n', line)
  return kind !== -1 && (end === -1 || kind < end)
}

/**
 * The headings of `text` with each Properties outline left out, its lines
 * its holder's own wherever they stand (`outlines`, by the holder's index):
 * a value is read with its holder's other values, and a part never holds
 * some of a node's values (docs/plans/fields-as-rows.md). One with no
 * heading above it stays a heading. A heading of an outline whose id is in
 * `keep` is its holder's to keep (`asked`).
 */
function headingsOf(
  text: string,
  keep: ReadonlySet<string> | null,
): { h: Headings; outlines: Map<number, Array<[number, number]>>; ends: number[] | null; asked: number[] } {
  const h = scanHeadings(text)
  const outlines = new Map<number, Array<[number, number]>>()
  const asked: number[] = []
  const n = h.starts.length
  const isOutline = (i: number) => h.full[i] && h.ids[i] === null && isPropertiesNode(text, present(h.starts[i]))
  let i = 0
  while (i < n && !isOutline(i)) i++
  if (i === n) return { h, outlines, ends: null, asked }
  // Where each heading's subtree ends among all the headings, a Properties
  // outline included: one after a child ends that child's subtree.
  const endOf = new Array<number>(n).fill(text.length)
  const open: number[] = []
  for (let k = 0; k < n; k++) {
    while (open.length > 0 && present(h.levels[present(open[open.length - 1])]) >= present(h.levels[k])) endOf[present(open.pop())] = present(h.starts[k])
    open.push(k)
  }
  const ends: number[] = []
  const out: Headings = { starts: [], levels: [], ids: [], full: [] }
  i = 0
  while (i < n) {
    const level = present(h.levels[i])
    if (isOutline(i)) {
      let holder = out.levels.length - 1
      while (holder >= 0 && present(out.levels[holder]) >= level) holder--
      if (holder >= 0 && out.levels[holder] === level - 1) {
        const from = present(h.starts[i])
        i++
        let named = false
        while (i < n && present(h.levels[i]) > level) {
          const id = h.ids[i]
          if (keep !== null && !named && typeof id === 'string' && keep.has(id)) named = true
          i++
        }
        if (named && asked[asked.length - 1] !== holder) asked.push(holder)
        const to = i < n ? present(h.starts[i]) : text.length
        const list = outlines.get(holder)
        if (list === undefined) outlines.set(holder, [[from, to]])
        else list.push([from, to])
        continue
      }
    }
    out.starts.push(present(h.starts[i]))
    ends.push(present(endOf[i]))
    out.levels.push(level)
    out.ids.push(h.ids[i] ?? null)
    out.full.push(present(h.full[i]))
    i++
  }
  return { h: out, outlines, ends, asked }
}

function cut(text: string, keep: ReadonlySet<string> | null): Cut {
  const { h, outlines, ends: subtreeEnds, asked } = headingsOf(text, keep)
  const n = h.starts.length
  const ends = new Array<number>(n)
  const next = new Array<number>(n)
  const kids: number[][] = new Array<number[]>(n)
  const top: number[] = []
  const open: number[] = []
  for (let i = 0; i < n; i++) {
    kids[i] = EMPTY
    while (open.length > 0 && present(h.levels[present(open[open.length - 1])]) >= present(h.levels[i])) {
      const j = present(open.pop())
      ends[j] = present(h.starts[i])
      next[j] = i
    }
    if (open.length === 0) top.push(i)
    else {
      const up = present(open[open.length - 1])
      if (kids[up] === EMPTY) kids[up] = [i]
      else present(kids[up]).push(i)
    }
    open.push(i)
  }
  for (const j of open) {
    ends[j] = text.length
    next[j] = n
  }
  // With Properties outlines left out, a subtree ends where the file's own
  // headings end it.
  if (subtreeEnds !== null) for (let j = 0; j < n; j++) ends[j] = present(subtreeEnds[j])
  return { text, h, ends, next, kids, top, outlines, asked }
}

const EMPTY: number[] = []
const SKIP = 0
const OWN = 1
const WHOLE = 2

/** `c` with the headings marked `SKIP` left out, each with what is under it; one marked `OWN` keeps its own lines. */
function emit(c: Cut, mark: Uint8Array): { text: string; kept: number } {
  const { text, h, ends, next } = c
  const n = h.starts.length
  // Each part kept, by where it stands in the text: a Properties outline
  // written after a child goes after that child, as written, so a child kept
  // whole that sits deeper than the outline reads as no value of it.
  const parts: Array<[at: number, part: string]> = [[0, text.slice(0, n === 0 ? text.length : h.starts[0])]]
  let kept = 0
  let i = 0
  while (i < n) {
    const m = mark[i]
    if (m === WHOLE) {
      parts.push([present(h.starts[i]), text.slice(h.starts[i], ends[i])])
      kept += present(next[i]) - i
      i = present(next[i])
    } else if (m === OWN) {
      const own = i + 1 < n ? Math.min(present(h.starts[i + 1]), present(ends[i])) : present(ends[i])
      parts.push([present(h.starts[i]), text.slice(h.starts[i], own)])
      // Its Properties outlines written after a child: its own lines too.
      for (const [from, to] of c.outlines.get(i) ?? []) if (from >= own) parts.push([from, text.slice(from, to)])
      kept++
      i++
    } else i = present(next[i])
  }
  parts.sort((x, y) => x[0] - y[0])
  return { text: parts.map(p => p[1]).join(''), kept }
}

/** A list read by its window: each text's children, and how many of them both leave out at the start and at the end. */
interface Window {
  kb: number[]
  ka: number[]
  lo: number
  hi: number
  /** The file's top list. */
  top: boolean
}

/** The key a heading takes in its list: its block, in full or as a link line. Null with none. */
function key(c: Cut, i: number): string | null {
  const id = c.h.ids[i]
  return id === null || id === undefined ? null : (c.h.full[i] ? 'h' : 'l') + id
}

/** Where `list` holds each key: the heading's index, or -1 for a key it holds twice. */
function count(c: Cut, list: number[]): Map<string, number> {
  const out = new Map<string, number>()
  for (const i of list) {
    const x = key(c, i)
    if (x !== null) out.set(x, out.has(x) ? -1 : i)
  }
  return out
}

/** Whether every heading of `list` has a key, and no two the same one. */
function keyedOnce(c: Cut, list: number[]): boolean {
  const seen = new Set<string>()
  for (const i of list) {
    const x = key(c, i)
    if (x === null || seen.has(x)) return false
    seen.add(x)
  }
  return true
}

/** Whether every heading of `list` names a block, and no two the same one, as a heading or as a link line. */
function placedOnce(c: Cut, list: number[]): boolean {
  const seen = new Set<string>()
  for (const i of list) {
    const id = c.h.ids[i]
    if (id === null || id === undefined || seen.has(id)) return false
    seen.add(id)
  }
  return true
}

/**
 * Keeps every heading of `c` whose id is in `keep`, and each heading above
 * it, where the walk left it out: by its own lines, as the walk keeps a
 * heading both texts hold. What the walk never keeps so stays as the walk
 * keeps it: a link line whole, and in a list where a key repeats or a child
 * has none, every child, since a load reads such a list by all of it.
 * `plain` holds the lists known to key each child once, and `made` takes
 * each heading kept by its own lines.
 */
function keepAsked(c: Cut, mark: Uint8Array, keep: ReadonlySet<string>, plain: Set<number[]>, made: number[]): void {
  const n = c.h.starts.length
  const up = new Int32Array(n).fill(-1)
  for (let i = 0; i < n; i++) for (const k of present(c.kids[i])) up[k] = i
  const chain: number[] = []
  const reach = (i: number): void => {
    // The way up to a heading kept already, or to the top.
    chain.length = 0
    let j = i
    while (j !== -1 && mark[j] === SKIP) {
      chain.push(j)
      j = present(up[j])
    }
    // Under a heading kept whole, it is kept.
    if (j !== -1 && mark[j] === WHOLE) return
    for (let k = chain.length - 1; k >= 0; k--) {
      const at = present(chain[k])
      const list = up[at] === -1 ? c.top : present(c.kids[present(up[at])])
      if (plain.has(list) || keyedOnce(c, list)) {
        plain.add(list)
        if (c.h.full[at]) {
          mark[at] = OWN
          made.push(at)
        } else mark[at] = WHOLE
      } else {
        const keyed = count(c, list)
        for (const x of list) {
          if (mark[x] !== SKIP) continue
          const y = key(c, x)
          if (y !== null && c.h.full[x] && keyed.get(y) === x) {
            mark[x] = OWN
            made.push(x)
          } else mark[x] = WHOLE
        }
      }
      if (mark[at] === WHOLE) return
    }
  }
  for (let i = 0; i < n; i++) {
    const id = c.h.ids[i]
    if (id !== null && id !== undefined && keep.has(id)) reach(i)
  }
  for (const i of c.asked) reach(i)
}

/**
 * `before` and `after`, one file as Aleph last wrote it and as found, each
 * cut down to the headings that differ between them and the ones above
 * those. With `opts.window`, a list that differs is read by its window; with
 * `opts.keep`, the headings of those ids are kept as well.
 */
export function readInPart(before: string, after: string, opts: PartOptions = {}): PartRead {
  const open = opts.open !== undefined && opts.open.size > 0 ? opts.open : null
  const asked = new Set([...(opts.keep ?? []), ...(opts.open ?? [])])
  const keep = asked.size > 0 ? asked : null
  // One text on both sides, an unchanged file read for the headings asked
  // of it: cut once and marked once. The walk marks the two sides alike
  // there, heading for heading, so one cut and one set of marks stand for
  // both.
  const one = before === after
  const B = cut(before, keep)
  const A = one ? B : cut(after, keep)
  const markB = new Uint8Array(B.h.starts.length)
  const markA = one ? markB : new Uint8Array(A.h.starts.length)
  const ajar: string[] = []
  let topAjar = false
  const windowed: string[] = []
  let topWindowed = false
  const windows: Window[] = []
  /** The lists the walk found to key each child once: one read alike, or by its window. */
  const plain = new Set<number[]>()
  const same = (b: number, a: number): boolean => {
    if (one && b === a) return true
    const length = present(B.ends[b]) - present(B.h.starts[b])
    if (length !== present(A.ends[a]) - present(A.h.starts[a])) return false
    return B.text.slice(B.h.starts[b], B.ends[b]) === A.text.slice(A.h.starts[a], A.ends[a])
  }
  /** One child of each text, alike: one key, one level, the same text under it. */
  const alikeAt = (b: number, a: number): boolean => {
    const id = B.h.ids[b]
    return id !== null && id !== undefined && id === A.h.ids[a] && B.h.full[b] === A.h.full[a] && B.h.levels[b] === A.h.levels[a] && same(b, a)
  }
  // The pairs still to walk: two headings of one block, or the two tops.
  const walk: Array<[kb: number[], ka: number[], parent: string | null]> = [[B.top, A.top, null]]
  while (walk.length > 0) {
    const [allB, allA, parent] = present(walk.pop())
    let kb = allB
    let ka = allA
    // The same blocks in the same order, each keyed once: only the ones that differ stay.
    let alike = kb.length === ka.length
    if (alike) {
      const seen = new Set<string>()
      for (let k = 0; k < kb.length; k++) {
        const x = key(B, present(kb[k]))
        if (x === null || x !== key(A, present(ka[k])) || seen.has(x) || B.h.levels[present(kb[k])] !== A.h.levels[present(ka[k])]) {
          alike = false
          break
        }
        seen.add(x)
      }
    }
    if (alike) {
      if (keep !== null) plain.add(kb).add(ka)
      if (parent !== null && kb.length > 0) ajar.push(parent)
      if (parent === null && kb.length > 0) topAjar = true
      for (let k = 0; k < kb.length; k++) {
        const b = present(kb[k])
        const a = present(ka[k])
        if (same(b, a)) continue
        if (!B.h.full[b]) {
          markB[b] = WHOLE
          markA[a] = WHOLE
          continue
        }
        markB[b] = OWN
        markA[a] = OWN
        walk.push([present(B.kids[b]), present(A.kids[a]), B.h.ids[b] ?? null])
      }
      continue
    }
    // The window: the alike children at the start and at the end are left
    // out, but for the nearest one on each side, the neighbours the list is
    // written between. None where a block is in the list twice, as a heading
    // or as a link line, or a child names none, in either text: a load keeps
    // a block's last place in a list, and a window could hold another.
    if (opts.window === true) {
      const most = Math.min(kb.length, ka.length)
      let p = 0
      while (p < most && alikeAt(present(kb[p]), present(ka[p]))) p++
      let q = 0
      while (q < most - p && alikeAt(present(kb[kb.length - 1 - q]), present(ka[ka.length - 1 - q]))) q++
      const lo = Math.max(0, p - 1)
      const hi = Math.max(0, q - 1)
      if (lo + hi > 0 && placedOnce(B, kb) && placedOnce(A, ka)) {
        windows.push({ kb, ka, lo, hi, top: parent === null })
        if (keep !== null) plain.add(kb).add(ka)
        if (parent === null) topWindowed = true
        else windowed.push(parent)
        kb = kb.slice(lo, kb.length - hi)
        ka = ka.slice(lo, ka.length - hi)
      }
    }
    // Otherwise every child stays: one both hold in full, once each, by its
    // own lines, and walked when what is under it differs; any other whole.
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
        const id = B.h.ids[b]
        if (typeof id === 'string' && present(B.kids[b]).length > 0) ajar.push(id)
      } else walk.push([present(B.kids[b]), present(A.kids[a]), B.h.ids[b] ?? null])
    }
    for (const a of ka) if (!paired.has(a)) markA[a] = WHOLE
  }
  if (keep !== null) {
    const madeB: number[] = []
    const madeA: number[] = []
    keepAsked(B, markB, keep, plain, madeB)
    keepAsked(A, markA, keep, plain, madeA)
    // A heading kept in a window's left-out run widens the window to it, in
    // both texts: the children between stay, each by its own lines, so the
    // window is one run and its neighbours are the list's.
    const stay = (c: Cut, mark: Uint8Array, made: number[], i: number): void => {
      if (mark[i] !== SKIP) return
      if (c.h.full[i]) {
        mark[i] = OWN
        made.push(i)
      } else mark[i] = WHOLE
    }
    for (const { kb, ka, lo, hi, top } of windows) {
      // A top list that spans files: a heading kept in its left-out run stays alone.
      if (top && opts.topSpans === true) continue
      let k = 0
      while (k < lo && markB[present(kb[k])] === SKIP && markA[present(ka[k])] === SKIP) k++
      for (; k < lo; k++) {
        stay(B, markB, madeB, present(kb[k]))
        stay(A, markA, madeA, present(ka[k]))
      }
      let t = 0
      while (t < hi && markB[present(kb[kb.length - 1 - t])] === SKIP && markA[present(ka[ka.length - 1 - t])] === SKIP) t++
      for (; t < hi; t++) {
        stay(B, markB, madeB, present(kb[kb.length - 1 - t]))
        stay(A, markA, madeA, present(ka[ka.length - 1 - t]))
      }
    }
    // Each heading kept so with a child left out is ajar, once. The top's
    // own are left out only where its list read alike, which the walk said,
    // or by its window.
    const named = new Set(ajar)
    for (const [c, mark, made] of [[B, markB, madeB], [A, markA, madeA]] as const) {
      for (const i of made) {
        const id = c.h.ids[i]
        if (typeof id !== 'string' || named.has(id) || !present(c.kids[i]).some(k => mark[k] === SKIP)) continue
        named.add(id)
        ajar.push(id)
      }
    }
  }
  // A heading asked for with its rows: every child of it stays, by its own
  // lines at least, in both texts, so its list is there in full. It is then
  // no heading held ajar, and its list no window; a child kept so with
  // children of its own left out is ajar.
  const top = fileTopNode(before.slice(0, B.h.starts.length === 0 ? before.length : B.h.starts[0]))
  if (open !== null) {
    const full = new Set<string>()
    let topFull = false
    const named = new Set(ajar)
    const sides = one ? ([[B, markB]] as const) : ([[B, markB], [A, markA]] as const)
    for (const [c, mark] of sides) {
      const openList = (list: number[]): void => {
        for (const k of list) {
          if (mark[k] !== SKIP) continue
          if (!c.h.full[k]) {
            mark[k] = WHOLE
            continue
          }
          mark[k] = OWN
          const id = c.h.ids[k]
          if (id !== null && id !== undefined && present(c.kids[k]).length > 0 && !named.has(id)) {
            named.add(id)
            ajar.push(id)
          }
        }
      }
      if (top !== null && open.has(top)) {
        openList(c.top)
        topFull = true
      }
      for (let i = 0; i < c.h.starts.length; i++) {
        const id = c.h.ids[i]
        if (id === null || id === undefined || !open.has(id) || !c.h.full[i] || mark[i] !== OWN) continue
        openList(present(c.kids[i]))
        full.add(id)
      }
    }
    if (full.size > 0) {
      for (let k = ajar.length - 1; k >= 0; k--) if (full.has(present(ajar[k]))) ajar.splice(k, 1)
      for (let k = windowed.length - 1; k >= 0; k--) if (full.has(present(windowed[k]))) windowed.splice(k, 1)
    }
    if (topFull) {
      topAjar = false
      topWindowed = false
    }
  }
  const b = emit(B, markB)
  const a = one ? b : emit(A, markA)
  return {
    before: b.text,
    after: a.text,
    ajar,
    top,
    topAjar,
    headings: { before: B.h.starts.length, after: A.h.starts.length },
    kept: { before: b.kept, after: a.kept },
    windowed,
    topWindowed,
  }
}
