// A rename's catch-up (EA15b part 2c): the note in the folder, the holders' files written a few
// at a time, their landings, and what follows its end.
// Split out of workspace-session.ts (code health, CH3 step 4): the code is moved as it was,
// its shared names read from the open's context (`./context.ts`).
import { auditScope } from '../audit.js'
import { behindNote } from '../services/labels-behind.js'
import { readLabelsNoteText, renderLabelsNote, writeLabelsNote } from '../labels-note.js'
import { type LabelStep } from '../org-sync/org-writer.js'
import { type SessionOpen, WATCH_WAITS, WATCH_SETTLE_MS, recordedBlobs } from './context.js'
import { buildsOwed } from '../services/built-settle.js'
import { settleLeftTyping } from '../services/labels.js'

/**
 * Between two steps of a rename's catch-up, the files its holders' headings
 * are in written a few at a time once the writes pause (EA15b part 2c,
 * docs/plans/ea15-the-budgets.md): a turn for the windows' calls between.
 */
const CATCH_UP_GAP_MS = 20

export function installCatchUp(s: SessionOpen): void {
  /** The note of a rename's catch-up as the folder holds it (`labels-note.ts`); null until read, and while it is kept online only. */
  s.noteText = null
  /**
   * The note follows the index's list (EA15b part 2d,
   * docs/plans/ea15-the-budgets.md, decision 15): written by the computer
   * that writes the files, before the files of each save, so it names a
   * renamed node before any file shows its new name, and after the landing
   * that takes a node off the list. A rebuild from the files reads it. One
   * kept online only waits as it is (#1421): the folder's looks try again
   * (`./watch.ts`).
   */
  s.syncLabelsNote = () => {
    if (s.stopped || !s.db.open || !s.role.writing) return
    try {
      const text = renderLabelsNote(behindNote(s.db))
      const found = s.noteText ?? readLabelsNoteText(s.folder)
      s.noteText = typeof found === 'string' ? found : null
      if (typeof found !== 'string' || text === found) return
      s.noteText = writeLabelsNote(s.folder, text) ? text : null
    } catch (err) {
      console.error("[org] the note of a rename's catch-up could not be written:", err)
    }
  }

  /**
   * A rename's catch-up (EA15b part 2c, docs/plans/ea15-the-budgets.md):
   * once the writes pause, the files its holders' headings are in, a few
   * at a time (`OrgWriter.stepLabels`). A step renders and writes nothing
   * (part 2e): what the steps rendered lands in one save about once a
   * second, at eight files ahead, or at their end, and a large month at its end or past 64 Mi characters of pages (`landDue`, `landSteps`).
   * A write in between goes first, its save taking what they rendered too,
   * and the catch-up follows that save's landing.
   */
  /**
   * What a step waits for: a save to land, a read of changed files in the
   * jobs process (EA15b part 4) or a reload in turns (part 4b), whose
   * landing arms it (`afterReading`); and rows' text left to build
   * (docs/plans/built-text.md, D9), so the save that writes a built holder's
   * heading writes its label with it, whose end arms it (`./builds.ts`).
   */
  // A rename's typing an earlier session left waiting, in a crash, follows now, as a close would have made it (#2427):
  // the saves and the writer are installed, and no window has typed yet.
  settleLeftTyping({
    db: s.db,
    requestOrgSync: () => {
      s.requestOrgSync()
    },
  })

  const waits = () => s.dirty || s.timer !== null || s.flight !== null || s.saveOwed || s.taking || s.writing || s.reloading() || s.buildsDue()

  s.armCatchUp = (ms = CATCH_UP_GAP_MS) => {
    if (s.catchTimer !== null || s.stopped || !s.db.open || !s.role.writing) return
    if (!s.writer.labelsDue() && !s.writer.ahead()) {
      s.caughtUp(false)
      return
    }
    s.catchTimer = setTimeout(() => {
      auditScope('labels-catch-up', () => {
        s.catchTimer = null
        if (s.stopped || !s.db.open || s.current?.ctx.db !== s.db || !s.role.writing) return
        // A read of changed files in the jobs process (EA15b part 4), or a reload in turns (part 4b): the next step follows its landing (`afterReading`).
        if (waits()) return
        try {
          const at = performance.now()
          // A save that waited for the folder goes before any more steps.
          if (s.landWaited > 0) {
            landSteps(at)
            return
          }
          const step = s.writer.stepLabels()
          // No holder is left to render: what the steps rendered lands.
          if (step === null) {
            if (s.writer.ahead()) landSteps(at)
            else s.caughtUp(false)
            return
          }
          // A large month's steps are done: it lands before another month starts (E107).
          if (step === 'landing') {
            landSteps(at)
            return
          }
          logStep(step, at)
          if (step === 'rendered' && landDue(at)) {
            landSteps(performance.now())
            return
          }
          // A step writes nothing: the next follows.
          s.armCatchUp()
        } catch (err) {
          console.error('[org] a step of the catch-up after a rename failed:', err)
        }
      })
    }, ms)
  }

  /**
   * The catch-up's steps now, holding the process, landed as the timer's
   * are (`landDue`), each landing done before the next step: `steps` of
   * them at most, until `deadline` or the end. At a close, what they
   * rendered lands before it returns. What waits for the catch-up follows
   * if it ended; at a close, only History.
   */
  s.catchUpNow = (deadline: number, steps = Infinity, closing = false): boolean => {
    if (s.stopped || !s.db.open || !s.role.writing) return false
    if (s.catchTimer !== null) clearTimeout(s.catchTimer)
    s.catchTimer = null
    s.settle()
    if (s.timer !== null) {
      clearTimeout(s.timer)
      s.timer = null
    }
    // A file changed outside Aleph goes first (LR1, F10): at a close the
    // next launch loads it and writes the rest; otherwise it loads now.
    if (closing) {
      if (s.outside().size > 0) return false
    } else {
      const found = s.reloadFromFile(false)
      if (found !== 'unchanged' && found !== 'reloaded') return false
    }
    if (s.dirty || s.writer.changed()) s.save()
    const land = (at: number) => {
      s.save('aleph', true, true, at)
      // Its landing armed the next step: this loop takes it.
      if (s.catchTimer !== null) clearTimeout(s.catchTimer)
      s.catchTimer = null
    }
    // At a close the catch-up goes on past its hold until one step has
    // rendered: a step that only read renders nothing (EA15b part 2d).
    let rendered = false
    for (let n = 0; n < steps; n++) {
      if (n > 0 && performance.now() >= deadline && (rendered || !closing)) break
      const at = performance.now()
      const step = s.writer.stepLabels()
      if (step === null) {
        if (s.writer.ahead()) land(at)
        break
      }
      if (step === 'landing') {
        land(at)
        continue
      }
      logStep(step, at)
      if (step !== 'rendered') continue
      rendered = true
      if (landDue(at)) land(performance.now())
    }
    // At a close, what the steps rendered lands before the process goes on.
    if (closing && s.writer.ahead()) land(performance.now())
    s.caughtUp(closing)
    return true
  }

  /**
   * Whether what the catch-up's steps rendered lands now (EA15b part 2e,
   * decision 9; E107): `OrgWriter.landDue`, counted from the first step
   * that rendered since the last save's render, `at` being the start of
   * the one that just did.
   */
  const landDue = (at: number): boolean => {
    s.aheadSince ??= at
    return s.writer.landDue(performance.now() - s.aheadSince)
  }

  /**
   * What the catch-up's steps rendered, landed in one save (EA15b part
   * 2e, F10): a file changed outside Aleph loads first, as before any
   * other save (LR1), and its reload's save takes what the steps rendered.
   */
  const landSteps = (at: number) => {
    const found = s.reloadFromFile(s.landWaited >= WATCH_WAITS)
    // A write still in progress outside: the save waits for it, and no step runs before it.
    if (found === 'wait') {
      s.landWaited++
      s.armCatchUp(WATCH_SETTLE_MS)
      return
    }
    s.landWaited = 0
    // A load that failed left the index as it was: the watch's next reload goes on.
    if (found === 'failed') return
    // The reload's own save took what they rendered; the next step follows.
    if (found === 'reloaded') {
      s.armCatchUp()
      return
    }
    if (s.writer.ahead()) s.save('aleph', false, true, at)
    else s.armCatchUp()
  }

  /** A step of the catch-up, as the log says it: none writes anything. */
  const logStep = (step: LabelStep, at: number) => {
    const ms = Math.round(performance.now() - at)
    const { rows, path, bytes, chars: drawn } = s.writer.stepRead
    if (step === 'rendered') {
      const { files, chars } = s.writer.aheadOf
      // The characters the step rendered: its holders' pages in a Library month (E107).
      console.log(
        `[org] a step of a rename's catch-up rendered ${rows} of its holders in ${ms} ms (${files} ${files === 1 ? 'file' : 'files'} ahead, ` +
          `${(chars / 1_048_576).toFixed(1)} M characters; ${(drawn / 1_048_576).toFixed(1)} M characters rendered)`,
      )
    } else if (step === 'gathered') console.log(`[org] a step of a rename's catch-up read ${rows} of its holders in ${ms} ms`)
    else
      console.log(
        `[org] a step of a rename's catch-up read ${String(path)}${step === 'primed' ? ' (cut)' : ''} (${(bytes / 1_048_576).toFixed(1)} MB) in ${ms} ms`,
      )
  }

  /**
   * Once every renamed node's holders are written (none deferred by a
   * typing either): History's version owed, over every file the index
   * records; the idle check, and the rebuild behind the window, that
   * waited for it.
   */
  s.caughtUp = (closing: boolean) => {
    // Rows' text left to build waits too: their steps call this at their end (`./builds.ts`).
    if (s.writer.labelsBehind() || (s.db.open && buildsOwed(s.db))) return
    if (s.historyOwed) {
      s.historyOwed = false
      // What the saves wrote meanwhile is in the records: one version takes it all.
      s.history?.dropPending()
      s.history?.catchUp(recordedBlobs(s.db), (path) => s.last.fileOf(path))
      if (!s.dirty) s.cutAtSave = false
    } else if (s.cutAtSave && !s.dirty && s.timer === null && s.flight === null) {
      s.cutAtSave = false
      s.history?.commitPending()
    }
    if (closing) return
    if (s.checkOwed) {
      s.checkOwed = false
      s.scheduleIdleCheck()
    }
    if (s.rebuildOwed) {
      s.rebuildOwed = false
      s.rebuildBehind()
    }
  }
}
