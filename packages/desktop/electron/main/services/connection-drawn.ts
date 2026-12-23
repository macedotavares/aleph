// The nodes a day draws from its tag's Template, as a connection reads and
// writes them (backlog #1737; docs/engine.md, The Template rows a day draws).
//
// A day whose level has a tag shows the rows of that tag's Template it holds
// no copy of yet, and holds no block for them (`drawn-template.ts`). A
// connection sees them as the window does. `today` and `read_node` list each
// where the day shows it, marked drawn, under the ids its copy will take:
// one pair for each date and Template row, made at the first read and the
// same at every read while the app runs, as the window keeps its own
// (`lib/drawn-rows.ts`). A day with no block yet (the first call of a
// morning, while the app ran overnight) lists what it will draw once made:
// the day is made inside a savepoint that rolls back, so a read makes none,
// and since the ids are kept by the date, the day once made draws its rows
// under the same ids. A write that names one makes the day when it has no
// block yet, as a write to 'today' does, then the copy, through the copying's
// own writer (`makeDrawnCopy`), with the drawn rows it stands under and the
// drawn rows above it in its list, as a gesture in the window does
// (`services/drawn-edits.ts`). The copies join the write's step: its undo
// takes them away for good after the write's own undo, so the rows are drawn
// again, and its redo brings them back before the write's own redo. The day
// stays made, as the undo of a write to 'today' leaves it.

import type { Database } from 'better-sqlite3'
import { newBlockId, now as clockNow, present, type BlockWithPlacement, type ConnectionStep, type DrawnOp, type WorkspaceOp } from '@aleph/shared'
import { calendarDayDate } from './calendar-blocks.js'
import { findDate, getOrCreateDate } from './calendar-dates.js'
import { getCalendarTags } from './calendar-tags.js'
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

/**
 * The ids each pair of day and Template row takes, and the day each block id
 * names: a day by its date, `2026-09-25`, so a day keeps its ids from before
 * it is made; a day whose heading names no date by its id.
 */
interface Kept {
  ids: Map<string, { blockId: string; placementId: string }>
  days: Map<string, string>
}

const kept = new WeakMap<Database, Kept>()

/** The ids the copy of `sourceId` on the day `day` takes: made once, the same at every read. */
function idsOf(db: Database, day: string, sourceId: string): { blockId: string; placementId: string } {
  let k = kept.get(db)
  if (k === undefined) kept.set(db, (k = { ids: new Map(), days: new Map() }))
  const key = `${day}:${sourceId}`
  const found = k.ids.get(key)
  if (found !== undefined) return found
  const made = { blockId: newBlockId(), placementId: crypto.randomUUID() }
  k.ids.set(key, made)
  k.days.set(made.blockId, day)
  return made
}

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/

/** The rows `nodeId` draws now, each under its kept ids, a row under another drawn row under that row's: none for a node that is no day its level tags. */
function drawnOf(ctx: Ctx, nodeId: string): Drawn[] {
  const template = drawnTemplateOf(ctx, nodeId)
  if (template === null) return []
  const day = calendarDayDate(ctx.db, nodeId) ?? nodeId
  const ids = new Map(template.rows.map((r) => [r.row.block.id, idsOf(ctx.db, day, r.sourceId)]))
  return template.rows.map(({ sourceId, row }) => {
    const { blockId, placementId } = present(ids.get(row.block.id))
    const parent = row.placement.parentId
    const placement = { ...row.placement, id: placementId, blockId, parentId: parent === null ? null : (ids.get(parent)?.blockId ?? parent) }
    return { nodeId, sourceId, row: { ...row, block: { ...row.block, id: blockId }, placement } }
  })
}

/**
 * The day `day` names (a date, or a day's id) and the rows it draws: a date
 * with no day yet is made inside a savepoint that rolls back, so a read
 * makes no day; its id is null when its level gives no tag.
 */
function drawnOfDay(ctx: Ctx, day: string): { id: string | null; drawn: Drawn[] } {
  const date = ISO.exec(day)
  if (date === null) return { id: day, drawn: drawnOf(ctx, day) }
  const [y, m, d] = [Number(date[1]), Number(date[2]), Number(date[3])]
  const found = findDate(ctx, y, m, d)
  if (found !== null) return { id: found.dayId, drawn: drawnOf(ctx, found.dayId) }
  if (getCalendarTags(ctx.db).day === null) return { id: null, drawn: [] }
  const quiet: Ctx = { ...ctx, requestOrgSync: () => {} }
  ctx.db.exec('SAVEPOINT drawn_day')
  try {
    const id = getOrCreateDate(quiet, y, m, d).dayId
    return { id, drawn: drawnOf(quiet, id) }
  } finally {
    ctx.db.exec('ROLLBACK TO drawn_day')
    ctx.db.exec('RELEASE drawn_day')
  }
}

/** The day `day` names, made when it is a date with no day yet, as a write to 'today' makes it. */
function dayMade(ctx: Ctx, day: string): string {
  const date = ISO.exec(day)
  return date === null ? day : getOrCreateDate(ctx, Number(date[1]), Number(date[2]), Number(date[3])).dayId
}

/** A list's rows with the drawn rows standing in it, by position; a list a view orders shows them first, as the window does (`withDrawnRows`). */
function among(stored: BlockWithPlacement[], drawn: BlockWithPlacement[]): BlockWithPlacement[] {
  if (drawn.length === 0) return stored
  if (stored.some((r) => r.view !== undefined)) return [...drawn, ...stored]
  const at = (r: BlockWithPlacement) => r.placement.position
  return [...stored, ...drawn].sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0))
}

/**
 * The rows under `at` to `depth`, each as `shape` reads it, with how many
 * places it has when more than one: for a day, the rows it draws among its
 * own, each marked drawn, with the tags its copy would carry. A date with no
 * day yet lists the rows the day will draw.
 */
export function rowsWithDrawn(ctx: Ctx, at: string | { date: string }, depth: number, shape: (row: BlockWithPlacement) => object): unknown[] {
  const { id, drawn } = typeof at === 'string' ? { id: at, drawn: drawnOf(ctx, at) } : drawnOfDay(ctx, at.date)
  if (id === null) return []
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

/** The drawn rows a call's arguments name, by a kept id whole or by its start, that still wait for their copy, by the day that draws them. */
function namedIn(ctx: Ctx, args: Record<string, unknown>): Map<string, Set<string>> {
  const days = kept.get(ctx.db)?.days
  const ids = new Set<string>()
  const take = (value: unknown, deep: number): void => {
    if (typeof value === 'string' && ID_START.test(value)) {
      const found = [...(days?.keys() ?? [])].filter((id) => id.startsWith(value.toLowerCase()))
      if (found.length === 1) ids.add(present(found[0]))
    } else if (deep > 0 && value !== null && typeof value === 'object') {
      for (const v of Object.values(value)) take(v, deep - 1)
    }
  }
  if (days !== undefined && days.size > 0) take(args, 6)
  const drawnBy = new Map<string, Set<string>>()
  const named = new Map<string, Set<string>>()
  for (const id of ids) {
    const day = present(days?.get(id))
    let drawn = drawnBy.get(day)
    if (drawn === undefined) drawnBy.set(day, (drawn = new Set(drawnOfDay(ctx, day).drawn.map((d) => d.row.block.id))))
    if (!drawn.has(id)) continue
    const mine = named.get(day)
    if (mine === undefined) named.set(day, new Set([id]))
    else mine.add(id)
  }
  return named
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
  const at = clockNow()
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
  const named = namedIn(ctx, args)
  if (named.size === 0) return run()
  if (tool === undefined || tool.annotations.readOnlyHint) {
    const [first] = [...named.values()].flatMap((ids) => [...ids])
    throw AppError.invalidInput(
      `${present(first)} is a drawn node: a day shows it from its tag’s Template, and holds no copy of it yet. read_node lists it on its day, with the nodes under it, and a write that names it makes it the day’s own.`,
    )
  }
  const alone = tool.name === 'delete_node'
  // The day first when it has no block yet, then the copies, all in one transaction.
  const made = ctx.db.transaction(() =>
    [...named].flatMap(([day, ids]) => {
      const drawn = drawnOf(ctx, dayMade(ctx, day))
      return makeCopies(
        ctx,
        toCopy(
          drawn.filter((d) => ids.has(d.row.block.id)),
          drawn,
          alone,
        ),
      )
    }),
  )()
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
