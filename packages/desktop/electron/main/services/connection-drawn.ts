// The nodes a day draws from its tag's Template, as a connection reads and
// writes them (backlog #1737; docs/engine.md, The Template rows a day draws).
//
// A day whose level has a tag shows the rows of that tag's Template it holds
// no copy of yet, and holds no block for them (`drawn-template.ts`). A
// connection sees them as the window does. `today` and `read_node` list each
// where the day shows it, marked drawn, under the ids its copy will take:
// one pair for each day and Template row, made at the first read and the
// same at every read while the app runs, as the window keeps its own
// (`lib/drawn-rows.ts`). A write that names one makes its copy first,
// through the copying's own writer (`makeDrawnCopy`), with the drawn rows it
// stands under and the drawn rows above it in its list, as a gesture in the
// window does (`services/drawn-edits.ts`). The copies join the write's step:
// its undo takes them away for good after the write's own undo, so the rows
// are drawn again, and its redo brings them back before the write's own redo.

import type { Database } from 'better-sqlite3'
import { newBlockId, present, type BlockWithPlacement, type ConnectionStep, type DrawnOp, type WorkspaceOp } from '@aleph/shared'
import { getChildren } from './child-rows.js'
import { AppError, type Ctx } from './context.js'
import { drawnTemplateOf, makeDrawnCopy } from './drawn-template.js'
import { takeAwayMade } from './take-away.js'

/** A row a day draws, under the ids its copy will take: the day, and the Template row it shows. */
interface Drawn {
  nodeId: string
  sourceId: string
  row: BlockWithPlacement
}

/** The ids each pair of day and Template row takes, and the pair each block id names. */
interface Kept {
  ids: Map<string, { blockId: string; placementId: string }>
  pairs: Map<string, { nodeId: string; sourceId: string }>
}

const kept = new WeakMap<Database, Kept>()

/** The ids the copy of `sourceId` on `nodeId` takes: made once, the same at every read. */
function idsOf(db: Database, nodeId: string, sourceId: string): { blockId: string; placementId: string } {
  let k = kept.get(db)
  if (k === undefined) kept.set(db, (k = { ids: new Map(), pairs: new Map() }))
  const key = `${nodeId}:${sourceId}`
  const found = k.ids.get(key)
  if (found !== undefined) return found
  const made = { blockId: newBlockId(), placementId: crypto.randomUUID() }
  k.ids.set(key, made)
  k.pairs.set(made.blockId, { nodeId, sourceId })
  return made
}

/** The rows `nodeId` draws now, each under its kept ids, a row under another drawn row under that row's: none for a node that is no day its level tags. */
function drawnOf(ctx: Ctx, nodeId: string): Drawn[] {
  const template = drawnTemplateOf(ctx, nodeId)
  if (template === null) return []
  const ids = new Map(template.rows.map((r) => [r.row.block.id, idsOf(ctx.db, nodeId, r.sourceId)]))
  return template.rows.map(({ sourceId, row }) => {
    const { blockId, placementId } = present(ids.get(row.block.id))
    const parent = row.placement.parentId
    const placement = { ...row.placement, id: placementId, blockId, parentId: parent === null ? null : (ids.get(parent)?.blockId ?? parent) }
    return { nodeId, sourceId, row: { ...row, block: { ...row.block, id: blockId }, placement } }
  })
}

/** A list's rows with the drawn rows standing in it, by position; a list a view orders shows them first, as the window does (`withDrawnRows`). */
function among(stored: BlockWithPlacement[], drawn: BlockWithPlacement[]): BlockWithPlacement[] {
  if (drawn.length === 0) return stored
  if (stored.some((r) => r.view !== undefined)) return [...drawn, ...stored]
  const at = (r: BlockWithPlacement) => r.placement.position
  return [...stored, ...drawn].sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0))
}

/**
 * The rows under `id` to `depth`, each as `shape` reads it, with how many
 * places it has when more than one: for a day, the rows it draws among its
 * own, each marked drawn, with the tags its copy would carry.
 */
export function rowsWithDrawn(ctx: Ctx, id: string, depth: number, shape: (row: BlockWithPlacement) => object): unknown[] {
  const drawn = drawnOf(ctx, id)
  const ids = new Set(drawn.map((d) => d.row.block.id))
  const drawnUnder = (parent: string) => drawn.filter((d) => d.row.placement.parentId === parent).map((d) => d.row)
  const under = (parent: string, left: number): unknown[] =>
    among(getChildren(ctx, parent), drawnUnder(parent)).map((row) => ({
      ...shape(row),
      ...(ids.has(row.block.id) ? { ...(row.tags !== undefined && row.tags.length > 0 ? { tags: row.tags } : {}), drawn: true } : {}),
      ...((row.facts?.places ?? 1) > 1 ? { places: present(row.facts).places } : {}),
      ...(left > 1 && ((row.facts?.children ?? 1) > 0 || drawnUnder(row.block.id).length > 0) ? { rows: under(row.block.id, left - 1) } : {}),
    }))
  return under(id, depth)
}

/** What an app gives as an id: the id, or its first 8 characters or more. */
const ID_START = /^[0-9a-f-]{8,36}$/i

/** The drawn rows a call's arguments name, by a kept id whole or by its start, that still wait for their copy, and every row their days draw. */
function namedIn(ctx: Ctx, args: Record<string, unknown>): { named: Drawn[]; drawn: Drawn[] } {
  const pairs = kept.get(ctx.db)?.pairs
  const ids = new Set<string>()
  const take = (value: unknown, deep: number): void => {
    if (typeof value === 'string' && ID_START.test(value)) {
      const found = [...(pairs?.keys() ?? [])].filter((id) => id.startsWith(value.toLowerCase()))
      if (found.length === 1) ids.add(present(found[0]))
    } else if (deep > 0 && value !== null && typeof value === 'object') {
      for (const v of Object.values(value)) take(v, deep - 1)
    }
  }
  if (pairs !== undefined && pairs.size > 0) take(args, 6)
  const days = new Map<string, Drawn[]>()
  const named: Drawn[] = []
  for (const id of ids) {
    const { nodeId } = present(pairs?.get(id))
    let rows = days.get(nodeId)
    if (rows === undefined) days.set(nodeId, (rows = drawnOf(ctx, nodeId)))
    const row = rows.find((d) => d.row.block.id === id)
    if (row !== undefined) named.push(row)
  }
  return { named, drawn: [...days.values()].flat() }
}

/**
 * The rows to copy for `named`, each after the row it stands under: with
 * the drawn rows above it in its list too, so the Template's order holds,
 * unless the write takes it away (`alone`).
 */
function toCopy(named: Drawn[], drawn: Drawn[], alone: boolean): Drawn[] {
  const byId = new Map(drawn.map((d) => [d.row.block.id, d]))
  const out: Drawn[] = []
  const add = (d: Drawn, above: boolean): void => {
    if (out.includes(d)) return
    const parentId = d.row.placement.parentId
    const parent = parentId === null ? undefined : byId.get(parentId)
    if (parent !== undefined) add(parent, above)
    if (above) {
      const before = drawn.filter((s) => s.row.placement.parentId === parentId && s.row.placement.position < d.row.placement.position)
      for (const s of before.sort((a, b) => (a.row.placement.position < b.row.placement.position ? -1 : 1))) add(s, false)
    }
    if (!out.includes(d)) out.push(d)
  }
  for (const d of named) add(d, !alone)
  return out
}

/** The copies of `rows`, made in one transaction through the copying's own writer; their block ids, in the order made. */
function makeCopies(ctx: Ctx, rows: Drawn[]): string[] {
  const at = Date.now()
  const ops = rows.map(
    (d): DrawnOp => ({
      kind: 'drawn',
      nodeId: d.nodeId,
      sourceId: d.sourceId,
      blockId: d.row.block.id,
      placementId: d.row.placement.id,
      parentId: present(d.row.placement.parentId),
      position: d.row.placement.position,
      at,
    }),
  )
  ctx.db.transaction(() => {
    for (const op of ops) makeDrawnCopy(ctx, op)
  })()
  return ops.map((op) => op.blockId)
}

/**
 * `run`, the call of `tool`, after the copies of the drawn rows its
 * arguments name, the copies one step with it. A read that names one is
 * refused: a read writes nothing. A write refused takes its copies back.
 */
export async function makingDrawnCopies<T extends { step?: ConnectionStep }>(
  ctx: Ctx,
  tool: { name: string; annotations: { readOnlyHint: boolean } } | undefined,
  args: Record<string, unknown>,
  run: () => T | Promise<T>,
): Promise<T> {
  const { named, drawn } = namedIn(ctx, args)
  if (named.length === 0) return run()
  if (tool === undefined || tool.annotations.readOnlyHint) {
    throw AppError.invalidInput(
      `${present(named[0]).row.block.id} is a drawn node: a day shows it from its tag’s Template, and holds no copy of it yet. read_node lists it on its day, with the nodes under it, and a write that names it makes it the day’s own.`,
    )
  }
  const made = makeCopies(ctx, toCopy(named, drawn, tool.name === 'delete_node'))
  let answer: T
  try {
    answer = await run()
  } catch (err) {
    for (const id of [...made].reverse()) takeAwayMade(ctx, id)
    throw err
  }
  const step = answer.step
  if (step === undefined) return answer
  const undo = [...made].reverse().map((id): WorkspaceOp => ({ op: 'take-away', id }))
  const redo = made.map((id): WorkspaceOp => ({ op: 'bring-back', id }))
  return { ...answer, step: { ...step, undo: [...step.undo, ...undo], redo: [...redo, ...step.redo] } }
}
