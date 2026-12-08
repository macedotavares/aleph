// The idle check (EA12a): the files the saves wrote, rendered again from the index and compared,
// here or in the jobs process.
// Split out of workspace-session.ts (code health, CH3 step 4): the code is moved as it was,
// its shared names read from the open's context (`./context.ts`).
import { auditScope } from '../audit.js'
import { renderFolder } from '../org-sync/sync.js'
import { renderFiles } from '../org-sync/file-scope.js'
import { FilesCarry } from '../org-sync/files-carry.js'
import { blobId, leftOut, readOrgFileRecords } from '../org-file-state.js'
import { unwrittenBeside } from '../workspace-trash.js'
import { labelsDeferred } from '../services/labels.js'
import { isUnread } from '../workspace-folder.js'
import { type SessionOpen } from './context.js'

/** How long after a save, with no write since, the idle check renders the files it wrote (EA12a). */
const IDLE_CHECK_MS = 30_000

export function installCheck(s: SessionOpen): void {
  /**
   * The idle check (EA12a): the files the saves wrote since it last ran,
   * each rendered alone from the index (`renderFiles`), whole and without
   * the writer's model, compared with what each was given; and the trash
   * file rendered afresh. A file apart, or files a render alone can't
   * scope, take the full render, which writes what it finds.
   */
  s.checkSaved = () => {
    const paths = [...s.savedSince]
    s.savedSince = new Set()
    const alone = paths.length === 0 ? new Map<string, string | null>() : renderFiles(s.db, paths)
    if (alone === null) {
      checkFull()
      return
    }
    s.lastTrash = s.trashFile.check(new FilesCarry(s.db, alone))
    if (paths.length === 0) return
    const records = readOrgFileRecords(s.db)
    const apart = paths.filter((path) => {
      const text = alone.get(path) ?? null
      const record = records.get(path)
      return text === null ? record !== undefined : record?.blob !== blobId(text)
    })
    if (apart.length > 0) checkFull()
  }

  /**
   * A full render, compared with what each file was last given; the trash
   * file's too. A file the folder couldn't read is left out, as the saves'
   * checks leave it (#1345, #1361): its record is the file as last read, and
   * the index holds what Aleph keeps back for it until it reads again.
   */
  const checkFull = () => {
    const full = renderFolder(s.db)
    const trash = s.trashFile.check(full.written)
    s.lastTrash = trash
    const records = readOrgFileRecords(s.db)
    const changes = new Map<string, string | null>()
    for (const [path, text] of full.files) if (!isUnread(s.unread, path) && records.get(path)?.blob !== blobId(text)) changes.set(path, text)
    for (const path of records.keys()) if (!full.files.has(path) && !isUnread(s.unread, path)) changes.set(path, null)
    if (changes.size === 0) return
    for (const [path, text] of changes) s.divergence(path, s.last.read(path) ?? '', text ?? '')
    s.commitNow(changes, trash, { all: unwrittenBeside(s.db, leftOut(s.db, full.written), trash) })
    // Written whole just now: nothing is left to check.
    s.savedSince = new Set()
  }

  s.scheduleIdleCheck = () => {
    if (s.idleTimer !== null) clearTimeout(s.idleTimer)
    s.idleTimer = setTimeout(() => {
      auditScope('idle-check', () => {
        s.idleTimer = null
        if (!s.db.open) return
        // A save on its way, or an outside edit the watcher will reload:
        // the check waits for the next quiet stretch. Another computer
        // writing the files checks them (EA13b). Changed files being read
        // in the jobs process, or a reload in turns: the check follows their
        // landing (EA15b part 4, part 4b).
        if (s.dirty || s.stopped || s.timer !== null || s.flight !== null || s.saveOwed || s.taking || s.writing || s.reloading() || !s.role.writing) return
        // A rename being typed, or its holders not all written: the files
        // keep the name from before it, which a render would find apart
        // (EA15b part 2). The check runs once the catch-up is done.
        if (labelsDeferred(s.db) || s.writer.labelsBehind()) {
          s.checkOwed = true
          return
        }
        if (s.outside().size > 0) return
        // The render runs in the jobs process (part 8d): its cost is the
        // files' size, and a clean check costs this process nothing.
        if (s.jobs !== undefined) {
          startCheckJob()
          return
        }
        try {
          s.checkSaved()
        } catch (err) {
          console.error('[org] the idle check failed:', err)
        }
        // A quiet stretch: what the saves wrote becomes a version.
        s.history?.commitPending()
      })
    }, IDLE_CHECK_MS)
  }

  /** The idle check's render, in the jobs process; what differs is rendered whole and committed here, as ever. */
  const startCheckJob = (): void => {
    if (s.jobs === undefined || s.checkRun !== null) return
    const gen = s.saveGen
    const run = s.jobs.run({ kind: 'check', dir: s.dir, paths: [...s.savedSince] })
    s.checkRun = run
    void run.done.then((result) => {
      if (s.checkRun !== run) return
      s.checkRun = null
      if (s.stopped || !s.db.open || s.current?.ctx.db !== s.db) return
      auditScope('idle-check', () => {
        // A rename's holders behind since it started: it runs again once they're written (EA15b part 2c).
        if (s.writer.labelsBehind()) {
          s.checkOwed = true
          return
        }
        // A write landed while the job read: the next quiet stretch checks again.
        if (gen !== s.saveGen || s.dirty || s.timer !== null || s.flight !== null || s.saveOwed || s.taking || s.writing || s.reloading() || !s.role.writing) {
          s.scheduleIdleCheck()
          return
        }
        if (!result.ok) {
          if (result.error !== 'stopped') console.error('[org] the idle check failed in the jobs process:', result.error)
          return
        }
        if (result.check?.clean === true) {
          s.savedSince = new Set()
        } else {
          // The folder was read before the job started, and the full
          // render writes every file its record calls apart: a file
          // changed outside Aleph while the job read is never written
          // over (LR1). The watch loads it, and its reload's landing asks
          // for the check again, which still holds the files to render.
          if (s.outside().size > 0) return
          console.error(`[org] the idle check found the index and the files apart (${result.check?.reason ?? 'no reason given'}); everything is rendered`)
          try {
            checkFull()
          } catch (err) {
            console.error('[org] the idle check failed:', err)
          }
        }
        // A quiet stretch: what the saves wrote becomes a version.
        s.history?.commitPending()
      })
    })
  }
}
