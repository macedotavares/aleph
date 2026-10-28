// What a version of the file changed, block by block (H1,
// docs/plans/history.md, "Which blocks changed").
//
// A line scan of org text by `:ID:`: each block's own lines (its heading
// without the stars, its drawer, its note or code), its children in order,
// and the parents of each of its places. Comparing two scans names the
// blocks whose own lines or child list changed, and the pages above them.
// It reads any text, Aleph's or one edited outside it, so the history can
// say what an outside edit touched too.
//
// Stars are left out of own lines: a move changes the two parents' child
// lists, and leaves the moved block's own lines alone.

import { parseSolePlacementHeading } from './links.js'

/** The parent of a top-level heading. */
export const FILE_ROOT = '<file>'

export interface Section {
  /** The heading's text, the drawer and the body, stars left out. */
  own: string
  /** The blocks placed under it, in order: its own headings and bare link lines. */
  children: string[]
}

export interface Sections {
  byId: Map<string, Section>
  /** Each block's parents, one per place: its home heading and every link line. */
  places: Map<string, string[]>
}

const DRAWER_ID = /^\s*:ID:\s+(\S+)\s*$/iu
const PLANNING = /^(CLOSED|SCHEDULED|DEADLINE): /u

/** A heading's level, or 0 for a line that isn't one. */
function headingLevel(line: string): number {
  if (line.charCodeAt(0) !== 42 /* * */) return 0
  let n = 0
  while (line.charCodeAt(n) === 42) n++
  return n === line.length || line.charCodeAt(n) === 32 ? n : 0
}

/** The `:ID:` in the drawer that opens a heading's body at `from`, if any. */
function drawerId(lines: string[], from: number): string | null {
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

function pushTo(map: Map<string, string[]>, key: string, value: string): void {
  const list = map.get(key)
  if (list === undefined) map.set(key, [value])
  else list.push(value)
}

export function scanSections(text: string): Sections {
  const byId = new Map<string, Section>()
  const places = new Map<string, string[]>()
  const childrenOf = new Map<string, string[]>()
  const lines = text.split('\n')
  // The text's last newline ends its last line: no line follows it, so
  // what is appended after the last heading leaves that heading as it was.
  if (lines[lines.length - 1] === '') lines.pop()
  // The open headings above the line: their level and the id their children
  // go under. A heading with no id passes its children to its own parent.
  const stack: Array<{ level: number; id: string }> = []
  let cur: { id: string; lines: string[] } | null = null
  const close = () => {
    if (cur !== null && !byId.has(cur.id)) byId.set(cur.id, { own: cur.lines.join('\n'), children: [] })
    cur = null
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    const level = headingLevel(line)
    if (level === 0) {
      if (cur !== null) cur.lines.push(line)
      continue
    }
    close()
    while (stack.length > 0 && stack[stack.length - 1]!.level >= level) stack.pop()
    const parent = stack.length > 0 ? stack[stack.length - 1]!.id : FILE_ROOT
    const rest = line.slice(level).trimStart()
    const id = drawerId(lines, i + 1)
    if (id !== null) {
      pushTo(childrenOf, parent, id)
      pushTo(places, id, parent)
      // A second heading with an id already read is a copy the next load
      // gives a fresh id (CLAUDE.md, rule 3): its lines count as the parent's.
      if (!byId.has(id)) cur = { id, lines: [rest] }
      stack.push({ level, id })
      continue
    }
    const link = parseSolePlacementHeading(rest)
    if (link !== null) {
      pushTo(childrenOf, parent, link.uuid)
      pushTo(places, link.uuid, parent)
      stack.push({ level, id: parent })
      continue
    }
    // A heading with no id, which only an edit outside Aleph writes: its
    // text is in its parent's child list, so changing it changes the parent.
    pushTo(childrenOf, parent, `text:${rest}`)
    stack.push({ level, id: parent })
  }
  close()

  for (const [id, list] of childrenOf) {
    const section = byId.get(id)
    if (section !== undefined) section.children = list
  }
  // The file's own top level is a parent too.
  const top = childrenOf.get(FILE_ROOT)
  if (top !== undefined) byId.set(FILE_ROOT, { own: '', children: top })
  return { byId, places }
}

/**
 * One of the folder's files (EA12a, ./folder.ts) scanned as `scanSections`
 * scans the one text: the node its top's drawer names (`node`) owns the
 * top's lines and the file's level-1 headings. A file with no such drawer, a
 * Library month, gives its headings to `parent`.
 */
export function scanFile(text: string, parent: string): { sections: Sections; node: string } {
  const at = text.search(/^\*+(?: |[^\S\n]*$)/mu)
  const top = at === -1 ? text : text.slice(0, at)
  const body = at === -1 ? '' : text.slice(at)
  const drawer = /^:PROPERTIES:\n(?:.*\n)*?\s*:ID:\s+(\S+)\s*\n/mu.exec(top)
  const node = drawer?.[1] ?? parent
  const scan = scanSections(body)
  const kids = scan.byId.get(FILE_ROOT)?.children ?? []
  scan.byId.delete(FILE_ROOT)
  scan.byId.set(node, { own: drawer === null ? '' : top, children: kids })
  for (const [id, parents] of scan.places) scan.places.set(id, parents.map(p => (p === FILE_ROOT ? node : p)))
  return { sections: scan, node }
}

export interface Changes {
  /** Blocks whose own lines or child list changed, or that came or went. */
  blocks: Set<string>
  /** Every block above a changed one, along each of its places, before and after. */
  pages: Set<string>
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

/** What changed from `before` to `after`. */
export function changedSections(before: Sections, after: Sections): Changes {
  const blocks = new Set<string>()
  for (const [id, s] of after.byId) {
    const old = before.byId.get(id)
    if (old === undefined || old.own !== s.own || !sameList(old.children, s.children)) blocks.add(id)
  }
  for (const id of before.byId.keys()) if (!after.byId.has(id)) blocks.add(id)
  blocks.delete(FILE_ROOT)

  const pages = new Set<string>()
  // One walk per text: a block moved since has other parents in each.
  const climb = (scan: Sections) => {
    const seen = new Set<string>()
    const queue: string[] = []
    for (const id of blocks) queue.push(...(scan.places.get(id) ?? []))
    while (queue.length > 0) {
      const id = queue.pop()!
      if (id === FILE_ROOT || seen.has(id)) continue
      seen.add(id)
      pages.add(id)
      for (const p of scan.places.get(id) ?? []) queue.push(p)
    }
  }
  climb(before)
  climb(after)
  return { blocks, pages }
}
