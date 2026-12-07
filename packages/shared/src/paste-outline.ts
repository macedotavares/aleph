import { present } from './present'
// A paste of text from outside Aleph, read for its rows
// (docs/plans/rows-on-the-clipboard.md, §4).
//
// Text with depth pastes as rows with depth: Org headings (read by the org
// package), indented lines, Markdown list items and headings. Text with none
// keeps the old rule, one row per line. The renderer asks which kind a paste
// is before it decides where it goes, so the test lives here, beside the
// reader the main process uses.

export interface OutlineNode {
  text: string
  /** A Markdown task box: `[ ]` is to do, `[x]` done. */
  task: 'todo' | 'done' | null
  children: OutlineNode[]
}

const ORG_HEADING = /^\*+[ \t]/u
const ORG_DEEP_HEADING = /^\*{2,}[ \t]/u
const ORG_DRAWER = /^[ \t]*:PROPERTIES:[ \t]*$/iu
const LIST_ITEM = /^([-*+•]|\d{1,9}[.)])[ \t]+/u
const MD_HEADING = /^(#{1,6})[ \t]+/u
const TASK_BOX = /^\[([ xX])\][ \t]+/u

/** A tab counts as four columns of indent. */
function indentOf(line: string): number {
  let width = 0
  for (const ch of line) {
    if (ch === ' ') width += 1
    else if (ch === '\t') width += 4
    else break
  }
  return width
}

function lines(text: string): string[] {
  return text.replace(/\r\n?/gu, '\n').split('\n').filter(line => line.trim() !== '')
}

/**
 * Whether a paste is Org headings, for the org package to read: a drawer, a
 * heading two levels down, or nothing but headings. A lone `* item` list is
 * Markdown's too; read as Org it gives the same rows, and keeps `:tags:`.
 */
export function pasteIsOrg(text: string): boolean {
  const ls = lines(text)
  if (ls.length === 0) return false
  if (ls.some(l => ORG_DRAWER.test(l) || ORG_DEEP_HEADING.test(l))) return true
  return ls.every(l => ORG_HEADING.test(l))
}

/**
 * Whether a paste of several lines holds rows with depth or marks: Org
 * headings, a line deeper than the first, a list item or a Markdown heading.
 * One line, or lines with none of these, paste the old way. The first line
 * alone indented is no depth: " 1" pasted after "Plans for May" carries on
 * its sentence.
 */
export function pasteHasStructure(text: string): boolean {
  const ls = lines(text)
  if (ls.length < 2) return false
  if (pasteIsOrg(text)) return true
  const first = indentOf(present(ls[0]))
  return ls.some((l, i) => (i > 0 && indentOf(l) > first) || LIST_ITEM.test(l.trimStart()) || MD_HEADING.test(l))
}

/**
 * Indented text and Markdown as rows. A line's parent is the nearest line
 * above it with less indent; a list item's marker and task box come off. A
 * Markdown heading holds what follows it, until a heading of its level or
 * higher; inside a heading, indentation nests as anywhere.
 */
export function parseOutlineText(text: string): OutlineNode[] {
  const roots: OutlineNode[] = []
  // Each open parent: its heading level (0 for a line) and indent.
  const stack: Array<{ node: OutlineNode; heading: number; indent: number }> = []
  for (const raw of lines(text)) {
    const indent = indentOf(raw)
    let body = raw.trim()
    const heading = MD_HEADING.exec(body)
    let level = 0
    let task: OutlineNode['task'] = null
    if (heading !== null) {
      level = present(heading[1]).length
      body = body.slice(heading[0].length)
    } else {
      const item = LIST_ITEM.exec(body)
      if (item !== null) body = body.slice(item[0].length)
      const box = TASK_BOX.exec(body)
      if (item !== null && box !== null) {
        task = box[1] === ' ' ? 'todo' : 'done'
        body = body.slice(box[0].length)
      }
    }
    const node: OutlineNode = { text: body.trim(), task, children: [] }
    if (level > 0) {
      // A heading closes everything back to a heading above its level.
      while (stack.length > 0 && (present(stack[stack.length - 1]).heading === 0 || present(stack[stack.length - 1]).heading >= level)) {
        stack.pop()
      }
    } else {
      // A line closes lines at its indent or deeper, never a heading.
      while (stack.length > 0 && present(stack[stack.length - 1]).heading === 0 && present(stack[stack.length - 1]).indent >= indent) {
        stack.pop()
      }
    }
    const parent = stack[stack.length - 1]?.node
    if (parent === undefined) roots.push(node)
    else parent.children.push(node)
    stack.push({ node, heading: level, indent: level > 0 ? -1 : indent })
  }
  return roots
}
