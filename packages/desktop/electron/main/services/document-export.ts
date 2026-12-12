// A node's rows as the plain tree the export package writes (docs/plans/
// document-view.md, parts 3 and 4): its rows in the view's order and
// sort, a clone as its node's text with its rows, a search node's results as
// the view reads them (one paragraph a result, a group's head over the
// results it heads). The reading itself, headings by depth and paragraphs,
// and the files are the export package's.

import { toDocx, toMarkdown, readDocument, type ExportNode, type ExportRow, type InlineRun, type RunMark } from '@aleph/export'
import {
  blockTitleText,
  hasFigure,
  linkPieces,
  headerLanguage,
  inlineFormulaText,
  CODE_KIND,
  FORMULA_KIND,
  QUOTE_KIND,
  type BlockWithPlacement,
  type LinkPiece,
} from '@aleph/shared'
import { getBlock } from './block-reads.js'
import { getChildren } from './child-rows.js'
import { getSearchQuery } from './search-queries.js'
import { readSearchResults } from './search.js'
import type { Ctx } from './context.js'

/** The formats a node exports to. */
export type ExportFormat = 'markdown' | 'word'

/** How deep a tree is read: a clone of a row under itself would run without end. */
const MAX_DEPTH = 40

export interface ExportedFile {
  /** The name the file is offered under, with its extension. */
  fileName: string
  bytes: Uint8Array | string
}

/** The node as an export node: its title and every row under it. */
export async function readExportNode(ctx: Ctx, blockId: string): Promise<ExportNode> {
  const block = getBlock(ctx, blockId)
  return { title: blockTitleText(block), rows: await rowsUnder(ctx, blockId, block.kind === 'search', [blockId]) }
}

/** A node written as a file of `format`, held in memory. */
export async function exportNode(ctx: Ctx, blockId: string, format: ExportFormat): Promise<ExportedFile> {
  const node = await readExportNode(ctx, blockId)
  const doc = readDocument(node)
  const base = fileSafe(node.title)
  return format === 'markdown' ? { fileName: `${base}.md`, bytes: toMarkdown(doc) } : { fileName: `${base}.docx`, bytes: await toDocx(doc) }
}

/** A title as a file's name: no character a file system refuses, never empty. */
export function fileSafe(title: string): string {
  const name = title
    .replace(/[\\/:*?"<>|]|\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100)
    .trim()
  return name === '' ? 'Untitled' : name
}

async function rowsUnder(ctx: Ctx, parentId: string, isSearch: boolean, path: readonly string[]): Promise<ExportRow[]> {
  if (isSearch) return searchRows(ctx, parentId)
  return rowsOf(ctx, getChildren(ctx, parentId), path)
}

/** A search node's results as the document view reads them: a head for each group, a paragraph for each result, its rows left closed. */
async function searchRows(ctx: Ctx, blockId: string): Promise<ExportRow[]> {
  const query = getSearchQuery(ctx, blockId)
  if (query === null) return []
  const results = await readSearchResults(ctx, blockId, query)
  const out: ExportRow[] = []
  let rows = out
  for (const result of results) {
    const row = rowOf(ctx, result, [], true)
    const group = result.view?.group
    if (group == null) {
      rows = out
    } else if (result.view?.headed === true || rows === out) {
      const under: ExportRow[] = []
      out.push({ runs: [{ text: group.label }], children: under })
      rows = under
    }
    rows.push(row)
  }
  return out
}

function rowsOf(ctx: Ctx, items: readonly BlockWithPlacement[], path: readonly string[]): ExportRow[] {
  return items.map((item) => rowOf(ctx, item, path, false))
}

function rowOf(ctx: Ctx, item: BlockWithPlacement, path: readonly string[], closed: boolean): ExportRow {
  const { block } = item
  const own = [...path, block.id]
  const canOpen = !closed && own.length <= MAX_DEPTH && !path.includes(block.id) && block.kind !== 'search'
  const children = canOpen ? rowsOf(ctx, getChildren(ctx, block.id), own) : []
  const base: Pick<ExportRow, 'children'> & Partial<ExportRow> = {
    children,
    ...(block.task === undefined ? {} : { task: block.task === 'done' ? ('done' as const) : ('open' as const) }),
    ...(block.note === undefined || block.note === '' ? {} : { note: block.note }),
  }
  if (block.kind === CODE_KIND) {
    const language = headerLanguage(block.codeHeader)
    return { ...base, runs: [{ text: block.content }], kind: 'code', ...(language === null ? {} : { language }) }
  }
  if (block.kind === QUOTE_KIND) return { ...base, runs: runsOf(block.content), kind: 'quote' }
  if (block.kind === FORMULA_KIND) return { ...base, runs: [{ text: blockTitleText(block) }] }
  const pieces = linkPieces(block.content)
  const only = pieces.length === 1 ? pieces[0] : undefined
  if (only?.kind === 'file' && hasFigure(only.path)) return { ...base, runs: [{ text: only.label }], kind: 'figure', path: only.path }
  return { ...base, runs: runsOf(block.content) }
}

/** A row's text as runs: its marks, its inline code, and its links by label, a web link with its address. */
function runsOf(content: string): InlineRun[] {
  return linkPieces(content).map((piece) => run(piece))
}

function run(piece: LinkPiece): InlineRun {
  const marks: RunMark[] = piece.em
  const withMarks = marks.length === 0 ? {} : { marks }
  switch (piece.kind) {
    case 'text':
      return { text: piece.text, ...withMarks }
    case 'code':
      return { text: piece.text, code: true, ...withMarks }
    case 'web':
      return { text: piece.label, href: piece.href, ...withMarks }
    case 'formula':
      return { text: inlineFormulaText(piece.body), ...withMarks }
    case 'link':
    case 'file':
      return { text: piece.label, ...withMarks }
  }
}
