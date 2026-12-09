// A three-way merge of org texts by heading (LR1, docs/plans/live-reload.md,
// "Aleph holds an unsaved edit: merge by heading").
//
// Aleph holds an edit for at most a second before its save. A change made to
// the file outside Aleph in that second meets it here: `base` is the text
// Aleph last wrote, `ours` a full render of the index, `theirs` the file.
//
// Each text splits into blocks by `:ID:`. A block is its own lines (its
// heading without the stars, its drawer, its note) and its list of children.
// A heading with no id is a block too, known by its parent and its text: a
// bare placement line by the node it names, any other by its words, which
// only an edit outside Aleph writes. Per block:
//
// - its own lines changed on one side: that side's;
// - changed on both sides to the same lines: those;
// - changed on both sides differently: a conflict. Aleph's lines stay on
//   it, and the file's go beside it as a copy with a fresh id, its first
//   child saying where it came from;
// - deleted on one side and unchanged on the other: deleted;
// - deleted on one side and changed on the other: kept, as changed, so
//   nothing is lost;
// - new on either side: kept.
//
// Each list of children merges as a sequence: an insertion on either side
// is kept, two at the same place keep both, Aleph's first, and a block
// moved on one side moves. A block moved on both sides goes where Aleph
// put it.
//
// Stars are written from the merged tree's depth, so a moved block takes
// its new level.

import { DRAWER_ID, drawerId, headingLevel } from './drawer-id.js'
import { parsePlacementLine } from './links.js'
import { present } from '@aleph/shared'

const ROOT = '<file>'

interface Node {
  /** The heading line after its stars (`" text  :tag:"`), then the drawer and the body. */
  own: string[]
  /** The block's id, or null for a heading with no id. */
  id: string | null
  children: string[]
}

interface Tree {
  nodes: Map<string, Node>
  parent: Map<string, string>
  /** Whether the text ended with a newline. */
  newline: boolean
}

export interface MergeOptions {
  /** A fresh id, for the copy a conflict keeps beside Aleph's block. */
  newId: () => string
  /** The first line of a conflict's copy: where it came from. */
  conflictNote: string
}

export interface MergeResult {
  text: string
  /** The blocks changed on both sides: Aleph's lines kept, the file's beside them. */
  conflicts: string[]
}

/** The key of a heading with no id: its placement line's link, or its words, under its parent. */
function textKey(rest: string, parentKey: string): string {
  const link = parsePlacementLine(rest)
  return link !== null
    ? `place:${parentKey}:${link.isReference ? 'ref' : 'id'}:${link.uuid}`
    : `text:${parentKey}:${rest.trim()}`
}

/**
 * A second heading under a key already read (a copy an edit outside
 * Aleph made, or two headings with the same words) is a block of its own.
 */
function uniqueKey(nodes: ReadonlyMap<string, Node>, key: string): string {
  if (!nodes.has(key)) return key
  let n = 1
  while (nodes.has(`${key}#${n}`)) n++
  return `${key}#${n}`
}

function parseTree(text: string): Tree {
  const newline = text.endsWith('\n')
  const lines = text.split('\n')
  if (newline) lines.pop()
  const nodes = new Map<string, Node>()
  const parent = new Map<string, string>()
  nodes.set(ROOT, { own: [], id: null, children: [] })
  const stack: Array<{ level: number; key: string }> = []
  let cur = present(nodes.get(ROOT))
  for (let i = 0; i < lines.length; i++) {
    const line = present(lines[i])
    const level = headingLevel(line)
    if (level === 0) {
      cur.own.push(line)
      continue
    }
    while (stack.length > 0 && present(stack[stack.length - 1]).level >= level) stack.pop()
    const parentKey = stack.length > 0 ? present(stack[stack.length - 1]).key : ROOT
    const rest = line.slice(level)
    const id = drawerId(lines, i + 1)
    const key = uniqueKey(nodes, id ?? textKey(rest, parentKey))
    cur = { own: [rest], id: id !== null && key === id ? id : null, children: [] }
    nodes.set(key, cur)
    parent.set(key, parentKey)
    present(nodes.get(parentKey)).children.push(key)
    stack.push({ level, key })
  }
  return { nodes, parent, newline }
}

const same = (a: readonly string[] | undefined, b: readonly string[] | undefined): boolean =>
  a !== undefined && b !== undefined && a.length === b.length && a.every((x, i) => x === b[i])

/** Where the key at `other[i]` goes in `result`: after the nearest key before it that `result` holds, or first. */
function afterPreceding(result: readonly string[], other: readonly string[], i: number): number {
  let j = i - 1
  while (j >= 0 && !result.includes(present(other[j]))) j--
  return j < 0 ? 0 : result.indexOf(present(other[j])) + 1
}

/**
 * Three lists of unique keys merged as a sequence. The side that kept the
 * shared keys' order leads, so a reorder on the other side wins; Aleph's
 * leads when both reordered. The other side's insertions go after their
 * nearest preceding key, after Aleph's own insertions there; one that
 * ended its list ends the merged one.
 */
export function mergeSequence(base: readonly string[], ours: readonly string[], theirs: readonly string[]): string[] {
  const inB = new Set(base)
  const inO = new Set(ours)
  const inT = new Set(theirs)
  const shared = (list: readonly string[]) => list.filter((k) => inB.has(k) && inO.has(k) && inT.has(k))
  const theirsLead = same(shared(ours), shared(base)) && !same(shared(theirs), shared(base))
  const [lead, other] = theirsLead ? [theirs, ours] : [ours, theirs]
  const inLead = theirsLead ? inT : inO
  const inOther = theirsLead ? inO : inT
  // What the other side removed goes; what the lead side removed stays gone.
  const result = lead.filter((k) => !(inB.has(k) && !inOther.has(k)))
  for (let i = 0; i < other.length; i++) {
    const k = present(other[i])
    if (inB.has(k) || inLead.has(k)) continue
    // One that ended its side's list ends the merged one.
    if (!other.slice(i + 1).some((s) => result.includes(s))) {
      result.push(k)
      continue
    }
    let at = afterPreceding(result, other, i)
    // Two insertions at the same place keep both, Aleph's first.
    if (!theirsLead) while (at < result.length && !inB.has(present(result[at])) && !inOther.has(present(result[at]))) at++
    result.splice(at, 0, k)
  }
  return result
}

/** What `mergeOrg` reads and builds: the three trees, the lines each block lives on with, and the conflicts found. */
interface Merge {
  readonly b: Tree
  readonly o: Tree
  readonly t: Tree
  readonly opts: MergeOptions
  readonly conflicts: string[]
  /** Which blocks live on, with which lines. */
  readonly own: Map<string, string[]>
  /** The copy each conflicted block keeps beside it, by the block's key. */
  readonly copies: Map<string, string>
}

const isCopyKey = (key: string): boolean => key.startsWith('copy:') || key.startsWith('copy-note:')

/** The lines a block lives on with when one side or the other, or both alike, changed it; undefined when both changed it differently. */
function agreedLines(bn: Node | undefined, on: Node | undefined, tn: Node | undefined): string[] | null | undefined {
  if (on === undefined && tn === undefined) return null
  if (on === undefined) return bn !== undefined && same(present(tn).own, bn.own) ? null : present(tn).own
  if (tn === undefined) return bn !== undefined && same(on.own, bn.own) ? null : on.own
  if (same(on.own, tn.own)) return on.own
  if (bn !== undefined && same(on.own, bn.own)) return tn.own
  if (bn !== undefined && same(tn.own, bn.own)) return on.own
  return undefined
}

/** A block changed on both sides: Aleph's lines stay and the file's go beside them, as a copy with a fresh id. */
function keepConflict(m: Merge, key: string, on: Node, tn: Node): string[] {
  const id = on.id ?? tn.id
  if (id !== null && key !== ROOT) {
    m.conflicts.push(id)
    const copyId = m.opts.newId()
    const copyKey = `copy:${copyId}`
    m.own.set(copyKey, tn.own.map((line) => (DRAWER_ID.test(line) ? line.replace(id, copyId) : line)))
    m.own.set(`copy-note:${copyId}`, [` ${m.opts.conflictNote}`])
    m.copies.set(key, copyKey)
  }
  return on.own
}

/** Which blocks live on, with which lines. */
function liveLines(m: Merge): void {
  const keys = new Set([...m.o.nodes.keys(), ...m.t.nodes.keys(), ...m.b.nodes.keys()])
  for (const key of keys) {
    const on = m.o.nodes.get(key)
    const tn = m.t.nodes.get(key)
    let lines = agreedLines(m.b.nodes.get(key), on, tn)
    if (lines === undefined) lines = keepConflict(m, key, present(on), present(tn))
    if (lines !== null) m.own.set(key, lines)
  }
}

/** A block's parent: the side that moved it, Aleph's when both did. */
function movedParent(pb: string | undefined, po: string | undefined, pt: string | undefined): string | undefined {
  if (po === pt) return po
  if (po === pb) return pt ?? po
  if (pt === pb) return po ?? pt
  return po ?? pt
}

/** Where each block goes. */
function parentsOf(m: Merge): Map<string, string> {
  const parentOf = new Map<string, string>()
  for (const key of m.own.keys()) {
    if (key === ROOT || isCopyKey(key)) continue
    parentOf.set(key, movedParent(m.b.parent.get(key), m.o.parent.get(key), m.t.parent.get(key)) ?? ROOT)
  }
  return parentOf
}

/** Each list, merged, then cut to the blocks that live under it. */
function mergedChildren(m: Merge, parentOf: ReadonlyMap<string, string>): Map<string, string[]> {
  const children = new Map<string, string[]>()
  for (const key of m.own.keys()) {
    if (isCopyKey(key)) continue
    const merged = mergeSequence(
      m.b.nodes.get(key)?.children ?? [],
      m.o.nodes.get(key)?.children ?? [],
      m.t.nodes.get(key)?.children ?? [],
    )
    const list: string[] = []
    const seen = new Set<string>()
    for (const k of merged) {
      if (!m.own.has(k) || parentOf.get(k) !== key || seen.has(k)) continue
      seen.add(k)
      list.push(k)
      const copy = m.copies.get(k)
      if (copy !== undefined) list.push(copy)
    }
    children.set(key, list)
  }
  for (const copyKey of m.copies.values()) children.set(copyKey, [`copy-note:${copyKey.slice('copy:'.length)}`])
  return children
}

/**
 * A block that lost its place in every merged list (both sides moved
 * around it) goes to its parent's end, so nothing is lost.
 */
function placeLost(m: Merge, parentOf: ReadonlyMap<string, string>, children: Map<string, string[]>): void {
  const placed = new Set<string>([ROOT])
  for (const list of children.values()) for (const k of list) placed.add(k)
  for (const [key, p] of parentOf) {
    if (placed.has(key)) continue
    const side = m.o.nodes.has(key) ? m.o : m.t
    const siblings = side.nodes.get(p)?.children ?? []
    const list = children.get(p) ?? present(children.get(ROOT))
    const before = siblings.slice(0, siblings.indexOf(key)).reverse().find((s) => list.includes(s))
    list.splice(before === undefined ? list.length : list.indexOf(before) + 1, 0, key)
    placed.add(key)
  }
}

/**
 * Written from the root, each block once; one a cycle left unreached goes
 * at the end of the file.
 */
function writeMerged(own: ReadonlyMap<string, string[]>, children: ReadonlyMap<string, string[]>): string[] {
  const out: string[] = [...(own.get(ROOT) ?? [])]
  const written = new Set<string>([ROOT])
  const write = (key: string, depth: number) => {
    if (written.has(key)) return
    written.add(key)
    const lines = present(own.get(key))
    out.push('*'.repeat(depth) + present(lines[0]), ...lines.slice(1))
    for (const child of children.get(key) ?? []) write(child, depth + 1)
  }
  for (const key of children.get(ROOT) ?? []) write(key, 1)
  for (const key of own.keys()) if (!written.has(key)) write(key, 1)
  return out
}

/** Merge `ours` and `theirs`, both made from `base`. */
export function mergeOrg(base: string, ours: string, theirs: string, opts: MergeOptions): MergeResult {
  const m: Merge = {
    b: parseTree(base),
    o: parseTree(ours),
    t: parseTree(theirs),
    opts,
    conflicts: [],
    own: new Map<string, string[]>(),
    copies: new Map<string, string>(),
  }
  liveLines(m)
  const parentOf = parentsOf(m)
  const children = mergedChildren(m, parentOf)
  placeLost(m, parentOf, children)
  const out = writeMerged(m.own, children)
  const newline = m.o.newline || m.t.newline
  return { text: out.join('\n') + (newline ? '\n' : ''), conflicts: m.conflicts }
}
