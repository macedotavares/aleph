// The builds the drain left (docs/plans/built-text.md, D9, stage 3): a
// whole tag's rows, after its formula, its fields, its Extends, its switch
// or the numbers changed, and the rows past a drain's 500, settled a step at
// a time (`stepBuilds`, 8 ms of builds a step) once your writes have paused,
// so typing a formula rewrites no heading at each key. Each step's writes
// reach the windows in a change set and the files in the next save, which
// lands a second after the first step it hasn't taken. A rebuild long
// enough shows a quiet line with its count (`BuildLine`), which blocks
// nothing. History's next version waits for the log to empty
// (`versionWaits`), and the quit runs steps for part of its hold; what is
// left stays logged, and the next open settles it.

import { auditScope } from '../audit.js'
import { notifyGraphChanged, sendLongWrite } from '../ipc/graph-changed.js'
import { buildsLeft, buildsToStep, stepBuilds } from '../services/built-settle.js'
import { ORG_FLUSH_DEBOUNCE_MS, type SessionOpen } from './context.js'
import { BuildLine } from './build-line.js'

/** Between two steps: a turn for the windows' calls. */
const BUILD_GAP_MS = 20

export function installBuilds(s: SessionOpen): void {
  /** The next step; null when none is armed. */
  s.buildTimer = null
  /** When your last write from a window was made: the steps wait a second past it. */
  s.gestureAt = -Infinity
  s.buildLine = new BuildLine(sendLongWrite, () => s.line.nextId())

  /** Whether the steps have rows or tags to settle in the index open now. */
  s.buildsDue = () => s.db.open && buildsToStep(s.db)

  /** A step's writes: the windows hear them, and the files take them in a save a second after the first one not taken. */
  const wrote = () => {
    s.markDirty()
    saveSteps(s)
    notifyGraphChanged()
  }

  /** The steps' end with nothing to land: a rename's catch-up, which waited for them, goes on, or History takes its version. */
  const caughtUp = () => {
    if (s.writer.labelsDue()) s.armCatchUp()
    else s.caughtUp(false)
  }

  /** The steps, `ms` from now, unless they are armed or have nothing to build. */
  s.armBuilds = (ms = BUILD_GAP_MS) => {
    if (s.buildTimer !== null || s.stopped || !s.buildsDue()) return
    s.buildTimer = setTimeout(() => {
      auditScope('built-text-steps', () => {
        s.buildTimer = null
        if (s.stopped || !s.db.open || s.current?.ctx.db !== s.db) return
        // Your writes go first: the steps follow once they have paused.
        const quiet = performance.now() - s.gestureAt
        if (quiet < ORG_FLUSH_DEBOUNCE_MS) {
          s.armBuilds(ORG_FLUSH_DEBOUNCE_MS - quiet)
          return
        }
        // A take, a large write or a reload in turns: the steps follow them.
        if (s.taking || s.writing || s.reloading()) {
          s.armBuilds(ORG_FLUSH_DEBOUNCE_MS)
          return
        }
        try {
          const { settled, more } = stepBuilds(s.db)
          if (settled > 0) wrote()
          if (more) {
            s.buildLine.counting(settled, buildsLeft(s.db))
            s.armBuilds()
            return
          }
          s.buildLine.counting(settled, 0)
          s.buildLine.end('done')
          // With writes still to land, their save's landing gives History its version and the catch-up its next step (`afterFlight`, `armCatchUp`); with none, now.
          if (!s.dirty && s.timer === null && s.flight === null) caughtUp()
        } catch (err) {
          // What is logged stays logged: the steps try again after a pause, and the next open if not.
          console.error('[built-text] a step of the builds failed:', err)
          s.buildLine.end('failed')
          s.armBuilds(ORG_FLUSH_DEBOUNCE_MS * 5)
        }
      })
    }, ms)
  }

  installBuildsNow(s)
}

/** The steps held in the process: at the quit, and as History opens. */
function installBuildsNow(s: SessionOpen): void {
  /**
   * The steps now, holding the process, until `deadline` (one step when it
   * has passed) or the end: at the quit before its save, and as History
   * opens. What they wrote is marked for the caller's save; what is left
   * follows in the timer's steps.
   */
  s.buildNow = (deadline: number) => {
    if (s.stopped || !s.db.open) return false
    if (s.buildTimer !== null) clearTimeout(s.buildTimer)
    s.buildTimer = null
    let more: boolean
    try {
      more = stepsUntil(deadline)
    } catch (err) {
      console.error('[built-text] the builds held in the process failed:', err)
      s.armBuilds(ORG_FLUSH_DEBOUNCE_MS * 5)
      return false
    }
    if (more) s.armBuilds()
    else s.buildLine.end('done')
    return more
  }

  /** Steps until `deadline`, at least one: whether rows are left. Their writes are marked for the next save, and the windows hear them. */
  const stepsUntil = (deadline: number): boolean => {
    for (;;) {
      const { settled, more } = stepBuilds(s.db)
      if (settled > 0) {
        s.markDirty()
        notifyGraphChanged()
      }
      if (!more || performance.now() >= deadline) return more
    }
  }

  /** Every row left to build, a step a turn, then a save armed for what they wrote: as History opens. A large write of your own goes first. */
  s.buildAll = async () => {
    while (!s.stopped && s.db.open && !s.writing && s.buildNow(-Infinity)) await new Promise((resolve) => setImmediate(resolve))
    if (!s.stopped && s.dirty) saveSteps(s)
  }
}

/**
 * The save that takes the steps' writes, a second from now, unless one is
 * armed. One that comes due while a save flies follows its landing
 * (`armSave`): the flight rendered before the step wrote, and its landing
 * saves nothing more unless a save was owed.
 */
function saveSteps(s: SessionOpen): void {
  if (s.timer === null) s.armSave(ORG_FLUSH_DEBOUNCE_MS)
}
