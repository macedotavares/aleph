// A page as it was at a version, with what that version changed marked (H2,
// docs/plans/history.md, "Marks").
//
// The view shows the version's text, read into a scratch index, so every row
// draws through the outline's one row. A row the version removed is not in
// its text: it is put back, from the version before, where it was, under a
// ghost id (`ghost-<id>`, each id in its subtree), so it loads as rows of its
// own beside whatever still holds the real node, and the view draws it
// struck through. Marks are keyed by placement, `parent>child`, and by block.

import { GHOST_PREFIX, type VersionMarks } from '@aleph/shared'
import { FILE_ROOT, scanSections } from './sections.js'
import { parseSolePlacementHeading } from './links.js'

interface Heading {
  line: number
  level: number
  /** Its own id, from its drawer. */
  id: string | null
  /** A bare link line's node. */
  target: string | null
  /** The id its children go under: its own, or its parent's for a link or an id-less heading. */
  under: string
  /** The id of the block it is placed under. */
  parent: string
  /** One past its subtree's last line. */
  end: number
}

const DRAWER_ID = /^(\s*:ID:\s+)(\S+)(\s*)$/iu
const PLANNING = /^(CLOSED|SCHEDULED|DEADLINE): /u

function headingLevel(line: string): number {
  if (line.charCodeAt(0) !== 42) return 0
  let n = 0
  while (line.charCodeAt(n) === 42) n++
  return n === line.length || line.charCodeAt(n) === 32 ? n : 0
}

function drawerId(lines: string[], from: number): string | null {
  let i = from
  if (i < lines.length && PLANNING.test(lines[i]!.trimStart())) i++
  if (i >= lines.length || lines[i]!.trim() !== ':PROPERTIES:') return null
  for (i++; i < lines.length; i++) {
    const t = lines[i]!
    if (t.trim() === ':END:' || headingLevel(t) > 0) return null
    const m = DRAWER_ID.exec(t)
    if (m) return m[2]!
  }
  return null
}

function readHeadings(lines: string[]): Heading[] {
  const out: Heading[] = []
  const stack: Heading[] = []
  for (let i = 0; i < lines.length; i++) {
    const level = headingLevel(lines[i]!)
    if (level === 0) continue
    while (stack.length > 0 && stack[stack.length - 1]!.level >= level) stack.pop()!.end = i
    const parent = stack.length > 0 ? stack[stack.length - 1]!.under : FILE_ROOT
    const id = drawerId(lines, i + 1)
    const target = id === null ? (parseSolePlacementHeading(lines[i]!.slice(level).trimStart())?.uuid ?? null) : null
    const h: Heading = { line: i, level, id, target, under: id ?? parent, parent, end: lines.length }
    out.push(h)
    stack.push(h)
  }
  return out
}

/** The headings below the page's home heading, its own included first. */
function pageHeadings(all: Heading[], pageId: string): Heading[] {
  const home = all.find(h => h.id === pageId)
  if (home === undefined) return []
  return all.filter(h => h.line >= home.line && h.line < home.end)
}

const placed = (h: Heading) => h.id ?? h.target

/**
 * The text to load for `pageId` as it was in `current`, with the rows
 * `previous` held under the page and `current` doesn't put back as ghosts,
 * and the marks. With no previous version (the first), nothing is marked.
 */
export function versionPage(current: string, previous: string | null, pageId: string): { text: string; marks: VersionMarks } {
  const marks: VersionMarks = { added: [], changed: [], removed: [] }
  if (previous === null) return { text: current, marks }
  const cur = current.split('\n')
  const prev = previous.split('\n')
  // The empty string after a final newline is no line to insert after.
  const last = cur[cur.length - 1] === '' ? cur.length - 1 : cur.length
  const prevLast = prev[prev.length - 1] === '' ? prev.length - 1 : prev.length
  const curHeads = readHeadings(cur)
  const prevHeads = readHeadings(prev)
  const curPage = pageHeadings(curHeads, pageId)
  const prevPage = pageHeadings(prevHeads, pageId)
  if (curPage.length === 0) return { text: current, marks }

  const key = (h: Heading) => `${h.parent}>${placed(h)}`
  // The page's own heading is no placement under the page.
  const curPairs = new Set(curPage.slice(1).filter(h => placed(h) !== null).map(key))
  const prevPairs = new Set(prevPage.slice(1).filter(h => placed(h) !== null).map(key))
  for (const k of curPairs) if (!prevPairs.has(k)) marks.added.push(k)

  const curOwn = scanSections(current).byId
  const prevOwn = scanSections(previous).byId
  for (const h of curPage) {
    if (h.id === null) continue
    const before = prevOwn.get(h.id)
    if (before !== undefined && before.own !== curOwn.get(h.id)?.own) marks.changed.push(h.id)
  }

  // The removed placements, each with its subtree; one inside another comes
  // with it.
  const inserts = new Map<number, string[]>()
  let skipUntil = -1
  for (const h of prevPage.slice(1)) {
    if (h.line < skipUntil) continue
    const node = placed(h)
    if (node === null || curPairs.has(key(h))) continue
    skipUntil = h.end
    const parentHome = curHeads.find(c => c.id === h.parent && curPage.includes(c))
    if (parentHome === undefined) continue
    // After the last sibling before it that the version still holds there.
    const siblings = prevPage.filter(s => s.parent === h.parent && s.line < h.line && placed(s) !== null)
    let at = -1
    for (let i = siblings.length - 1; i >= 0 && at < 0; i--) {
      const s = siblings[i]!
      const kept = curPage.find(c => c.parent === h.parent && placed(c) === placed(s))
      if (kept !== undefined) at = kept.end
    }
    if (at < 0) {
      const firstChild = curPage.find(c => c.parent === parentHome.id && c.line > parentHome.line)
      at = firstChild?.line ?? parentHome.end
    }
    at = Math.min(at, last)
    const delta = parentHome.level + 1 - h.level
    const lines = prev.slice(h.line, Math.min(h.end, prevLast)).map(line => {
      const level = headingLevel(line)
      if (level > 0) return delta >= 0 ? '*'.repeat(delta) + line : line.slice(-delta)
      const m = DRAWER_ID.exec(line)
      return m ? `${m[1]}${GHOST_PREFIX}${m[2]}${m[3]}` : line
    })
    const ghost = h.id !== null ? `${GHOST_PREFIX}${h.id}` : node
    marks.removed.push(`${h.parent}>${ghost}`)
    const list = inserts.get(at) ?? []
    list.push(...lines)
    inserts.set(at, list)
  }

  if (inserts.size === 0) return { text: current, marks }
  const out: string[] = []
  for (let i = 0; i <= cur.length; i++) {
    const add = inserts.get(i)
    if (add !== undefined) out.push(...add)
    if (i < cur.length) out.push(cur[i]!)
  }
  return { text: out.join('\n'), marks }
}
