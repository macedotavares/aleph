// What a connection you turn on can do (docs/plans/mcp-and-api.md): the MCP's
// tools, which the local API offers too. Reads go through Aleph's own reads;
// writes through the workspace's ops (`workspace-ops.ts`), with the app as
// the actor, so a row it makes says so (F6). Each write answers with the
// step a window keeps in its undo, named for the app: the ops that undo it
// and the ops that make it again.

import { newBlockId, type ConnectionStep, type FilterNode, type WorkspaceOp } from '@aleph/shared'
import type { Ctx } from './context.js'
import { AppError } from './context.js'
import { getBlock, getBlockProperties, getBlockTags, getOrCreateToday, getPropertyDefinitions, readTaggedWindow } from './blocks.js'
import { searchAll } from './global-search.js'
import { getBlockReferences, getChildren, stripOrgLinks } from './placements.js'
import { executeSearchQuery, getPropertyValueCounts } from './search.js'
import { applyOp, placementOf, resolveRef } from './workspace-ops.js'

/** A tool as the MCP lists it: its name, what it does, and its arguments' schema. */
export interface ToolDef {
  name: string
  description: string
  inputSchema: Record<string, unknown>
}

const ID = { type: 'string', description: "A node's id, or the start of one (8 characters or more). 'today' names today's day." }
const object = (properties: Record<string, unknown>, required: string[] = []) => ({ type: 'object', properties, required, additionalProperties: false })

export const TOOLS: ToolDef[] = [
  { name: 'search', description: 'Find nodes by the words they show, as Aleph\'s search finds them: each word starts a word of the row, accents and case aside.', inputSchema: object({ query: { type: 'string' }, limit: { type: 'number' } }, ['query']) },
  { name: 'search_by_meaning', description: 'Find nodes close in meaning to a text, from Aleph\'s semantic index.', inputSchema: object({ text: { type: 'string' }, limit: { type: 'number' } }, ['text']) },
  { name: 'read_node', description: "A node's page: its text, note, tags, task state, fields, and its rows, to a depth.", inputSchema: object({ id: ID, depth: { type: 'number', description: 'How many levels of rows, 1 to 4; 2 by default.' } }, ['id']) },
  { name: 'references', description: 'The rows that mention a node.', inputSchema: object({ id: ID }, ['id']) },
  { name: 'today', description: "Today's day in the Calendar, with its rows.", inputSchema: object({}) },
  { name: 'field_values', description: "A field's values across the workspace, with how many nodes hold each.", inputSchema: object({ field: { type: 'string' } }, ['field']) },
  { name: 'tagged', description: 'The nodes carrying a tag.', inputSchema: object({ tag: { type: 'string' }, limit: { type: 'number' } }, ['tag']) },
  {
    name: 'add_rows',
    description: "Make rows under a node ('today' for today's day), at its end unless said otherwise. Each row may take a note, tags and fields.",
    inputSchema: object(
      {
        parent: ID,
        rows: {
          type: 'array',
          items: object({ text: { type: 'string' }, note: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } }, fields: { type: 'object', additionalProperties: { type: 'string' } } }, ['text']),
        },
        at: { type: 'string', description: "'first' or 'last'" },
      },
      ['parent', 'rows'],
    ),
  },
  { name: 'edit_row', description: "Change a row's text or note.", inputSchema: object({ id: ID, text: { type: 'string' }, note: { type: 'string' } }, ['id']) },
  { name: 'move_row', description: 'Move a row under another node, at its end unless said otherwise.', inputSchema: object({ id: ID, to: ID, at: { type: 'string', description: "'first' or 'last'" } }, ['id', 'to']) },
  { name: 'trash_row', description: 'Move a row to the Trash, with the rows only it holds.', inputSchema: object({ id: ID }, ['id']) },
  { name: 'set_field', description: "Give a node a field's value: text, an option by its name, or a node by its id.", inputSchema: object({ id: ID, field: { type: 'string' }, value: { type: 'string' }, node: ID }, ['id', 'field']) },
  { name: 'clear_field', description: "Take every value of a field off a node.", inputSchema: object({ id: ID, field: { type: 'string' } }, ['id', 'field']) },
  { name: 'tag', description: 'Add a tag to a node.', inputSchema: object({ id: ID, tag: { type: 'string' } }, ['id', 'tag']) },
  { name: 'untag', description: 'Take a tag off a node.', inputSchema: object({ id: ID, tag: { type: 'string' } }, ['id', 'tag']) },
  { name: 'tick', description: 'Mark a task done.', inputSchema: object({ id: ID }, ['id']) },
  { name: 'untick', description: 'Mark a task open again.', inputSchema: object({ id: ID }, ['id']) },
]

/** What a tool answers: its text for the app, and for a write the step a window keeps. */
export interface ToolAnswer {
  text: string
  step?: ConnectionStep
}

type Args = Record<string, unknown>

const str = (x: Args, key: string): string => {
  const v = x[key]
  if (typeof v !== 'string' || v.trim() === '') throw AppError.invalidInput(`${key} is needed`)
  return v
}
const opt = (x: Args, key: string): string | undefined => (typeof x[key] === 'string' ? (x[key] as string) : undefined)
const num = (x: Args, key: string, fallback: number, most: number): number => {
  const v = x[key]
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(1, Math.min(most, Math.floor(v))) : fallback
}

/** A ref the app gives: `today`, or an id or its start. */
function nodeRef(ctx: Ctx, ref: string): string {
  return ref === 'today' ? getOrCreateToday(ctx).dayId : resolveRef(ctx.db, ref, new Map())
}

/** A row as an app reads it: its id, its text with links as their labels, its tags, its task. */
function rowOf(ctx: Ctx, row: { block: { id: string; content: string; task?: string | null } }) {
  const tags = getBlockTags(ctx, row.block.id).map((t) => t.tag)
  return { id: row.block.id, text: stripOrgLinks(row.block.content), ...(tags.length > 0 ? { tags } : {}), ...(row.block.task ? { task: row.block.task } : {}) }
}

function rowsUnder(ctx: Ctx, id: string, depth: number): unknown[] {
  return getChildren(ctx, id).map((row) => ({ ...rowOf(ctx, row), ...(depth > 1 && (row.facts?.children ?? 1) > 0 ? { rows: rowsUnder(ctx, row.block.id, depth - 1) } : {}) }))
}

function fieldsOf(ctx: Ctx, id: string): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const p of getBlockProperties(ctx, id)) {
    const values = (p.values as Array<{ value?: unknown; refContent?: unknown }>).map((v) => String(v.refContent ?? v.value ?? ''))
    if (values.length > 0) out[p.key] = values.map(stripOrgLinks)
  }
  return out
}

const json = (value: unknown) => JSON.stringify(value, null, 2)

/** The text of a node, for a step's name. */
const labelOf = (ctx: Ctx, id: string) => {
  const text = stripOrgLinks((ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string | undefined) ?? '').trim()
  return text.length > 40 ? `${text.slice(0, 40)}…` : text || 'a row'
}

/** A field's values on a node, as the ops give them back. */
function fieldValues(ctx: Ctx, id: string, field: string): WorkspaceOp[] {
  const prop = getBlockProperties(ctx, id).find((p) => p.key === field)
  if (prop === undefined) return []
  return (prop.values as Array<{ value?: unknown; refBlockId?: unknown }>).map((v) =>
    typeof v.refBlockId === 'string' && v.refBlockId !== '' ? { op: 'field', id, field, ref: v.refBlockId } : { op: 'field', id, field, value: String(v.value ?? '') },
  )
}

/** Runs a write's ops as the app, in one transaction; its step back and forth. */
function write(ctx: Ctx, app: string, label: string, redo: WorkspaceOp[], undo: WorkspaceOp[], first: WorkspaceOp[] = redo): ToolAnswer {
  const as: Ctx = { ...ctx, actor: app }
  const done = ctx.db.transaction(() => {
    const named = new Map<string, string>()
    return first.map((op) => applyOp(as, op, named))
  })()
  return { text: done.join('\n'), step: { app, label: `${app}: ${label}`, undo, redo } }
}

/** Runs a step's ops, an undo's as you, a redo's as its app (`apply_connection_ops`). */
export function applyStepOps(ctx: Ctx, ops: WorkspaceOp[], app: string | null): string[] {
  const as: Ctx = app === null ? ctx : { ...ctx, actor: app }
  return ctx.db.transaction(() => {
    const named = new Map<string, string>()
    return ops.map((op) => applyOp(as, op, named))
  })()
}

/** Runs a tool for an app. */
export async function runTool(ctx: Ctx, app: string, name: string, x: Args): Promise<ToolAnswer> {
  const db = ctx.db
  switch (name) {
    case 'search':
      return { text: json((await searchAll(ctx, str(x, 'query'), num(x, 'limit', 20, 100))).map((r) => rowOf(ctx, r))) }
    case 'search_by_meaning': {
      const filter: FilterNode = { kind: 'meaning', text: str(x, 'text'), count: num(x, 'limit', 20, 100) }
      return { text: json((await executeSearchQuery(ctx, 'connection', { filter })).map((r) => rowOf(ctx, r))) }
    }
    case 'read_node': {
      const id = nodeRef(ctx, str(x, 'id'))
      const block = getBlock(ctx, id)
      const tags = getBlockTags(ctx, id).map((t) => t.tag)
      return {
        text: json({
          id,
          text: stripOrgLinks(block.content),
          ...(block.note ? { note: block.note } : {}),
          ...(tags.length > 0 ? { tags } : {}),
          ...(block.task ? { task: block.task } : {}),
          fields: fieldsOf(ctx, id),
          rows: rowsUnder(ctx, id, num(x, 'depth', 2, 4)),
        }),
      }
    }
    case 'references': {
      const id = nodeRef(ctx, str(x, 'id'))
      const refs = getBlockReferences(ctx, id, 50, 0, 0, 0, 0, 0, null)
      return { text: json(refs.mentionedIn.map((e) => ({ ...rowOf(ctx, e), path: e.ancestors.map((a) => stripOrgLinks(a.content)).join(' › ') }))) }
    }
    case 'today': {
      const { dayId } = getOrCreateToday(ctx)
      return { text: json({ id: dayId, text: getBlock(ctx, dayId).content, rows: rowsUnder(ctx, dayId, 2) }) }
    }
    case 'field_values': {
      const def = getPropertyDefinitions(ctx).find((d) => d.name === str(x, 'field'))
      if (def === undefined) throw AppError.invalidInput(`no field named “${str(x, 'field')}”`)
      return { text: json(getPropertyValueCounts(ctx, def.id)) }
    }
    case 'tagged': {
      const window = readTaggedWindow(ctx, str(x, 'tag'), 0, num(x, 'limit', 50, 200))
      return { text: json(window.rows.map((e) => rowOf(ctx, e))) }
    }
    case 'add_rows': {
      const parent = nodeRef(ctx, str(x, 'parent'))
      const rows = Array.isArray(x['rows']) ? (x['rows'] as Args[]) : []
      if (rows.length === 0) throw AppError.invalidInput('rows are needed')
      const at = x['at'] === 'first' ? 'first' : 'last'
      const ids = rows.map(() => newBlockId())
      // Made in order: each after the one before, the first where asked.
      const made: WorkspaceOp[] = rows.map((r, i) => ({
        op: 'add',
        parent,
        text: str(r, 'text'),
        id: ids[i]!,
        ...(i === 0 ? { at } : { at: { after: ids[i - 1]! } }),
        ...(typeof r['note'] === 'string' ? { note: r['note'] } : {}),
        ...(Array.isArray(r['tags']) ? { tags: (r['tags'] as unknown[]).filter((t): t is string => typeof t === 'string') } : {}),
        ...(r['fields'] !== null && typeof r['fields'] === 'object' ? { fields: r['fields'] as Record<string, string> } : {}),
      }))
      const label = `${rows.length === 1 ? 'a row' : `${rows.length} rows`} under ${labelOf(ctx, parent)}`
      const undo: WorkspaceOp[] = [...ids].reverse().map((id) => ({ op: 'take-away', id }))
      const redo: WorkspaceOp[] = ids.map((id) => ({ op: 'bring-back', id }))
      return write(ctx, app, label, redo, undo, made)
    }
    case 'edit_row': {
      const id = nodeRef(ctx, str(x, 'id'))
      const block = getBlock(ctx, id)
      const redo: WorkspaceOp[] = []
      const undo: WorkspaceOp[] = []
      const text = opt(x, 'text')
      const note = opt(x, 'note')
      if (text !== undefined) {
        redo.push({ op: 'text', id, text })
        undo.push({ op: 'text', id, text: block.content })
      }
      if (note !== undefined) {
        redo.push({ op: 'note', id, note })
        undo.push({ op: 'note', id, note: block.note ?? '' })
      }
      if (redo.length === 0) throw AppError.invalidInput('text or note is needed')
      return write(ctx, app, `edited ${labelOf(ctx, id)}`, redo, undo)
    }
    case 'move_row': {
      const id = nodeRef(ctx, str(x, 'id'))
      const to = nodeRef(ctx, str(x, 'to'))
      const place = placementOf(db, id, null)
      const was = db.prepare('SELECT parent_id, position FROM placements WHERE id = ?').get(place) as { parent_id: string; position: string }
      const before = db
        .prepare('SELECT block_id FROM placements WHERE parent_id = ? AND position < ? ORDER BY position DESC LIMIT 1')
        .pluck()
        .get(was.parent_id, was.position) as string | undefined
      const at = x['at'] === 'first' ? 'first' : 'last'
      const redo: WorkspaceOp[] = [{ op: 'move', id, from: was.parent_id, to, at }]
      const undo: WorkspaceOp[] = [{ op: 'move', id, from: to, to: was.parent_id, at: before === undefined ? 'first' : { after: before } }]
      return write(ctx, app, `moved ${labelOf(ctx, id)} under ${labelOf(ctx, to)}`, redo, undo)
    }
    case 'trash_row': {
      const id = nodeRef(ctx, str(x, 'id'))
      return write(ctx, app, `${labelOf(ctx, id)} to the Trash`, [{ op: 'trash', id }], [{ op: 'bring-back', id }])
    }
    case 'set_field':
    case 'clear_field': {
      const id = nodeRef(ctx, str(x, 'id'))
      const field = str(x, 'field')
      const before = fieldValues(ctx, id, field)
      const node = opt(x, 'node')
      const value = opt(x, 'value')
      if (name === 'set_field' && node === undefined && value === undefined) throw AppError.invalidInput('value or node is needed')
      const redo: WorkspaceOp[] =
        name === 'clear_field'
          ? [{ op: 'unfield', id, field }]
          : [node !== undefined ? { op: 'field', id, field, ref: nodeRef(ctx, node) } : { op: 'field', id, field, value: value! }]
      const undo: WorkspaceOp[] = [{ op: 'unfield', id, field }, ...before]
      return write(ctx, app, `${field} of ${labelOf(ctx, id)}`, redo, undo)
    }
    case 'tag':
    case 'untag': {
      const id = nodeRef(ctx, str(x, 'id'))
      const tag = str(x, 'tag')
      const other = name === 'tag' ? 'untag' : 'tag'
      return write(ctx, app, `${name === 'tag' ? 'tagged' : 'untagged'} ${labelOf(ctx, id)} #${tag}`, [{ op: name, id, tag }], [{ op: other, id, tag }])
    }
    case 'tick':
    case 'untick': {
      const id = nodeRef(ctx, str(x, 'id'))
      const state = (db.prepare('SELECT task_state FROM blocks WHERE id = ?').pluck().get(id) as 'todo' | 'done' | null | undefined) ?? null
      const next = name === 'tick' ? 'done' : 'todo'
      return write(ctx, app, `${name === 'tick' ? 'ticked' : 'unticked'} ${labelOf(ctx, id)}`, [{ op: 'task', id, state: next }], [{ op: 'task', id, state }])
    }
    default:
      throw AppError.invalidInput(`no tool named ${name}`)
  }
}
