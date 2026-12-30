// The formulas that wait until writing pauses (backlog #1713,
// docs/plans/formula-item-keystroke.md, part 2), beside the formulas' keeper
// (`formula-kept.ts`).
//
// The keeper times each evaluation. When the last one of a formula took more
// than `slow` ms and a change set marks it stale, the formula is late: it
// keeps its value, and so does everything that reads it, so no value on
// screen is newer than one it came from. A second after the last change set
// that named a late formula, the late ones are worked out in 8 ms slices, one
// at least in each, and the windows hear the ones that changed.
//
// - A late formula is stale, so whatever works a formula out from it works it
//   out first: a value is never worked out from an old one. What shows a kept
//   value asks nothing (`FormulaKeeper.fact`); a reader outside the windows
//   has it worked out first (`settle`, `settleAll`).
// - One worked out early, by such a reader or for a formula whose own text
//   changed, is told with the pass that worked it out, or in the next turn of
//   the loop: a window never keeps the old value.
// - Its own text changed (`ownText`): worked out at once.
// - An evaluation that read a list or a column for the first time, or that a
//   read still out left pending, says nothing of what the next one costs, and
//   is not counted.
// - With no clock nothing is late: a keeper made for one read, or in a test.

import { cellKeyParts, type FormulaResult } from '@aleph/shared'
import type { Ctx } from './context.js'
import type { KeptF } from './formula-fields.js'
import { isColumnKey } from './formula-field-columns.js'
import { addChanged, type EntryOf, type Pass } from './formula-pass.js'
import { everyReader, type WhoReads } from './formula-readers.js'
import { SLICE_MS, Slice } from './formula-slices.js'
import type { WriteHold } from './write-hold.js'

/** After the last change set that named a late formula, how long before the late ones are worked out: what the kept searches wait (`session/kept.ts`). */
const LATE_SETTLE_MS = 1000
/** The cells of a slice whose nodes' slots are read together. */
const BATCH = 64

/** Runs `work` once, `ms` from now; what it gives calls it off. */
export type LateClock = (work: () => void, ms: number) => () => void

/** When a formula waits: the clock, and how long an evaluation takes at most to stay live, `SLICE_MS` ms. */
export interface LateOptions {
  readonly clock: LateClock
  readonly slow?: number
}

/** What the late formulas ask of the keeper. */
export interface LateHost {
  readonly entry: EntryOf
  readonly readers: WhoReads
  readonly gate: Pick<WriteHold, 'waiting'>
  /** A formula or a cell worked out, whatever it reads that is stale first. */
  evaluate(ctx: Ctx, f: KeptF): void
  /** The nodes' slots of the cells among `ids` read together while `work` runs. */
  together(ctx: Ctx, ids: Iterable<string>, work: () => void): void
  /** The end of a slice: the lists and the cells nothing reads any more, let go. */
  letGo(): void
  /** The formulas whose values changed outside a change set, to the windows. */
  heard(ids: readonly string[]): void
}

/** Whether a formula's own text is what a change set wrote: one of the formula `rows` it names, or a cell of a property in `defs`, whose formula changed. */
export function ownText(rows: readonly string[], defs: readonly string[]): (id: string) => boolean {
  const written = new Set(rows)
  return (id) => written.has(id) || (defs.length > 0 && defs.includes(cellKeyParts(id)?.def ?? ''))
}

/** The first `count` of `ids`. */
function firstOf(ids: Iterable<string>, count: number): string[] {
  const out: string[] = []
  for (const id of ids) {
    if (out.length === count) break
    out.push(id)
  }
  return out
}

/** An evaluation under way: when it began, what those within it took, and whether it read a list for the first time. */
interface Running {
  readonly start: number
  within: number
  first: boolean
}

/** The late formulas of a keeper. */
export class FormulaLate {
  /** The late ones, each stale; closed over who reads them. */
  private readonly waiting = new Set<string>()
  /** Those worked out early, each with the value the windows last heard. */
  private readonly early = new Map<string, FormulaResult | null>()
  /** Those whose last evaluation was slow. */
  private slow = new WeakSet<KeptF>()
  private readonly running: Running[] = []
  /** Calls off the pause, or the next slice; the telling of those worked out early. */
  private stopPause: (() => void) | null = null
  private stopTelling: (() => void) | null = null
  /** The context of the change set that made one late last. */
  private ctx: Ctx | null = null

  constructor(
    private readonly host: LateHost,
    private readonly options: LateOptions | null,
  ) {}

  /** How many wait. */
  get size(): number {
    return this.waiting.size
  }

  has(id: string): boolean {
    return this.waiting.has(id)
  }

  // --- the timing of an evaluation ---------------------------------------------------

  begin(): void {
    if (this.options !== null) this.running.push({ start: performance.now(), within: 0, first: false })
  }

  /** A list or a column read for the first time, for the evaluation under way. */
  firstRead(): void {
    const run = this.running.at(-1)
    if (run !== undefined) run.first = true
  }

  /** `f`'s evaluation ended, its value not yet set: how long it took by itself, unless `pending`; and one that waited, waits no more. */
  end(f: KeptF, pending: boolean): void {
    const run = this.running.pop()
    if (run === undefined) return
    const took = performance.now() - run.start
    const around = this.running.at(-1)
    if (around !== undefined) around.within += took
    if (!pending && !run.first) {
      if (took - run.within > (this.options?.slow ?? SLICE_MS)) this.slow.add(f)
      else this.slow.delete(f)
    }
    if (!this.waiting.delete(f.id)) return
    if (!this.early.has(f.id)) this.early.set(f.id, f.value)
    this.tellSoon()
  }

  // --- a pass -----------------------------------------------------------------------

  /**
   * The formulas of a closed `pass` that wait, and are left out of it: those
   * slow or waiting already, but for those whose text is what the change set
   * wrote (`own`), and everything that reads them. A computed column is no
   * value of its own and is walked through: its rows go stale at once, and
   * its readers wait. None waits in a pass that is no change set's (`own`
   * null): a read that landed, midnight.
   */
  leave(ctx: Ctx, pass: Pass, own: ((id: string) => boolean) | null): void {
    if (this.options === null || pass.stale.size === 0) return
    const waited = this.waiting.size === 0 ? [] : [...pass.stale].filter((id) => this.waiting.delete(id))
    if (own === null) return
    const late = this.lateOf(pass, waited, own)
    if (late.size === 0) return
    for (const id of late) if (!isColumnKey(id)) this.waiting.add(id)
    this.ctx = ctx
    this.pause(LATE_SETTLE_MS)
  }

  /**
   * The late ones of a pass, `waited` those that were already. One of these
   * may be fast, late for what it reads: it waits on, unless what it read is
   * worked out now for its own text, when all that wait are found again from
   * the slow ones.
   */
  private lateOf(pass: Pass, waited: readonly string[], own: (id: string) => boolean): Set<string> {
    const again = waited.some(own)
    const among = again ? new Set([...pass.stale, ...this.waiting]) : pass.stale
    const slow = [...among].filter((id) => this.isSlow(id))
    const late = new Set([...(again ? [] : waited), ...slow].filter((id) => !own(id)))
    // A set's iterator walks what is added to it as it goes.
    for (const id of late) for (const r of everyReader(this.host.readers, id)) if (among.has(r) && !own(r)) late.add(r)
    return late
  }

  /** `id` let go by the keeper: it waits no more, and one made under the same id is worked out as new. */
  forget(id: string): void {
    this.waiting.delete(id)
  }

  private isSlow(id: string): boolean {
    const f = this.host.entry(id)
    return f !== undefined && this.slow.has(f)
  }

  /** Those worked out early whose values changed, added to what the windows are told now. */
  told(changed: Set<string>): Set<string> {
    if (this.early.size === 0) return changed
    addChanged(changed, this.early, this.host.entry)
    this.early.clear()
    this.stopTelling?.()
    this.stopTelling = null
    return changed
  }

  /** The values the windows hold of those worked out early and not told yet, for a rebuild's end. */
  untold(): ReadonlyMap<string, FormulaResult | null> {
    return this.early
  }

  // --- the pause, and the readers that don't wait for it -------------------------------

  /** `id` worked out now, when it waits. */
  settle(id: string): void {
    if (this.waiting.has(id) && this.ctx?.db.open === true) this.work(this.ctx, id)
  }

  /** Every one that waits worked out now, for a read with no time to wait. */
  settleAll(): void {
    for (const id of this.waiting) this.settle(id)
  }

  /** Those waiting now worked out a slice a turn, for a read that can wait (the phone's snapshot), until `stop` says it is over. */
  async settleInTurns(stop: () => boolean): Promise<void> {
    // Each slice works one out at least: those that writing makes late meanwhile are left to what reads them.
    for (let left = this.waiting.size; left > 0 && this.waiting.size > 0 && !stop() && this.ctx?.db.open === true; left--) {
      this.slice(this.ctx)
      await new Promise((resolve) => setImmediate(resolve))
    }
  }

  /** The timers stopped: the session closes, or lets its index go. */
  cancel(): void {
    this.stopPause?.()
    this.stopPause = null
    this.stopTelling?.()
    this.stopTelling = null
  }

  /** The session goes on after a `cancel`: what waits is worked out after a pause, and what was not told is told. */
  goOn(): void {
    if (this.waiting.size > 0) this.pause(LATE_SETTLE_MS)
    if (this.early.size > 0) this.tellSoon()
  }

  /** Nothing late: the keeper lets everything go. */
  clear(): void {
    this.cancel()
    this.waiting.clear()
    this.early.clear()
    this.running.length = 0
    this.slow = new WeakSet()
    this.ctx = null
  }

  private pause(ms: number): void {
    this.stopPause?.()
    this.stopPause =
      this.options?.clock(() => {
        this.stopPause = null
        this.paused()
      }, ms) ?? null
  }

  /** Writing paused: one slice, and the next in a turn of its own. A large write of your own under way is waited for. */
  private paused(): void {
    const ctx = this.ctx
    if (ctx === null || !ctx.db.open || this.waiting.size === 0) return
    if (this.host.gate.waiting !== null) {
      this.pause(LATE_SETTLE_MS)
      return
    }
    this.slice(ctx)
    if (this.waiting.size > 0) this.pause(0)
  }

  /** The first ones waiting worked out, one at least, until the next would take the slice past its time; the windows told. */
  private slice(ctx: Ctx): void {
    const time = new Slice()
    while (this.waiting.size > 0 && !time.over) {
      const batch = firstOf(this.waiting, BATCH)
      this.host.together(ctx, batch, () => {
        // One read by another of the batch is worked out with it.
        for (const id of batch) if (this.waiting.has(id) && time.fits()) this.work(ctx, id)
      })
    }
    // Named first: a cell whose node no longer has the property is let go.
    this.tell()
    this.host.letGo()
  }

  private work(ctx: Ctx, id: string): void {
    const f = this.host.entry(id)
    if (f !== undefined) this.host.evaluate(ctx, f)
    // One gone since: deleted, or its node without the property.
    else this.waiting.delete(id)
  }

  private tellSoon(): void {
    this.stopTelling ??=
      this.options?.clock(() => {
        this.stopTelling = null
        this.tell()
      }, 0) ?? null
  }

  private tell(): void {
    const changed = this.told(new Set())
    if (changed.size > 0) this.host.heard([...changed])
  }
}
