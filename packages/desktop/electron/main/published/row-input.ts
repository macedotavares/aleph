// One block as it goes public (docs/plans/n4-publish.md, 4.4): the input of
// N2's `publishedBlock`, read from the index, with every link and every value
// that names a node outside the call's public set turned into text, so that no
// id of a private node leaves the computer, and every link to a file turned
// into its label, so that no file's name or place in the folder does, until
// files are published themselves (the roadmap's stage NF). A private node of
// the person's own keeps its name as those words, and one that someone else
// shared with them reads "private node" (docs/plans/network.md, rule 11).
// Reads through the workspace's `Ctx` and writes nothing.

import type { publishedBlock } from '@aleph/identity'
import { CODE_KIND, PRIVATE_NODE_LABEL, displayTagName, withoutFileLinks, withoutLinksTo, type BlockProperty, type PublicKeyHex } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { getBlockProperties } from '../services/block-properties.js'
import { AppError, type Ctx } from '../services/context.js'
import { nodeLookOf } from '../services/node-looks.js'
import { getBlockTags } from '../services/tag-blocks.js'
import { shownAsText, shownLabel } from '../services/value-labels.js'
import { someoneElses } from './apart.js'
import { calendarLevelOf } from './node-name.js'

/** What `publishedBlock` makes a body from. */
type BlockInput = Parameters<typeof publishedBlock>[0]

/** What the call knows that one block's input needs. */
export interface RowKnown {
  /** The key the block is published under. */
  author: PublicKeyHex
  /** Whether a node is public in this call: one of the walk's blocks, or one the instance holds for this person (4.4). */
  isPublic: (id: string) => boolean
  /** The walk's rows under the block, in the list's order, each once. */
  children: readonly string[]
  /** The colour of each tag that has one, by the name the workspace keeps it under. */
  colors: ReadonlyMap<string, string>
  /** The call's time, or the receipt's when the call only compares or signs again, in Unix milliseconds. */
  publishedAt: number
}

/** A block's input, the labels of the links and values in it that became text (none for someone else's node, whose name isn't sent), and those of its links to files, each in order, for the dialog. */
export interface RowInput {
  input: BlockInput
  labels: string[]
  files: string[]
}

/** The block's own columns that a body is made from. */
interface BlockRow {
  content: string
  kind: string | null
  note: string
  task_state: 'todo' | 'done' | null
  icon: string | null
  code_header: string | null
  created_at: number
  updated_at: number
}

const BLOCK_ROW = 'SELECT content, kind, note, task_state, icon, code_header, created_at, updated_at FROM blocks WHERE id = ?'

/** What a value needs of the node it names: its text and kind, and whether it stands anywhere in the outline. */
const NAMED = 'SELECT content, kind, EXISTS (SELECT 1 FROM placements p WHERE p.block_id = b.id) AS placed FROM blocks b WHERE b.id = ?'

interface Named {
  content: string
  kind: string | null
  placed: number
}

/** The values of one block in their published shape. */
type PublishedFields = NonNullable<BlockInput['properties']>

/**
 * Block `id` as N2's `publishedBlock` takes it, by the table of 4.4. Its text
 * keeps each link to a public node and turns every other into its label as
 * text (`withoutLinksTo`), a code block's text going whole, since a load reads
 * no link in code. Each field that holds values goes by its name, each value
 * as its type and its text, naming its node (`refBlockId`) only when that node
 * is public. The row's five further parts come from their columns, the tags
 * by name as their chips show them, each with its colour, and the icon only on
 * a node that takes one. A year, a month or a day of the Calendar says which it is. Throws `AppError.notFound` when the block isn't there.
 */
export function rowInput(ctx: Ctx, id: string, known: RowKnown): RowInput {
  const { db } = ctx
  const row = statement(db, BLOCK_ROW).get(id) as BlockRow | undefined
  if (row === undefined) throw AppError.notFound(id)
  const labels: string[] = []
  const isPrivate = (target: string, label: string): boolean | string => {
    if (known.isPublic(target)) return false
    if (someoneElses(db, target)) return PRIVATE_NODE_LABEL
    labels.push(label)
    return true
  }
  const files: string[] = []
  const asText = (text: string): string =>
    withoutFileLinks(withoutLinksTo(text, isPrivate), (label) => {
      files.push(label)
    })
  const content = row.kind === CODE_KIND ? row.content : asText(row.content)
  const properties = fieldsOf(ctx, getBlockProperties(ctx, id), { isPublic: known.isPublic, asText, labels })
  const input: BlockInput = {
    id,
    author: known.author,
    content,
    kind: row.kind,
    children: known.children,
    properties,
    note: row.note,
    task: row.task_state,
    ...tagsOf(ctx, id, known.colors),
    calendar: row.kind === null ? calendarLevelOf(db, id, row.content) : null,
    icon: nodeLookOf(db, id, { icon: row.icon, cover: null }).icon ?? null,
    codeHeader: row.code_header,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publishedAt: known.publishedAt,
  }
  return { input, labels, files }
}

/**
 * The block's tags by the names their chips show, in the chips' order, each
 * once, and the colours of those that have one. Where two tags show one name,
 * the first is the one that goes.
 */
function tagsOf(ctx: Ctx, id: string, colors: RowKnown['colors']): Required<Pick<BlockInput, 'tags' | 'tagColors'>> {
  const shown = new Map<string, string | undefined>()
  for (const { tag } of getBlockTags(ctx, id)) {
    const name = displayTagName(tag)
    if (!shown.has(name)) shown.set(name, colors.get(tag))
  }
  return { tags: [...shown.keys()], tagColors: [...shown].flatMap(([name, color]) => (color === undefined ? [] : [{ name, color }])) }
}

/** A node's text as a value may show it, with someone else's node in it reading "private node": the name a value takes from it keeps no link to tell by. */
const ownWords = (ctx: Ctx, content: string): string => withoutLinksTo(content, (target) => someoneElses(ctx.db, target) && PRIVATE_NODE_LABEL)

/**
 * Each field's values as they travel. A value that names a node goes as that
 * node's text, as the value showed it and written as a row's text
 * (`shownAsText`, the text Delete everywhere leaves), with any link in it to
 * a private node or to a file turned to text as well; any other value goes as
 * the text it holds. Only a value whose node is public keeps `refBlockId`. A value that
 * names a node standing somewhere in the outline, outside a field of fixed
 * values, is a link the reader loses, so its label joins `labels`, as the
 * connections tell such a value from plain text (`connection-tools.ts`).
 */
function fieldsOf(
  ctx: Ctx,
  fields: readonly BlockProperty[],
  seen: { isPublic: (id: string) => boolean; asText: (text: string) => string; labels: string[] },
): PublishedFields {
  const named = statement(ctx.db, NAMED)
  return fields.map((field) => ({
    name: field.key,
    values: field.values.map((value) => {
      const ref = value.refBlockId === '' ? null : value.refBlockId
      if (ref !== null && !seen.isPublic(ref) && someoneElses(ctx.db, ref)) return { type: field.propertyType, raw: PRIVATE_NODE_LABEL, refBlockId: null }
      const node = ref === null ? undefined : (named.get(ref) as Named | undefined)
      const raw = seen.asText(node === undefined ? value.value : shownAsText(value.value, ownWords(ctx, node.content), node.kind))
      if (ref !== null && seen.isPublic(ref)) return { type: field.propertyType, raw, refBlockId: ref }
      if (node?.placed === 1 && field.propertyValuesMode !== 'fixed') seen.labels.push(shownLabel(value.value, ref, node.content, node.kind))
      return { type: field.propertyType, raw, refBlockId: null }
    }),
  }))
}
