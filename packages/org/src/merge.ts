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

import { parseSolePlacementHeading } from './links.js'

const ROOT = '<file>'
const DRAWER_ID = /^\s*:ID:\s+(\S+)\s*$/iu
const PLANNING = /^(CLOSED|SCHEDULED|DEADLINE): /u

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

/** A heading's level, or 0 for a line that isn't one. */
function headingLevel(line: string): number {
  if (line.charCodeAt(0) !== 42 /* * */) return 0
  let n = 0
  while (line.charCodeAt(n) === 42) n++
  return n === line.length || line.charCodeAt(n) === 32 ? n : 0
}

/** The `:ID:` in the drawer that opens a heading's body at `from`, if any. */
function drawerId(lines: readonly string[], from: number): string | null {
  let i = from
  if (i < lines.length && PLANNING.test(lines[i]!.trimStart())) i++
  if (i >= lines.length || lines[i]!.trim() !== ':PROPERTIES:') return null
  for (i++; i < lines.length; i++) {
    const t = lines[i]!
    if (t.trim() === ':END:' || headingLevel(t) > 0) return null
    const m = DRAWER_ID.exec(t)
    if (m) return m[1]!
  }
  return null
}

function parseTree(text: string): Tree {
  const newline = text.endsWith('\n')
  const lines = text.split('\n')
  if (newline) lines.pop()
  const nodes = new Map<string, Node>()
  const parent = new Map<string, string>()
  nodes.set(ROOT, { own: [], id: null, children: [] })
  const stack: Array<{ level: number; key: string }> = []
  let cur = nodes.get(ROOT)!
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    const level = headingLevel(line)
    if (level === 0) {
      cur.own.push(line)
      continue
    }
    while (stack.length > 0 && stack[stack.length - 1]!.level >= level) stack.pop()
    const parentKey = stack.length > 0 ? stack[stack.length - 1]!.key : ROOT
    const rest = line.slice(level)
    const id = drawerId(lines, i + 1)
    let key: string
    if (id !== null) key = id
    else {
      const link = parseSolePlacementHeading(rest)
      key = link !== null
        ? `place:${parentKey}:${link.isReference ? 'ref' : 'id'}:${link.uuid}`
        : `text:${parentKey}:${rest.trim()}`
    }
    // A second heading under a key already read (a copy an edit outside
    // Aleph made, or two headings with the same words) is a block of its own.
    if (nodes.has(key)) {
      let n = 1
      while (nodes.has(`${key}#${n}`)) n++
      key = `${key}#${n}`
    }
    cur = { own: [rest], id: id !== null && key === id ? id : null, children: [] }
    nodes.set(key, cur)
    parent.set(key, parentKey)
    nodes.get(parentKey)!.children.push(key)
    stack.push({ level, key })
  }
  return { nodes, parent, newline }
}

const same = (a: readonly string[] | undefined, b: readonly string[] | undefined): boolean =>
  a !== undefined && b !== undefined && a.length === b.length && a.every((x, i) => x === b[i])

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
    const k = other[i]!
    if (inB.has(k) || inLead.has(k)) continue
    // One that ended its side's list ends the merged one.
    if (!other.slice(i + 1).some((s) => result.includes(s))) {
      result.push(k)
      continue
    }
    let j = i - 1
    while (j >= 0 && !result.includes(other[j]!)) j--
    let at = j < 0 ? 0 : result.indexOf(other[j]!) + 1
    // Two insertions at the same place keep both, Aleph's first.
    if (!theirsLead) while (at < result.length && !inB.has(result[at]!) && !inOther.has(result[at]!)) at++
    result.splice(at, 0, k)
  }
  return result
}

/** Merge `ours` and `theirs`, both made from `base`. */
export function mergeOrg(base: string, ours: string, theirs: string, opts: MergeOptions): MergeResult {
  const b = parseTree(base)
  const o = parseTree(ours)
  const t = parseTree(theirs)
  const conflicts: string[] = []

  // Which blocks live on, with which lines.
  const own = new Map<string, string[]>()
  const keys = new Set([...o.nodes.keys(), ...t.nodes.keys(), ...b.nodes.keys()])
  /** The copy each conflicted block keeps beside it, by the block's key. */
  const copies = new Map<string, string>()
  for (const key of keys) {
    const bn = b.nodes.get(key)
    const on = o.nodes.get(key)
    const tn = t.nodes.get(key)
    let lines: string[] | null
    if (on === undefined && tn === undefined) lines = null
    else if (on === undefined) lines = bn !== undefined && same(tn!.own, bn.own) ? null : tn!.own
    else if (tn === undefined) lines = bn !== undefined && same(on.own, bn.own) ? null : on.own
    else if (same(on.own, tn.own)) lines = on.own
    else if (bn !== undefined && same(on.own, bn.own)) lines = tn.own
    else if (bn !== undefined && same(tn.own, bn.own)) lines = on.own
    else {
      lines = on.own
      const id = on.id ?? tn.id
      if (id !== null && key !== ROOT) {
        conflicts.push(id)
        const copyId = opts.newId()
        const copyKey = `copy:${copyId}`
        own.set(copyKey, tn.own.map((line) => (DRAWER_ID.test(line) ? line.replace(id, copyId) : line)))
        own.set(`copy-note:${copyId}`, [` ${opts.conflictNote}`])
        copies.set(key, copyKey)
      }
    }
    if (lines !== null) own.set(key, lines)
  }

  // Where each block goes: the side that moved it, Aleph's when both did.
  const parentOf = new Map<string, string>()
  for (const key of own.keys()) {
    if (key === ROOT || key.startsWith('copy:') || key.startsWith('copy-note:')) continue
    const pb = b.parent.get(key)
    const po = o.parent.get(key)
    const pt = t.parent.get(key)
    let p: string | undefined
    if (po === pt) p = po
    else if (po === pb) p = pt ?? po
    else if (pt === pb) p = po ?? pt
    else p = po ?? pt
    parentOf.set(key, p ?? ROOT)
  }

  // Each list, merged, then cut to the blocks that live under it.
  const children = new Map<string, string[]>()
  for (const key of own.keys()) {
    if (key.startsWith('copy:') || key.startsWith('copy-note:')) continue
    const merged = mergeSequence(
      b.nodes.get(key)?.children ?? [],
      o.nodes.get(key)?.children ?? [],
      t.nodes.get(key)?.children ?? [],
    )
    const list: string[] = []
    const seen = new Set<string>()
    for (const k of merged) {
      if (!own.has(k) || parentOf.get(k) !== key || seen.has(k)) continue
      seen.add(k)
      list.push(k)
      const copy = copies.get(k)
      if (copy !== undefined) list.push(copy)
    }
    children.set(key, list)
  }
  for (const copyKey of copies.values()) children.set(copyKey, [`copy-note:${copyKey.slice('copy:'.length)}`])
  // A block that lost its place in every merged list (both sides moved
  // around it) goes to its parent's end, so nothing is lost.
  const placed = new Set<string>([ROOT])
  for (const list of children.values()) for (const k of list) placed.add(k)
  for (const [key, p] of parentOf) {
    if (placed.has(key)) continue
    const side = o.nodes.has(key) ? o : t
    const siblings = side.nodes.get(p)?.children ?? []
    const list = children.get(p) ?? children.get(ROOT)!
    const before = siblings.slice(0, siblings.indexOf(key)).reverse().find((s) => list.includes(s))
    list.splice(before === undefined ? list.length : list.indexOf(before) + 1, 0, key)
    placed.add(key)
  }

  // Written from the root, each block once; one a cycle left unreached goes
  // at the end of the file.
  const out: string[] = [...(own.get(ROOT) ?? [])]
  const written = new Set<string>([ROOT])
  const write = (key: string, depth: number) => {
    if (written.has(key)) return
    written.add(key)
    const lines = own.get(key)!
    out.push('*'.repeat(depth) + lines[0]!, ...lines.slice(1))
    for (const child of children.get(key) ?? []) write(child, depth + 1)
  }
  for (const key of children.get(ROOT) ?? []) write(key, 1)
  for (const key of own.keys()) if (!written.has(key)) write(key, 1)
  const newline = o.newline || t.newline
  return { text: out.join('\n') + (newline ? '\n' : ''), conflicts }
}
