// When History takes a version: a row left, History opened, and what makes one wait.
// Split out of workspace-session.ts (code health, CH3 step 4): the code is moved as it was,
// its shared names read from the open's context (`./context.ts`).
import { type SessionOpen } from './context.js'
import { buildsOwed } from '../services/built-settle.js'

export function installVersions(s: SessionOpen): void {
  // Leaving a row cuts a version (your answer, 2026-10-18): its edit is in
  // the index already, the window sends its last save first. A save still
  // waiting takes the cut; with none, what the saves wrote is committed now.
  // A text the last version holds commits nothing.
  s.cutVersion = () => {
    if (s.history === null || s.stopped) return
    // A rename's holders still behind: the cut waits for the catch-up (EA15b part 2c).
    if (s.dirty || s.timer !== null || s.flight !== null || s.saveOwed || s.versionWaits()) {
      s.cutAtSave = true
      return
    }
    s.history.commitPending()
  }

  /**
   * Whether History's next version waits: a rename's holders not all
   * written (EA15b part 2c), rows' text left to build (docs/plans/built-text.md,
   * D9), or a version owed that takes every file.
   */
  s.versionWaits = () => s.historyOwed || s.writer.labelsBehind() || (s.db.open && buildsOwed(s.db))

  // History opening lists what you just wrote: a save still waiting goes
  // now (through the merge, when the file changed outside Aleph), and its
  // version is committed before the list is read.
  s.settleVersion = async () => {
    if (s.history === null || s.stopped) return
    // Rows' text left to build goes first, and the save below takes it: no
    // version holds a tag's formula with its rows still to build (docs/plans/built-text.md, D9).
    await s.buildAll()
    s.settle()
    // A save that waits for changed files being read in the jobs process
    // goes now too: the read stops, and the save's own reload reads them here (EA15b part 4).
    if (s.saveOwed) s.stopReading()
    // One that meets a file changed outside Aleph as it lands writes nothing
    // and arms the save again (#90): the reload takes the edit in, once more.
    for (let tries = 0; tries < 2 && s.timer !== null; tries++) {
      clearTimeout(s.timer)
      s.timer = null
      s.saveOrMerge()
    }
    // A rename's holders reach the files first, a step a turn: no version
    // holds a file half caught up (EA15b part 2c).
    // A large write of your own that started in one of those turns goes
    // first (EA15b part 3): a step's save would land inside its transaction.
    while (!s.stopped && s.db.open && s.role.writing && !s.writing && s.writer.labelsDue()) {
      if (!s.catchUpNow(-Infinity, 1)) break
      await new Promise((resolve) => setImmediate(resolve))
    }
    if (s.stopped) return
    if (!s.versionWaits()) s.history.commitPending()
    await s.history.settled()
  }
}
