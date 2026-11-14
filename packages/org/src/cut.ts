// A file's text cut by heading (EA15b, docs/plans/ea15-the-budgets.md, part 1).
//
// Each heading's subtree, its own lines and every heading under it, is a range
// of the text, keyed by its block and the parent it is written under, as the
// serializer's walk keys a placement: a level-1 heading's parent is the node
// the file is named for (the Library, for a Library month). A save renders
// the headings its writes reached and takes every other subtree from the text
// the last save wrote (`serializeFiles`' `subtrees`): a subtree is the same
// text wherever it sits, its stars aside.
//
// Only the writer's own text is cut. There, every line that reads as a
// heading is one: a note's, a code block's and a quote's lines take Org's
// comma escape. A heading the cut can't key (no `:ID:`, no link) keys nothing,
// and neither do the headings under it; two headings with one key are
// neither taken.

import type { SubtreeCache } from './serialize-types.js'

const STAR = 42
const SPACE = 32
const NEWLINE = 10
const WHITE = /\s/u

const PLANNING = /^(?:CLOSED|SCHEDULED|DEADLINE): /u
/**
 * A placement line's link, its id: the writer gives a heading with no
 * drawer nothing but the link (`renderLinkLine`), whose label may hold a `]`.
 */
const LINK_LINE = /^ \[\[(?:id|ref):([^\]]+)\]/u

/** The stars of every heading moved down `delta` levels, made once per depth. */
const DEEPER = /^(?=\*+(?: |[^\S\n]*$))/gmu
const shallower = new Map<number, RegExp>()

/** `text`'s headings moved `delta` levels: down when positive, up when negative. */
export function restar(text: string, delta: number): string {
  if (delta === 0) return text
  if (delta > 0) return text.replace(DEEPER, '*'.repeat(delta))
  let up = shallower.get(-delta)
  if (up === undefined) shallower.set(-delta, (up = new RegExp(`^\\*{${-delta}}(?=\\*+(?: |[^\\S\\n]*$))`, 'gmu')))
  return text.replace(up, '')
}

/**
 * Whether the line at `at` is a heading, as the parser reads one: stars, then
 * a space, or nothing but space to the line's end. Returns its stars, or 0.
 */
function starsAt(text: string, at: number): number {
  let n = 0
  while (text.charCodeAt(at + n) === STAR) n++
  if (n === 0) return 0
  if (text.charCodeAt(at + n) === SPACE) return n
  for (let i = at + n; i < text.length; i++) {
    if (text.charCodeAt(i) === NEWLINE) return n
    if (!WHITE.test(text[i]!)) return 0
  }
  return n
}

/** The line starting at `at`, without its newline. */
function lineAt(text: string, at: number): { line: string; next: number } {
  const end = text.indexOf('\n', at)
  return end === -1 ? { line: text.slice(at), next: text.length } : { line: text.slice(at, end), next: end + 1 }
}

export class HeadingCut implements SubtreeCache {
  /** Each heading's first character, in the text's order. */
  private readonly starts: number[] = []
  /** Where each heading's subtree ends: the next heading at its level or above, or the text's end. */
  private readonly ends: number[] = []
  private readonly levels: number[] = []
  /** The heading each sits under, by its place in these lists; -1 at the file's top. */
  private readonly ups: number[] = []
  /** Each heading's block; null for one the cut can't key. */
  private readonly ids: Array<string | null> = []
  /** Whether each heading writes its block in full: a drawer, where a placement line has none. */
  private readonly full: boolean[] = []
  /** The headings of each block. */
  private readonly byBlock = new Map<string, number | number[]>()
  /** The headings whose subtrees a write changed. */
  private readonly dropped: Uint8Array

  /**
   * `text` as the writer wrote it, its level-1 headings under `node`: the
   * file's node, or the Library for a Library month.
   */
  constructor(
    readonly text: string,
    private readonly node: string,
  ) {
    const open: number[] = []
    let at = starsAt(text, 0) > 0 ? 0 : this.nextHeading(0)
    while (at !== -1) {
      const n = starsAt(text, at)
      while (open.length > 0 && this.levels[open[open.length - 1]!]! >= n) this.ends[open.pop()!] = at
      const index = this.starts.length
      const { line, next } = lineAt(text, at)
      const { id, full } = this.keyOf(line.slice(n), next)
      this.starts.push(at)
      this.ends.push(text.length)
      this.levels.push(n)
      this.ups.push(open.length === 0 ? -1 : open[open.length - 1]!)
      this.ids.push(id)
      this.full.push(full)
      if (id !== null) {
        const known = this.byBlock.get(id)
        if (known === undefined) this.byBlock.set(id, index)
        else if (typeof known === 'number') this.byBlock.set(id, [known, index])
        else known.push(index)
      }
      open.push(index)
      at = this.nextHeading(next)
    }
    this.dropped = new Uint8Array(this.starts.length)
  }

  /** How many headings the text holds. */
  get headings(): number {
    return this.starts.length
  }

  /** Whether the text writes `id` in full: a heading with its drawer, where a placement line writes its link. */
  carries(id: string): boolean {
    const at = this.byBlock.get(id)
    if (at === undefined) return false
    return typeof at === 'number' ? this.full[at]! : at.some(i => this.full[i])
  }

  /**
   * Drop every subtree of `id`, and every subtree holding one: the headings
   * above it, whose text holds its. The walk renders them again from the
   * index and takes what lies under them that stands.
   */
  drop(id: string): void {
    const at = this.byBlock.get(id)
    if (at === undefined) return
    for (const start of typeof at === 'number' ? [at] : at) {
      for (let i = start; i !== -1 && this.dropped[i] === 0; i = this.ups[i]!) this.dropped[i] = 1
    }
  }

  /** Drop every subtree: the file renders whole. */
  dropAll(): void {
    this.dropped.fill(1)
  }

  /** Whether the subtree of `blockId` under `parentId` stands. */
  holds(blockId: string, parentId: string): boolean {
    return this.find(blockId, parentId) !== -1
  }

  get(blockId: string, parentId: string, level: number): string | undefined {
    const i = this.find(blockId, parentId)
    if (i === -1) return undefined
    return restar(this.text.slice(this.starts[i], this.ends[i]), level - this.levels[i]!)
  }

  /** The one standing heading of `blockId` under `parentId`; -1 with none, or with two. */
  private find(blockId: string, parentId: string): number {
    const at = this.byBlock.get(blockId)
    if (at === undefined) return -1
    if (typeof at === 'number') return this.dropped[at] === 0 && this.parentOf(at) === parentId ? at : -1
    let found = -1
    for (const i of at) {
      if (this.dropped[i] !== 0 || this.parentOf(i) !== parentId) continue
      if (found !== -1) return -1
      found = i
    }
    return found
  }

  private parentOf(i: number): string | null {
    const up = this.ups[i]!
    return up === -1 ? this.node : this.ids[up]!
  }

  /**
   * A heading's block, from its drawer's `:ID:` (after a planning line, when
   * it has one), or a placement line's link; null for neither. `text` is the
   * heading line after its stars, `next` where the line after it starts.
   */
  private keyOf(text: string, next: number): { id: string | null; full: boolean } {
    let { line, next: after } = lineAt(this.text, next)
    if (PLANNING.test(line)) ({ line, next: after } = lineAt(this.text, after))
    if (line === ':PROPERTIES:') {
      const id = lineAt(this.text, after).line
      return id.startsWith(':ID: ') ? { id: id.slice(5), full: true } : { id: null, full: true }
    }
    const link = LINK_LINE.exec(text)
    return { id: link === null ? null : link[1]!, full: false }
  }

  /** The next line from `from` on that is a heading; -1 with none. */
  private nextHeading(from: number): number {
    let at = from === 0 ? -1 : from - 1
    for (;;) {
      at = this.text.indexOf('\n*', at)
      if (at === -1) return -1
      at++
      if (starsAt(this.text, at) > 0) return at
    }
  }
}
