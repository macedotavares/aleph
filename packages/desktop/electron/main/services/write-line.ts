// A large write of your own, in slices (EA15b part 3,
// docs/plans/ea15-the-budgets.md).
//
// A write whose size a selection or a tag's use sets (a paste of a thousand
// rows, a selection's Delete, a tag deleted from the rows that carry it, the
// undo and redo of each) is written once, as steps: a generator whose every
// `yield` is a place it may pause. Below `LONG_ROWS` its call drives the
// generator to its end inside `db.transaction`, as a call always ran. From
// `LONG_ROWS` on, the session's write line runs it in slices: one
// transaction held open across ticks, on the session's own connection, a
// slice of steps a tick, the event loop turning between them, one commit at
// the end, and a rollback of everything when a step throws. The commit is a
// task of its own after the last slice, and the WAL's checkpoint another
// after it (EA15b part 4b, E44): SQLite checkpoints inside the commit that
// takes the WAL past `WAL_AUTOCHECKPOINT` pages, which was two thirds of a
// large commit, so the line turns that off for its commit and checkpoints
// in the next task, still held.
//
// Every other call waits its turn behind it, in the order made (`turn`): a
// window's calls, a connection's, a capture's filing. An answer therefore
// holds every call made before it, which is the window's rule, and nothing
// reads half a write.
//
// A reload from outside that goes in turns holds the line without a write
// (`reserve`, EA15b part 4b, step 7): each of its tries is a task of its
// own, and what a try read of the index must still stand when its plan
// runs. Every call waits as behind a large write, from the first turn to
// the landing, and a try's large write runs under the reservation, with its
// id, so the window's line stays one from the reading to the count.
//
// A write of your own can be cancelled from its first slice to its last
// (EA15d part 4, docs/plans/ea15d-waiting-screens.md, §4.2): `cancel` sets a
// flag the next slice reads before it runs, and the write rolls back as a
// refused one does, its end telling `cancelled`. A slice already running
// ends first. Once the last slice ran, the commit and the save take no
// cancel; nor does a reload from outside, whose files changed already.
//
// A write whose middle is work done off this process (a shared node's
// document, built in the jobs process: docs/plans/shared-node.md, step 6)
// yields a wait (`WriteWait`): its slice ends there, the transaction stays
// open and the line held, and its next step runs once the work settled. The
// work tells how far it has got through the line's own report. A cancel
// during the wait rolls the write back at once, and so does `finish`, which
// can't run the work to its end in its task: the write ends `cancelled`, and
// its caller stops the work.

import type { Database } from 'better-sqlite3'
import { LONG_WRITE_CANCELLED, LONG_WRITE_PROGRESS_MS, type LongWriteKind, type LongWriteOutcome, type LongWriteProgress, present } from '@aleph/shared'
import { WAL_AUTOCHECKPOINT } from '../db/index.js'
import { holdUnit } from '../db/transaction-units.js'
import type { Ctx, WriteLinePort, WriteSteps, WriteWait } from './context.js'

/** The line held for a reload's turns (`WriteLine.reserve`). */
export interface HeldLine {
  /** The number its reports carry, which a write under it takes (`WriteSteps.id`). */
  id: number
  /** A turn of the event loop: resolved in the next task. It tells the windows the reload is still reading, with no count. */
  pause(): Promise<void>
  /** The line is let go, once: the calls that waited run. */
  release(): void
}

/** Drives a write's steps to their end, in this task: the call in one go. A write that waits for work elsewhere (`WriteWait`) has no one go, and throws. */
export function runSteps<T>(steps: Generator<number | WriteWait, T, void>): T {
  let r = steps.next()
  while (r.done !== true) {
    if (typeof r.value !== 'number') throw new Error('A write that waits for work elsewhere runs through the write line alone.')
    r = steps.next()
  }
  return r.value
}

/**
 * `go` at its turn in the workspace's line, or at once where the index has
 * none (a test, a past version). For a write made outside `aleph:invoke`,
 * or after an `await`: without it the write could land inside a large
 * write's transaction, and go with it at a refusal.
 */
export function inLine<T>(ctx: Ctx, go: () => T): T | Promise<Awaited<T>> {
  return ctx.line === undefined ? go() : ctx.line.turn(go)
}

const fromEnv = (name: string, otherwise: number): number => {
  const given = process.env[name]
  const n = given === undefined || given === '' ? NaN : Number(given)
  return Number.isFinite(n) ? n : otherwise
}

/** The rows from which a write runs in slices. A row costs 0.5 to 1.6 ms at 100,000 blocks. */
export const LONG_ROWS = fromEnv('ALEPH_LONG_ROWS', 100)
/** What a slice takes on the main process, its steps and its change set together, ms. */
const SLICE_MS = fromEnv('ALEPH_SLICE_MS', 40)
/** The least time between two reports of a write's progress, ms: the window counts a write's length from it. */
const PROGRESS_MS = LONG_WRITE_PROGRESS_MS
/** A wait between two slices, ms, which the tests set to see a write half made. */
const SLICE_PAUSE_MS = fromEnv('ALEPH_SLICE_PAUSE_MS', 0)
/** The least a slice's steps get, however long the last change set took, ms. */
const STEPS_LEAST_MS = 5

/** What the session does around a large write. */
export interface WriteLineHooks {
  /** Whether a large write may start now: no save in flight, no take applying. */
  ready(): boolean
  /** A large write starts: what would write the index, or read it whole, is parked. */
  begin(): void
  /** It ended, committed or rolled back. */
  end(committed: boolean): void
  /** A slice's steps ran: its save is asked for and its change set sent. */
  changed(): void
  progress(p: LongWriteProgress): void
  /**
   * The WAL checkpointed after a large write's commit, off this process
   * (EA15b part 16, E95): the save thread's connection. Absent, as in
   * tests, or at quit, the line checkpoints here.
   */
  checkpoint?(): Promise<{ log: number; copied: number }>
}

/** The large write running now. */
interface Running {
  /** Its next slice, then its commit, then its checkpoint; with `rest`, everything left, in this task. */
  tick(rest: boolean): void
  /** The slice the event loop holds, taken back when the rest runs at once. */
  scheduled: { immediate: NodeJS.Immediate } | { timeout: NodeJS.Timeout } | null
  /** Its cancel, asked for: true when the write takes it, false once its last slice ran or for a kind that takes none. */
  cancel(id: number): boolean
}

/**
 * Whether a write of this kind can be cancelled: a reload from outside can't,
 * since its files changed already; a joined node's rows can't, since they
 * land when their owner lets this person in and would only land again; nor
 * can the copy kept of a node no longer shared (docs/plans/kept-copy.md),
 * which the next look at the shared nodes would only start again.
 */
const cancellableKind = (kind: LongWriteKind): boolean => kind !== 'outside' && kind !== 'join' && kind !== 'keep'

/** One a session: the line every call waits in, and the runner of a large write. */
export class WriteLine implements WriteLinePort {
  private running: Running | null = null
  /** Large writes that wait for the session (`ready`), each started by `resume`. */
  private readonly held: Array<() => void> = []
  /** The calls made meanwhile, in the order made. */
  private readonly waiting: Array<() => void> = []
  /** `finish` is running everything to its end, in one task. */
  private finishing = false
  private writes = 0
  /** The reservations held (`reserve`): no call runs while there is one. */
  private reserved = 0
  /** Each reservation held, by its id: whether the last word the windows heard under it was a write's own end. */
  private readonly reservations = new Map<number, { endTold: boolean }>()
  private readonly sliceMs: number
  private readonly pauseMs: number
  /**
   * The large writes whose commit turned the WAL's checkpoint off and whose
   * checkpoint hasn't ended: the commits checkpoint again once none is left,
   * so no call's commit pays for a large write's checkpoint.
   */
  private unchecked = 0

  constructor(
    private readonly hooks: WriteLineHooks,
    /** The tests' own slice and pause. */
    opts: { sliceMs?: number; pauseMs?: number } = {},
  ) {
    this.sliceMs = opts.sliceMs ?? SLICE_MS
    this.pauseMs = opts.pauseMs ?? SLICE_PAUSE_MS
  }

  /** A large write runs, or waits to start. */
  private get writing(): boolean {
    return this.running !== null || this.held.length > 0
  }

  /** Whether a call made now would wait: a large write runs or waits to start, the line is held for a reload's turns, or calls wait behind one. */
  get busy(): boolean {
    return this.writing || this.reserved > 0 || this.waiting.length > 0
  }

  /**
   * A call's turn: `go` runs at once when nothing runs, waits or is held.
   * Otherwise it joins the line and runs after everything before it, and
   * the promise is its answer.
   */
  turn<T>(go: () => T): T | Promise<Awaited<T>> {
    if (!this.busy) return go()
    return new Promise<Awaited<T>>((resolve, reject) => {
      this.waiting.push(() => {
        try {
          resolve(go() as Awaited<T>)
        } catch (err) {
          // why: the error goes to the caller's promise, which answers the call that waited in the line.
          reject(err)
        }
      })
    })
  }

  /**
   * The number for a report made outside the line: another device's take
   * (EA15d part 5) tells the windows how far it has got under an id of its
   * own, which no write of the session's takes.
   */
  nextId(): number {
    return ++this.writes
  }

  /**
   * Holds the line for a reload from outside that goes in turns (EA15b part
   * 4b, step 7): until `release()`, every call waits as behind a large
   * write, and `drain` runs none. A large write started meanwhile (`long`,
   * with the reservation's `id`) runs at once, as when nothing runs: it is
   * the reload's own. `pause()` ends a turn: it tells the windows the
   * reload is reading, with no count (`total: 0`), once every `PROGRESS_MS`
   * at most, and resolves in the next task. `release()` tells them its end,
   * unless a write under its id told its own last, and lets the calls that
   * waited run.
   */
  reserve(kind: LongWriteKind): HeldLine {
    const id = ++this.writes
    const state = { endTold: false }
    this.reserved++
    this.reservations.set(id, state)
    let told = -Infinity
    let released = false
    const report = (ended: boolean): void => {
      try {
        this.hooks.progress(ended ? { id, kind, done: 0, total: 0, ended, cancellable: false, blocking: true, outcome: 'done' } : { id, kind, done: 0, total: 0, ended, cancellable: false, blocking: true })
      } catch (err) {
        console.error('[org] a reload in turns could not report its progress:', err)
      }
    }
    return {
      id,
      pause: () => {
        const now = performance.now()
        if (!released && now - told >= PROGRESS_MS) {
          told = now
          state.endTold = false
          report(false)
        }
        return new Promise<void>(resolve => {
          if (this.pauseMs > 0) setTimeout(resolve, this.pauseMs)
          else setImmediate(resolve)
        })
      },
      release: () => {
        if (released) return
        released = true
        this.reserved--
        this.reservations.delete(id)
        if (!state.endTold) report(true)
        if (!this.finishing) setImmediate(() => { this.drain() })
      },
    }
  }

  /**
   * Runs `steps` in one transaction, a slice a tick; the promise is the
   * call's answer. `asCaller` wraps each slice in the window whose call it
   * is. Inside a transaction already open it runs in one go, and a step's
   * throw is thrown there, so that transaction rolls back. It waits for
   * the session to be ready, and for a large write running before it.
   * Under a reservation (`reserve`) it starts at once, as when nothing runs.
   */
  long<T>(db: Database, steps: WriteSteps<T>, asCaller: <R>(fn: () => R) => R): Promise<T> {
    // A step's throw goes to the transaction around it, which rolls back: a refused write is never half kept.
    if (this.running === null && db.inTransaction) return Promise.resolve(runSteps(steps.steps))
    return new Promise<T>((resolve, reject) => {
      const start = () => { this.start(db, steps, asCaller, resolve, reject) }
      /** Started now, or held for the session: a save in flight lands first, a take ends first. */
      const begin = () => {
        if (!this.finishing && !this.hooks.ready()) this.held.push(start)
        else start()
      }
      // Reached past `turn`, with a large write before it: next in the line.
      if (this.writing) this.waiting.unshift(begin)
      else begin()
    })
  }

  /**
   * Cancels the large write `id` (EA15d part 4): true when it takes the
   * cancel, which it does while it runs a write of your own and before its
   * last slice ran. Its next slice rolls it back and ends it `cancelled`,
   * its call refused with `LONG_WRITE_CANCELLED`. False for another write, a
   * reload from outside, one past its last slice, or none.
   */
  cancel(id: number): boolean {
    return this.running?.cancel(id) ?? false
  }

  /** The session may be ready again (a save landed, a take ended): a write held for it starts. */
  resume(): void {
    if (this.running !== null || this.held.length === 0 || !this.hooks.ready()) return
    present(this.held.shift())()
  }

  /**
   * At a quit, a switch or a close: the write running, one held and every
   * call waiting run to their end in this task, each large write among them
   * in one go, so the save that follows holds them all.
   */
  finish(): void {
    if (this.finishing) return
    this.finishing = true
    try {
      for (;;) {
        if (this.running !== null) this.running.tick(true)
        else if (this.held.length > 0) present(this.held.shift())()
        else if (this.waiting.length > 0) present(this.waiting.shift())()
        else break
      }
    } finally {
      this.finishing = false
    }
  }

  /** The calls that waited run, in order, until one of them is a large write: none while the line is held for a reload's turns. */
  private drain(): void {
    if (this.finishing) return
    while (!this.writing && this.reserved === 0 && this.waiting.length > 0) present(this.waiting.shift())()
  }

  private start<T>(
    db: Database,
    steps: WriteSteps<T>,
    asCaller: <R>(fn: () => R) => R,
    resolve: (value: T) => void,
    reject: (err: unknown) => void,
  ): void {
    const { hooks } = this
    const id = steps.id ?? ++this.writes
    /** The reservation it runs under, when it took one's id. */
    const under = steps.id === undefined ? undefined : this.reservations.get(steps.id)
    const begun = performance.now()
    let slices = 0
    let longest = 0
    /** The longest slice: its number, and of its time its change set's. */
    let longestAt = { slice: 0, changed: 0 }
    let lastChanged = 0
    let done = 0
    let told = begun
    /** A cancel was asked for: the next slice rolls the write back. */
    let cancelAsked = false
    /** The work the write waits for (`WriteWait`), while it does: no step runs until it settles. */
    let waitingFor: WriteWait | null = null
    /** Whether a cancel can still roll it back: a write of your own, its last slice not yet run. */
    const cancellable = (): boolean => cancellableKind(steps.kind) && ended === null
    /**
     * Tells the windows how far it has got, at most every `PROGRESS_MS`, or at
     * once with `now`; its end with how it ended, at once.
     */
    const report = (outcome: LongWriteOutcome | false, now = false): void => {
      const at = performance.now()
      if (outcome === false && !now && at - told < PROGRESS_MS) return
      told = at
      // Its reservation tells no end after this write's own.
      if (under !== undefined) under.endTold = outcome !== false
      const progress = { id, kind: steps.kind, done, total: steps.total, blocking: true }
      try {
        hooks.progress(outcome === false ? { ...progress, ended: false, cancellable: cancellable() } : { ...progress, ended: true, cancellable: false, outcome })
      } catch (err) {
        console.error('[org] a large write could not report its progress:', err)
      }
    }
    const run: Running = {
      tick: () => {},
      scheduled: null,
      cancel: (asked) => {
        if (asked !== id || !cancellable()) return false
        cancelAsked = true
        // A write that waits has no slice coming to read the flag: one runs now.
        if (waitingFor !== null && run.scheduled === null) run.scheduled = { immediate: setImmediate(() => { run.tick(false) }) }
        return true
      },
    }
    /** The write is over: its answer first, then the calls that waited. */
    const leave = (): void => {
      this.running = null
      if (!this.finishing) setImmediate(() => { this.drain() })
    }
    /** This write's checkpoint is over: the commits checkpoint the WAL again, as they do outside a large write, once no other's is out. */
    const checkpointsBack = (): void => {
      if (--this.unchecked > 0) return
      this.unchecked = 0
      try {
        if (db.open) db.pragma(`wal_autocheckpoint = ${WAL_AUTOCHECKPOINT}`)
      } catch (err) {
        console.error("[org] the index's log could not be set to checkpoint again after a large write:", err)
      }
    }
    /** The commit turned the WAL's checkpoint off, and nothing has put it back yet. */
    let unchecked = false
    /** The write's one transaction as a unit, from its BEGIN to just before its COMMIT or ROLLBACK (`../db/transaction-units.ts`). */
    let letGo = (): void => {}
    /** Rolls everything back, refused by `err`: a step threw, the commit failed, or a cancel was asked for. */
    const fail = (err: unknown, outcome: 'failed' | 'cancelled' = 'failed'): void => {
      const rolling = performance.now()
      waitingFor = null
      letGo()
      try {
        if (db.inTransaction) db.exec('ROLLBACK')
      } catch (rollback) {
        console.error('[org] a large write could not be rolled back:', rollback)
      }
      const rolled = performance.now()
      if (unchecked) {
        unchecked = false
        checkpointsBack()
      }
      try {
        hooks.end(false)
      } catch (ending) {
        console.error('[org] a refused large write could not be ended:', ending)
      }
      if (outcome === 'cancelled') {
        // What a cancel cost: the rollback, then what the session does after it (the kept views cleared, every window told).
        const ms = (from: number, to: number) => String(Math.round(to - from))
        console.warn(
          `[org] a large write (${steps.kind}, ${String(steps.total)}) cancelled at ${String(done)}, after ${String(slices)} ${slices === 1 ? 'slice' : 'slices'}: ` +
            `its rollback ${ms(rolling, rolled)} ms, its end ${ms(rolled, performance.now())} ms`,
        )
      }
      report(outcome)
      reject(err)
      leave()
    }
    /** The steps' answer, once they ended: the commit follows in a task of its own, then the WAL's checkpoint in another (E44). */
    let ended: { value: T } | null = null
    /** The commit's end and its length, kept for the write's one log line, written once the checkpoint ran. */
    let committed: { at: number; ms: number } | null = null
    /** A slice ran from `start`: counted, and kept when it is the longest so far. */
    const sliceRan = (start: number): void => {
      slices++
      const took = performance.now() - start
      if (took > longest) {
        longest = took
        longestAt = { slice: slices, changed: lastChanged }
      }
    }
    /** A cancel asked for since the last slice: everything goes back, as at a refusal, before another slice runs. */
    const cancelledNow = (): boolean => {
      if (!cancelAsked) return false
      fail(new Error(LONG_WRITE_CANCELLED), 'cancelled')
      return true
    }
    /** The write waits for work elsewhere, which `finish` can't run to its end in its task: it rolls back, as at a cancel. */
    const stoppedWaiting = (): void => {
      fail(new Error(LONG_WRITE_CANCELLED), 'cancelled')
    }
    /** Whether the write waits for work elsewhere: no slice runs, and with `rest` it rolls back. */
    const stillWaiting = (rest: boolean): boolean => {
      if (waitingFor === null) return false
      if (rest) stoppedWaiting()
      return true
    }
    /** The steps run until `share` ms have passed since `start`, they end, or one waits: where they stopped. */
    const drive = (start: number, share: number): IteratorResult<number | WriteWait, T> => {
      let r = steps.steps.next()
      while (r.done !== true && typeof r.value === 'number' && performance.now() - start < share) {
        done = r.value
        r = steps.steps.next()
      }
      if (r.done !== true && typeof r.value === 'number') done = r.value
      return r
    }
    /**
     * A step yielded work it waits for: its count is told as the work tells
     * it, and the next slice runs once the work settled, however it did. With
     * `rest` there is no waiting, and the write rolls back.
     */
    const waitFor = (wait: WriteWait, rest: boolean): void => {
      if (rest) {
        stoppedWaiting()
        return
      }
      waitingFor = wait
      wait.told?.((n) => {
        if (waitingFor !== wait) return
        done = n
        report(false)
      })
      const resume = (): void => {
        if (waitingFor !== wait) return
        waitingFor = null
        if (this.running === run) run.tick(false)
      }
      void wait.settled.then(resume, resume)
    }
    /** After a slice that left steps to run: its count told, then the wait its last step asked for, or `next`, the slice after it. */
    const goOn = (stoppedAt: number | WriteWait, rest: boolean, next: () => void): void => {
      report(false)
      if (typeof stoppedAt !== 'number') waitFor(stoppedAt, rest)
      else if (!rest) next()
    }
    /**
     * The steps ended: a cancel the last slice took rolls the write back
     * (null); otherwise their answer, its count at its total, with no cancel
     * from here, which the windows hear at once.
     */
    const stepsEnded = (value: T): { value: T } | null => {
      if (cancelledNow()) return null
      const answer = { value }
      ended = answer
      done = steps.total
      report(false, true)
      return answer
    }
    run.tick = (rest: boolean): void => {
      if (run.scheduled !== null) {
        if ('immediate' in run.scheduled) clearImmediate(run.scheduled.immediate)
        else clearTimeout(run.scheduled.timeout)
        run.scheduled = null
      }
      /** The next task of the write: a slice, the commit or the checkpoint. */
      const next = (): void => {
        run.scheduled = this.pauseMs > 0 ? { timeout: setTimeout(() => { run.tick(false) }, this.pauseMs) } : { immediate: setImmediate(() => { run.tick(false) }) }
      }
      if (ended === null) {
        // A cancel first; a write that waits runs no slice, and is reached here by `finish` alone.
        if (cancelledNow() || stillWaiting(rest)) return
        const start = performance.now()
        // Steps for what the slice has left once its change set is paid for,
        // and a little at least.
        const share = rest ? Infinity : Math.max(Math.min(STEPS_LEAST_MS, this.sliceMs), this.sliceMs - lastChanged)
        let r: IteratorResult<number | WriteWait, T>
        try {
          r = asCaller(() => drive(start, share))
          // What the slice wrote is asked to be saved, and told to the windows, as a call's writes are.
          const at = performance.now()
          asCaller(() => { hooks.changed() })
          lastChanged = performance.now() - at
        } catch (err) {
          // why: fail rolls the write back and hands the error to the call's promise.
          fail(err); return
        }
        sliceRan(start)
        if (r.done !== true) {
          goOn(r.value, rest, next)
          return
        }
        ended = stepsEnded(r.value)
        if (ended === null) return
        // The commit is the next task: run with the last slice, it took that task past the budget.
        if (!rest) { next(); return }
      }
      if (committed === null) {
        const committing = performance.now()
        try {
          // The WAL's checkpoint leaves the commit: it is the task after this one.
          unchecked = true
          this.unchecked++
          db.pragma('wal_autocheckpoint = 0')
          letGo()
          db.exec('COMMIT')
        } catch (err) {
          // why: fail rolls the write back and hands the error to the call's promise.
          fail(err); return
        }
        const now = performance.now()
        committed = { at: now, ms: now - committing }
        done = steps.total
        try {
          hooks.end(true)
        } catch (err) {
          console.error('[org] a large write could not be ended:', err)
        }
        // The line stays held through the checkpoint, so no call's commit pays for it.
        if (!rest) { next(); return }
      }
      const checkpointing = performance.now()
      unchecked = false
      const told = `[org] a large write (${steps.kind}, ${steps.total}) ran in ${slices} ${slices === 1 ? 'slice' : 'slices'} over ${Math.round(committed.at - begun)} ms, ` +
        `the longest ${Math.round(longest)} ms (slice ${longestAt.slice}, its change set ${Math.round(longestAt.changed)} ms), its commit ${Math.round(committed.ms)} ms`
      if (hooks.checkpoint !== undefined && !rest) {
        // Off this process (EA15b part 16): the line goes now, and the
        // commits checkpoint again once the thread is done.
        hooks.checkpoint().then(
          ({ log, copied }) => { console.log(`${told}, its checkpoint ${Math.round(performance.now() - checkpointing)} ms on the save thread (${copied} of ${log} pages)`) },
          (err: unknown) => { console.error(`${told}; its checkpoint failed on the save thread, the next commit makes it:`, err) },
        ).finally(checkpointsBack)
        report('done')
        resolve(ended.value)
        leave()
        return
      }
      checkpointsBack()
      let checkpoint = ''
      try {
        db.pragma('wal_checkpoint(PASSIVE)')
        checkpoint = `, its checkpoint ${Math.round(performance.now() - checkpointing)} ms`
      } catch (err) {
        console.error("[org] the index's log could not be checkpointed after a large write:", err)
      }
      console.log(`${told}${checkpoint}`)
      report('done')
      resolve(ended.value)
      leave()
    }
    this.running = run
    try {
      hooks.begin()
      db.exec('BEGIN IMMEDIATE')
      letGo = holdUnit(db)
    } catch (err) {
      // why: fail ends the write and hands the error to the call's promise.
      fail(err); return
    }
    // The first slice runs in the call's own task; with the rest asked for, all of it.
    run.tick(this.finishing)
  }
}
