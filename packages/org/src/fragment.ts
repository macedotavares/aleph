// A fragment of Org text as a tree, for a paste of rows
// (docs/plans/rows-on-the-clipboard.md).
//
// `parse` reads a fragment as it reads a file: a flat list of headings, each
// with its star count. A paste needs the tree, with the shallowest headings
// as its roots wherever their stars start, and a heading that skips a level
// under the nearest shallower one. That is the loader's parent-stack rule
// (`load.ts`), kept here, pure, so a paste and a load read nesting alike.

import { CODE_KIND, parseOutlineText, pasteIsOrg, present, textToContent, type OutlineNode } from '@aleph/shared'
import { parse, parsePreamble } from './parse.js'
import { isSrcEnd, readSrcBegin, readSrcLine } from './src-block.js'
import type { OrgBlock } from './types.js'

export interface FragmentNode {
  block: OrgBlock
  children: FragmentNode[]
}

export interface Fragment {
  /** The headings at the top of the fragment, each with its subtree. */
  roots: FragmentNode[]
  /** Lines before the first heading, as `parsePreamble` reads them. */
  preamble: string
}

/**
 * A pasted fragment as a tree. Levels are kept as written; nesting follows
 * them. Its times read in `zone`: the clipboard is the Mac's, so the Mac's
 * (docs/plans/home-time-zone.md).
 */
export function parseFragment(text: string, zone: string): Fragment {
  const normalized = text.replace(/\r\n?/gu, '\n')
  const blocks = parse(normalized, zone)
  const roots: FragmentNode[] = []
  const stack: Array<[number, FragmentNode]> = []
  for (const block of blocks) {
    readDrawerlessCode(block)
    const node: FragmentNode = { block, children: [] }
    while (stack.length > 0 && present(stack[stack.length - 1])[0] >= block.level) stack.pop()
    const parent = stack[stack.length - 1]?.[1]
    if (parent === undefined) roots.push(node)
    else parent.children.push(node)
    stack.push([block.level, node])
  }
  return { roots, preamble: parsePreamble(normalized) }
}

/**
 * A heading with no text whose note opens with a source block is a code
 * block that lost its drawer: the plain flavour Aleph puts on the clipboard
 * writes none. Without this its code would read as a note, and a `* x` line
 * inside it would already have ended the heading.
 */
function readDrawerlessCode(block: OrgBlock): void {
  if (block.kind !== null || block.content.trim() !== '' || block.note === '') return
  const lines = block.note.split('\n')
  const begin = readSrcBegin(present(lines[0]))
  if (begin === null) return
  const end = lines.findIndex((line, i) => i > 0 && isSrcEnd(line))
  if (end === -1) return
  block.kind = CODE_KIND
  block.codeHeader = begin.header
  block.content = lines.slice(1, end).map(line => readSrcLine(line, begin.indent)).join('\n')
  block.note = lines.slice(end + 1).join('\n').trim()
}

/** A heading the fragment didn't write, made from a line of text: what an outline paste reads into. */
export function plainOrgBlock(content: string, level: number, task: OrgBlock['task'] = null): OrgBlock {
  return {
    level,
    content,
    codeHeader: null,
    clipPlace: null,
    clipDocument: null,
    origin: null,
    changedBy: null,
    madeAt: null,
    geo: null,
    radius: null,
    quiet: false,
    role: null,
    propertyOf: null,
    id: null,
    aliases: [],
    tags: [],
    createdAt: null,
    updatedAt: null,
    properties: [],
    propType: null,
    propMulti: null,
    propValuesMode: null,
    propSuggest: null,
    propDefault: null,
    propSetBy: null,
    propInverse: null,
    propPartOf: false,
    propFromParent: false,
    propInverseFor: [],
    propPartOfFor: [],
    requiredIds: [],
    hiddenKeys: [],
    templateDeleted: [],
    kind: null,
    queryJson: null,
    trailFrom: null,
    trailTo: null,
    viewSort: null,
    viewGroup: null,
    viewFilter: null,
    viewWhere: null,
    viewShow: null,
    templateTag: null,
    templateSourceId: null,
    color: null,
    extends: [],
    tagChildren: null,
    tagTask: null,
    tagClippings: false,
    note: '',
    task,
    closedAt: null,
    planning: null,
    lastRepeat: null,
    trashedAt: null,
    trashedFrom: [],
  }
}

/**
 * Text from outside Aleph as headings: Org when it is Org (its lines before
 * the first heading read as an outline above it), else indented text and
 * Markdown, each line a heading under the line it is indented under. Times
 * read in `zone`. The renderer's plain paste and the main process's paste of
 * rows read text alike.
 */
export function textFragmentRoots(text: string, zone: string): FragmentNode[] {
  if (pasteIsOrg(text)) {
    const { roots, preamble } = parseFragment(text, zone)
    return [...outlineRoots(parseOutlineText(preamble), 1), ...roots]
  }
  return outlineRoots(parseOutlineText(text), 1)
}

function outlineRoots(nodes: OutlineNode[], level: number): FragmentNode[] {
  return nodes.map(n => ({
    block: plainOrgBlock(textToContent(n.text), level, n.task),
    children: outlineRoots(n.children, level + 1),
  }))
}
