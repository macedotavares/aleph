// Walks read from the log (TR3, docs/plans/trails.md): the day's Walks
// section and a node's Came by. The rules (`walk-rules.ts`) read the log
// anew each time, so a rule changed reads every walk under it at once; what
// a rule asks of a node (live, a step, a making that stands) is read from
// the index each time too.
//
// A closed walk's events never change, so they're kept once read, and each
// reading asks the log for the open walk's events alone.

import { WALK_RETENTION_DAYS, type KeptWalk, type ShownWalk } from '@aleph/shared'
import { getBlockRows } from './blocks.js'
import { nowMs, type Ctx } from './context.js'
import { readWalkFacts } from './walk-facts.js'
import type { WalkLog } from './walk-log.js'
import {
  WALK_RULES,
  compressWalk,
  lastWhere,
  onTheDay,
  splitWalks,
  walkTo,
  type CompressedStep,
  type CompressedWalk,
  type LoggedEvent,
} from './walk-rules.js'

const DAY_MS = 24 * 60 * 60 * 1000

/** Per log: the closed walks' events, and the first id the open walk may hold. */
const kept = new WeakMap<WalkLog, { closed: LoggedEvent[]; fromId: number }>()

/** The log's last 14 days, in order. */
function logEvents(log: WalkLog, now: number): LoggedEvent[] {
  const since = now - WALK_RETENTION_DAYS * DAY_MS
  const before = kept.get(log) ?? { closed: [], fromId: 0 }
  const byId = new Map<number, LoggedEvent>()
  for (const e of before.closed) if (e.at >= since) byId.set(e.id, e)
  // Read again, a folded action's last repeat with it.
  for (const e of log.events(since, before.fromId)) byId.set(e.id, e)
  const all = [...byId.values()].sort((a, b) => a.at - b.at || a.id - b.id)
  const last = splitWalks(all, WALK_RULES).at(-1)
  const open = last !== undefined && !last.closed ? last.events : []
  const openIds = new Set(open.map(e => e.id))
  kept.set(log, {
    closed: all.filter(e => !openIds.has(e.id)),
    // A span is written as it ends, its time its start: the smallest id is
    // where the open walk's events may begin.
    fromId: open.length > 0 ? Math.min(...openIds) : (all.at(-1)?.id ?? -1) + 1,
  })
  return all
}

function readWalks(ctx: Ctx): { walks: CompressedWalk[]; keptWalks: KeptWalk[] } {
  const log = ctx.walks
  if (log === undefined) return { walks: [], keptWalks: [] }
  const facts = readWalkFacts(ctx.db)
  const walks = splitWalks(logEvents(log, nowMs()), WALK_RULES)
    .map(w => compressWalk(w.events, WALK_RULES, facts))
    .filter((w): w is CompressedWalk => w !== null)
  return { walks, keptWalks: log.keptWalks() }
}

/** A walk as a door shows it, each step with its row; null when no stop has one. */
function show(
  ctx: Ctx,
  walk: CompressedWalk,
  steps: CompressedStep[],
  end: string,
  keptWalks: KeptWalk[],
): ShownWalk | null {
  // Every trail kept from it, the latest first: a trashed one reads as unkept.
  const trails = keptWalks.filter(x => x.key === walk.key && x.end === end).map(x => x.trailId)
  const rows = getBlockRows(ctx, [...steps.map(s => s.block), ...trails])
  const shown = steps.flatMap(s => {
    const row = rows.get(s.block)
    return row === undefined ? [] : [{ block: s.block, at: s.at, stop: s.stop, row }]
  })
  if (!shown.some(s => s.stop)) return null
  const trail = trails.find(id => rows.has(id))
  return {
    key: walk.key,
    at: walk.at,
    end,
    steps: shown,
    made: walk.endings.length > 0,
    kept: trail !== undefined ? rows.get(trail)! : null,
  }
}

/** The walks a day's Walks section lists: begun that day, newest first. */
export function dayWalks(ctx: Ctx, year: number, month: number, day: number): ShownWalk[] {
  const from = new Date(year, month - 1, day).getTime()
  const to = new Date(year, month - 1, day + 1).getTime()
  const { walks, keptWalks } = readWalks(ctx)
  return walks
    .filter(w => w.at >= from && w.at < to && onTheDay(w, WALK_RULES))
    .reverse()
    .flatMap(w => {
      const end = lastWhere(w.steps, s => s.stop)!.block
      const shown = show(ctx, w, w.steps, end, keptWalks)
      return shown === null ? [] : [shown]
    })
}

/** A node's Came by: the walks to it from the last 14 days, newest first. */
export function walksTo(ctx: Ctx, blockId: string): ShownWalk[] {
  const { walks, keptWalks } = readWalks(ctx)
  return walks.reverse().flatMap(w => {
    const steps = walkTo(w, blockId, WALK_RULES)
    const shown = steps === null ? null : show(ctx, w, steps, blockId, keptWalks)
    return shown === null ? [] : [shown]
  })
}

/** Remember a walk kept as a trail, after Keep made it. */
export function rememberKeptWalk(ctx: Ctx, keptWalk: KeptWalk): void {
  ctx.walks?.keep(keptWalk)
}
