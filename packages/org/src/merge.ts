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
// only an edit outside Aleph writes. Such a heading that Aleph has read and
// given an id its save hasn't written yet is one block on all three sides:
// Aleph's text names it by that id, and it takes the base's key, by its
// parent and its words, one to one; the files' lines of it are read as the
// save would write them, so the id and the times count as no edit (backlog
// #2085). Per block:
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

import { DRAWER_ID, PLANNING, drawerId, headingLevel } from './drawer-id.js'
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
  /** Every id the text's drawers hold. */
  ids: Set<string>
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

/** The key a heading with an id takes in place of its id, or null for its id (`namedSince`). */
type KeyOf = (id: string, rest: string, parentKey: string, nodes: ReadonlyMap<string, Node>) => string | null

/** A heading's key and node: under the key `keyOf` gives in place of its id, or its id, or its words. */
function headingNode(nodes: Map<string, Node>, at: { id: string | null; rest: string; parentKey: string }, keyOf?: KeyOf): [string, Node] {
  const { id, rest, parentKey } = at
  const given = id !== null && keyOf !== undefined ? keyOf(id, rest, parentKey, nodes) : null
  const key = given ?? uniqueKey(nodes, id ?? textKey(rest, parentKey))
  return [key, { own: [rest], id: id !== null && (key === id || given !== null) ? id : null, children: [] }]
}

function parseTree(text: string, keyOf?: KeyOf): Tree {
  const newline = text.endsWith('\n')
  const lines = text.split('\n')
  if (newline) lines.pop()
  const nodes = new Map<string, Node>()
  const parent = new Map<string, string>()
  const ids = new Set<string>()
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
    if (id !== null) ids.add(id)
    const [key, node] = headingNode(nodes, { id, rest, parentKey }, keyOf)
    cur = node
    nodes.set(key, cur)
    parent.set(key, parentKey)
    present(nodes.get(parentKey)).children.push(key)
    stack.push({ level, key })
  }
  return { nodes, parent, ids, newline }
}

/** A heading's words, as a pairing compares them: its line after the stars, with each run of spaces read as one. */
const words = (rest: string): string => rest.trim().replace(/\s+/gu, ' ')

/**
 * Aleph's names for the headings the files name by their words (backlog
 * #2085). A heading typed in another app has no id; Aleph gives it one as
 * it reads the file, and until a save writes that id Aleph's text names the
 * heading by it while the base and the file still name it by its words. So
 * a heading of Aleph's takes the base's key when its id is in neither the
 * base nor the file, and the base holds under the same parent a heading
 * with no id and the same words that Aleph's text holds under no key of its
 * own. Two such headings pair in order. A pairing is one to one, so it never
 * joins two rows: a heading of Aleph's that pairs with none stays new.
 */
function namedSince(b: Tree, t: Tree): KeyOf {
  /** Each parent's headings with no id in the base, by their words, and how many of each are paired. */
  const byParent = new Map<string, Map<string, { keys: string[]; next: number }>>()
  const unnamed = (parentKey: string) => {
    let byWords = byParent.get(parentKey)
    if (byWords !== undefined) return byWords
    byWords = new Map()
    for (const key of b.nodes.get(parentKey)?.children ?? []) {
      // A placement line is known by the node it links, and a heading with an id by its id.
      if (!key.startsWith('text:') || b.nodes.get(key)?.id !== null) continue
      const w = words(present(b.nodes.get(key)?.own[0]))
      const run = byWords.get(w)
      if (run === undefined) byWords.set(w, { keys: [key], next: 0 })
      else run.keys.push(key)
    }
    byParent.set(parentKey, byWords)
    return byWords
  }
  return (id, rest, parentKey, nodes) => {
    if (b.ids.has(id) || t.ids.has(id)) return null
    const run = unnamed(parentKey).get(words(rest))
    while (run !== undefined && run.next < run.keys.length) {
      const key = present(run.keys[run.next++])
      if (!nodes.has(key)) return key
    }
    return null
  }
}

/** The drawer keys Aleph writes on every heading it names: its id and its times. */
const UPKEEP = /^\s*:(ID|CREATED|UPDATED):/iu
const upkeepKey = (line: string): string | undefined => UPKEEP.exec(line)?.[1]?.toUpperCase()

/** The id and time lines of Aleph's lines of a heading that `lines` lacks. */
function upkeepLacked(lines: readonly string[], named: readonly string[]): string[] {
  const open = named.findIndex((line) => line.trim() === ':PROPERTIES:')
  const end = named.findIndex((line, i) => i > open && line.trim() === ':END:')
  if (open < 0 || end < 0) return []
  const held = new Set(lines.map(upkeepKey))
  return named.slice(open + 1, end).filter((line) => upkeepKey(line) !== undefined && !held.has(upkeepKey(line)))
}

/**
 * A heading's lines from the files as Aleph's save would write them: its
 * line in Aleph's spacing when the words are Aleph's, and in its drawer the
 * id and times of Aleph's lines of it (`named`), after a planning line.
 */
function asSaved(lines: readonly string[], named: readonly string[]): string[] {
  const out = [...lines]
  if (words(present(out[0])) === words(present(named[0]))) out[0] = present(named[0])
  const upkeep = upkeepLacked(out, named)
  if (upkeep.length === 0) return out
  const at = PLANNING.test((out[1] ?? '').trimStart()) ? 2 : 1
  if ((out[at] ?? '').trim() === ':PROPERTIES:') out.splice(at + 1, 0, ...upkeep)
  else out.splice(at, 0, ':PROPERTIES:', ...upkeep, ':END:')
  return out
}

/**
 * Each heading Aleph named since the base, on the files' two sides, as
 * Aleph's save would write it: the merge then reads the id and times as no
 * edit, and writes them with whichever side's lines it keeps.
 */
function liftNamed(b: Tree, o: Tree, t: Tree): void {
  for (const [key, node] of o.nodes) {
    if (node.id === null || key === node.id) continue
    const bn = present(b.nodes.get(key))
    const tn = t.nodes.get(key)
    if (tn !== undefined) tn.own = asSaved(tn.own, node.own)
    bn.own = asSaved(bn.own, node.own)
  }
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
  const b = parseTree(base)
  const t = parseTree(theirs)
  const o = parseTree(ours, namedSince(b, t))
  liftNamed(b, o, t)
  const m: Merge = {
    b,
    o,
    t,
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
