// The walk rules (TR3, docs/plans/trails.md): how the raw log in `walks.db`
// reads as walks. Every rule is data, with a line on why, so a rule can be
// tried on the log before it ships (`scripts/walks.ts --rules`), and the
// functions below are pure: the log's events in, walks out, never stored.
// A changed rule reads the whole log anew at once, with nothing to migrate.
//
// The numbers are first guesses (your word, 2026-10-07: sessions while Aleph
// is being built aren't real use), tested on hand-written logs in
// `walk-rules.test.ts`, and tuned once Aleph is in real use.
//
// Nothing here reads the index or the log: what a rule needs to know about a
// node comes in as `WalkFacts`, so the replay script runs the same code over
// its own read-only connections.

import type { WalkEventKind } from '@aleph/shared'

export interface WalkRules {
  /**
   * Without input in Aleph this long, a walk ends: an idle stretch, the
   * window away, the screen locked or the machine asleep. A walk is a
   * stretch of work; a break of this length starts another.
   */
  breakMs: number
  /**
   * A step with no action stays as a stop after this much focus without
   * idle: long enough to have read the page, short of a glance on the way
   * through.
   */
  dwellMs: number
  /**
   * The walk to a node qualifies for Came by with this many stops before the
   * node. Fewer is a hop, which the path and Back already cover.
   */
  stopsBefore: number
  /** The day's Walks section lists walks of this many stops or more. */
  dayStops: number
  /** Writes that make nodes: the nodes in their `made`. */
  makesNodes: string[]
  /**
   * Writes that make a link, each with where the linked node is read: a
   * detail key, or `block` for the call's own node. A link counts for the
   * page it was made on.
   */
  makesLinks: Record<string, string>
}

export const WALK_RULES: WalkRules = {
  breakMs: 30 * 60_000,
  dwellMs: 20_000,
  stopsBefore: 3,
  dayStops: 3,
  // A row written, a node made from a link, rows pasted or duplicated.
  makesNodes: ['create_block', 'create_link_target', 'paste_rows', 'duplicate_rows'],
  makesLinks: {
    // A link typed into a row's text: the nodes its new links name.
    update_block: 'linked',
    // A node placed on the page: a clone is a link to where it lives.
    create_placement: 'block',
    link_unlinked_mention: 'to',
    // A value that names a node.
    add_property_value: 'ref',
  },
}

/** One row of `walk_events`, its detail parsed. */
export interface LoggedEvent {
  id: number
  at: number
  kind: WalkEventKind
  block: string | null
  page: string | null
  detail: Record<string, unknown> | null
}

/** What the rules need to know about a node, read from the index. */
export interface WalkFacts {
  /** A section's page, a calendar year, month or day, the schema: never a step. */
  neverStep(id: string): boolean
  /** The node is there: neither trashed nor gone. */
  live(id: string): boolean
  /** A made node that counts: live, with text. An emptied or undone row made nothing. */
  stands(id: string): boolean
}

/** A step, as the rules read it. */
export interface CompressedStep {
  block: string
  /** The first visit. */
  at: number
  stop: boolean
  /** Focus without idle on it, across every visit. */
  dwellMs: number
  /** Writes that counted for it, across every visit. */
  actions: number
}

/** Something made at one moment of a walk. */
export interface WalkEnding {
  at: number
  /** The step it was made on, when its page is one (a day's page is none). */
  step: number | null
  /** The nodes it made that stand. */
  made: string[]
  /** It made a link. */
  linked: boolean
}

export interface CompressedWalk {
  /** The walk's first event: its key. */
  key: number
  /** When it started. */
  at: number
  /** Its steps in order of first visit, the dropped ones too. */
  steps: CompressedStep[]
  endings: WalkEnding[]
}

/** The last item that passes, as `findLast` (ES2023, past this build's lib) finds it. */
export function lastWhere<T>(items: readonly T[], test: (item: T) => boolean): T | undefined {
  for (let i = items.length - 1; i >= 0; i--) if (test(items[i]!)) return items[i]
  return undefined
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

/** The latest moment an event shows input: a folded action's last repeat. */
function inputAt(e: LoggedEvent): number | null {
  switch (e.kind) {
    case 'view':
    case 'peek':
    case 'row':
    case 'history':
      return e.at
    case 'action':
      return Math.max(e.at, num(e.detail?.['last']) ?? e.at)
    case 'window':
      // The window brought back is attention; its leaving is none.
      return e.detail?.['focused'] === true ? e.at : null
    default:
      return null
  }
}

function systemWhat(e: LoggedEvent): unknown {
  return e.kind === 'system' ? e.detail?.['what'] : undefined
}

/**
 * The log, split into walks at its breaks: the workspace opening or
 * closing, recording turned off or on, and `breakMs` without input. Each
 * walk but the last is closed: what follows can't change it.
 */
export function splitWalks(events: LoggedEvent[], rules: WalkRules): Array<{ events: LoggedEvent[]; closed: boolean }> {
  const walks: Array<{ events: LoggedEvent[]; closed: boolean }> = []
  let current: LoggedEvent[] = []
  let lastInput: number | null = null
  const end = () => {
    if (current.length > 0) walks.push({ events: current, closed: true })
    current = []
    lastInput = null
  }
  for (const e of events) {
    const what = systemWhat(e)
    if (e.kind === 'open' || what === 'recording-on') end()
    const input = inputAt(e)
    if (input !== null) {
      if (lastInput !== null && e.at - lastInput >= rules.breakMs) end()
      lastInput = Math.max(lastInput ?? input, input)
    }
    current.push(e)
    if (e.kind === 'close' || what === 'recording-off') end()
  }
  if (current.length > 0) walks.push({ events: current, closed: false })
  return walks
}

/**
 * One walk's events read under the rules: its steps, each a stop or
 * dropped, and what it made. Null for a walk with no step.
 */
export function compressWalk(events: LoggedEvent[], rules: WalkRules, facts: WalkFacts): CompressedWalk | null {
  const first = events[0]
  if (first === undefined) return null
  const steps: CompressedStep[] = []
  const stepOf = new Map<string, number>()
  const endings: WalkEnding[] = []
  /** The step on screen, accruing dwell: a peek's while open, else the page's. */
  let current: number | null = null
  let page: number | null = null
  const peeks: Array<{ block: string; step: number | null }> = []
  /** The page each row last held the caret on: a text save can land on the next page. */
  const rowPage = new Map<string, string | null>()
  let attentive = true
  let lastT = first.at

  const visit = (block: string, at: number): number | null => {
    if (facts.neverStep(block) || !facts.live(block)) return null
    let i = stepOf.get(block)
    if (i === undefined) {
      i = steps.length
      steps.push({ block, at, stop: false, dwellMs: 0, actions: 0 })
      stepOf.set(block, i)
    }
    return i
  }
  const accrue = (t: number) => {
    if (t <= lastT) return
    if (current !== null && attentive) steps[current]!.dwellMs += t - lastT
    lastT = t
  }

  for (const e of events) {
    const d = e.detail ?? {}
    switch (e.kind) {
      case 'view':
        accrue(e.at)
        peeks.length = 0
        // The graph shows a node and opens no page of it.
        page = e.block !== null && d['section'] !== 'graph' ? visit(e.block, e.at) : null
        current = page
        break
      case 'peek':
        if (e.block === null) break
        accrue(e.at)
        if (d['open'] === true) {
          const step = visit(e.block, e.at)
          peeks.push({ block: e.block, step })
          current = step
        } else {
          const i = peeks.map(p => p.block).lastIndexOf(e.block)
          if (i >= 0) peeks.splice(i, 1)
          current = peeks.at(-1)?.step ?? page
        }
        break
      case 'idle':
        accrue(e.at)
        lastT = Math.max(lastT, e.at + (num(d['ms']) ?? 0))
        break
      case 'window':
        accrue(e.at)
        attentive = d['focused'] === true
        break
      case 'system': {
        accrue(e.at)
        const what = d['what']
        if (what === 'lock' || what === 'suspend') attentive = false
        if (what === 'unlock' || what === 'resume') attentive = true
        break
      }
      case 'row':
        if (e.block !== null) rowPage.set(e.block, e.page)
        break
      case 'action': {
        accrue(e.at)
        // An undo's or a redo's writes replay what was done, and a save that
        // only relabels links follows a rename elsewhere.
        if (d['step'] !== undefined || d['labels'] === true) break
        const channel = typeof d['channel'] === 'string' ? d['channel'] : ''
        const parent = typeof d['parent'] === 'string' ? d['parent'] : null
        const peek = lastWhere(peeks, p => p.block === e.block || p.block === parent)
        let step: number | null
        if (peek !== undefined) step = peek.step
        else if (channel === 'update_block' && e.block !== null && rowPage.has(e.block)) {
          const held = rowPage.get(e.block) ?? null
          step = held === null ? null : (stepOf.get(held) ?? null)
        } else step = page
        if (step !== null) steps[step]!.actions += 1
        const made = rules.makesNodes.includes(channel) && Array.isArray(d['made'])
          ? (d['made'] as unknown[]).filter((id): id is string => typeof id === 'string' && facts.stands(id) && !facts.neverStep(id))
          : []
        const key = rules.makesLinks[channel]
        const linkedTo = key === undefined ? null : key === 'block' ? e.block : d[key]
        const linked = Array.isArray(linkedTo) ? linkedTo.length > 0 : typeof linkedTo === 'string'
        if (made.length > 0 || linked) endings.push({ at: e.at, step, made, linked })
        break
      }
      default:
        break
    }
  }
  accrue(Math.max(lastT, events[events.length - 1]!.at))

  if (steps.length === 0) return null
  for (const s of steps) s.stop = s.actions > 0 || s.dwellMs >= rules.dwellMs
  return { key: first.id, at: first.at, steps, endings }
}

/**
 * The walk to a node, for its Came by: every step up to the latest thing
 * made on its page, or the latest that made the node, with the node itself
 * last. Null when nothing was made there, or when fewer than `stopsBefore`
 * stops came before it.
 */
export function walkTo(walk: CompressedWalk, node: string, rules: WalkRules): CompressedStep[] | null {
  const ending = lastWhere(walk.endings, e => (e.step !== null && walk.steps[e.step]!.block === node) || e.made.includes(node))
  if (ending === undefined) return null
  const before = walk.steps.filter(s => s.at <= ending.at && s.block !== node)
  if (before.filter(s => s.stop).length < rules.stopsBefore) return null
  const own = walk.steps.find(s => s.block === node)
  return [...before, own !== undefined ? { ...own, stop: true } : { block: node, at: ending.at, stop: true, dwellMs: 0, actions: 1 }]
}

/** The nodes whose Came by lists this walk. */
export function walkEnds(walk: CompressedWalk, rules: WalkRules): string[] {
  const candidates = new Set<string>()
  for (const e of walk.endings) {
    if (e.step !== null) candidates.add(walk.steps[e.step]!.block)
    for (const id of e.made) candidates.add(id)
  }
  return [...candidates].filter(id => walkTo(walk, id, rules) !== null)
}

/** Whether the day's Walks section lists the walk. */
export function onTheDay(walk: CompressedWalk, rules: WalkRules): boolean {
  return walk.steps.filter(s => s.stop).length >= rules.dayStops
}

/** The rules with a file's numbers and lists over them, for the replay script. */
export function withRules(over: Partial<WalkRules>): WalkRules {
  return { ...WALK_RULES, ...over, makesLinks: { ...WALK_RULES.makesLinks, ...over.makesLinks } }
}
