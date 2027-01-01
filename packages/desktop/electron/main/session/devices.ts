// What the other devices wrote (EA13): the phone's captures filed, and another computer's
// changes taken from its log, in one pass or in the jobs process and in steps.
// Split out of workspace-session.ts (code health, CH3 step 4): the code is moved as it was,
// its shared names read from the open's context (`./context.ts`).
import { auditScope } from '../audit.js'
import type { LongWriteOutcome } from '@aleph/shared'
import type { Ctx } from '../services/context.js'
import { TAKE_STEP_MS, TakeLine, afterTakeStep, deviceNameOf } from '../document/take-line.js'
import { asDevice, sendEverything, sendLongWrite } from '../ipc/graph-changed.js'
import type { Applied } from '../document/applier.js'
import { WorkspaceDocument } from '../document/document.js'
import type { BaseManifest } from '../document/folder.js'
import { runRejoinImport } from '../document/rejoin.js'
import type { TakeImportJob } from '../document/take-import.js'
import { takenOutTrash } from '../db/shared-rows.js'
import { roomsTaken } from '../sharing/manifest.js'
import { settingsTaken } from '../workspace-settings.js'
import { type SessionOpen, DOCUMENT_BACKLOG } from './context.js'
import { present } from '@aleph/shared'

/** After a change in the devices' folder, how long the watch waits for the rest of it (EA13b). */
const DEVICES_SETTLE_MS = 200

/** What a take wrote into the index, as its log line says it. */
function written(applied: Applied): string {
  const waiting = applied.waiting.length > 0 ? `, ${applied.waiting.length} lists waiting` : ''
  return `${applied.blocks.length} blocks, ${applied.lists} lists and ${applied.settings} settings written${waiting}`
}

export function installDevices(s: SessionOpen): void {
  /**
   * File the phone's captures (M2, docs/plans/m2-snapshot-and-captures.md).
   * A file changed outside Aleph loads first, and the reload starts the
   * intake again. What Aleph holds is saved and committed, then the filing
   * is saved at once: a version of its own, writer `phone`.
   */
  s.fileFromPhone = (file: (ctx: Ctx) => number): boolean => {
    const ctx = s.current?.ctx
    if (s.stopped || ctx?.db !== s.db || !s.db.open) return false
    // The computer that writes the files files them (EA13b); a take's
    // landing goes first (part 8c), and so does a large write of your own
    // with every call that waits behind it (EA15b part 3), and changed
    // files being read in the jobs process (part 4) or a reload in turns
    // (part 4b): a later pass files them.
    if (!s.role.writing || s.taking || s.writing || s.reloading() || s.line.busy) return false
    // In the line, as a window's call is: nothing waits, so it runs now.
    const filed = s.line.turn(() => {
      s.settle()
      if (s.outside().size > 0) return false
      if (s.timer !== null) clearTimeout(s.timer)
      s.timer = null
      if (s.dirty) s.save()
      if (!s.versionWaits()) s.history?.commitPending()
      if (file(ctx) === 0) return true
      // The filing asked for the debounced save: it is made now.
      if (s.timer !== null) clearTimeout(s.timer)
      s.timer = null
      s.save('phone')
      return true
    })
    return filed === true
  }

  /**
   * Who hears of the settings a take brought (EA13c): the windows, with the numbers among them where the take ran in
   * one pass (FX2), and the sharing service, of a shared node's stays (docs/plans/accepted-stay.md, R4), whose room it
   * follows, and of the rows the person moved out of a shared node, whose old rows it takes out of the Trash
   * (docs/plans/moved-out-row.md, 6.6): when the take brings the marks, and when it brings a Trash entry a mark names,
   * which another computer of theirs made before it heard of the move.
   */
  const tablesTaken = (tables: readonly string[], numbers: boolean): void => {
    if (tables.includes('workspace_settings')) {
      settingsTaken(s.folder)
      if (numbers) s.numbersMayHaveChanged()
    }
    const rooms = ['shared_stays', 'shared_stays_ended', 'shared_taken_out'].some((table) => tables.includes(table))
    if (rooms || (tables.includes('trash') && takenOutTrash(s.db).length > 0)) roomsTaken(s.folder)
  }

  /**
   * Another device's writes, from its log in the folder (EA13b,
   * docs/plans/ea13-devices-in-sync.md, §5): the document takes them and
   * writes into the index what they changed, which the save and the
   * windows then hear as any write's. A large change goes through the
   * jobs process and lands in ticks (EA15b part 8c).
   */
  s.takeFromDevices = (): void => {
    const ctx = s.current?.ctx
    if (s.stopped || s.document === null || ctx?.db !== s.db || !s.db.open) return
    // One take at a time, and none while a large write of your own runs (EA15b part 3), changed files are
    // read in the jobs process (part 4) or a reload runs in turns (part 4b), whose landing reloads the index: the next poll takes it.
    if (s.taking || s.writing || s.reloading()) return
    // A take the jobs process imported that nobody applied (a crash, a
    // quit mid-landing): applied now, in ticks.
    if (s.document.pendingTake()) {
      applyTake()
      return
    }
    // A writer handing the role over takes no other device's log meanwhile: its last writes land, then the role passes (E103).
    if (s.role.handingOver) return
    if (rejoinOrHold(s.document)) return
    if (s.jobs !== undefined && s.document.takeBytesWaiting() >= s.takeJobBytes) {
      startTakeJob()
      return
    }
    // A one-pass take first reads into the document everything this device
    // wrote and the translator has yet to read, in its own task: behind
    // many records it follows the translator's ticks, as a save does (part 7).
    if (s.document.backlog() > DOCUMENT_BACKLOG) {
      s.document.whenCaughtUp(s.takeFromDevices)
      return
    }
    const start = performance.now()
    let applied: ReturnType<WorkspaceDocument['take']>
    try {
      applied = s.document.take()
    } catch (err) {
      console.error("[document] another device's writes could not be taken:", err)
      return
    }
    // A run of the whole graph's places reach this computer by the files alone (EA14d, part 5).
    const placed = s.copies.checkPlaces()
    if (placed.length > 0) {
      console.log(`[places] took ${placed.length} ${placed.length === 1 ? 'group' : 'groups'} of the Graph's places from the folder`)
      asDevice(s.requestOrgSync)
    }
    if (applied === null || (applied.blocks.length === 0 && applied.lists === 0 && applied.settings === 0)) return
    console.log(`[document] took another device's writes in ${Math.round(performance.now() - start)} ms (${written(applied)})`)
    // The windows hear it as another device's (EA13b): a row being typed in follows it as a reload's.
    asDevice(s.requestOrgSync)
    tablesTaken(applied.tables, true)
  }

  /**
   * A computer whose document is apart joins the workspace's again once its
   * base is whole (#1378): true when the rejoin started. Until then what you
   * write stays on this computer, and the quiet line says so.
   */
  const rejoinOrHold = (document: WorkspaceDocument): boolean => {
    const rejoin = document.rejoinDue()
    if (rejoin !== null) {
      startRejoin(rejoin)
      return true
    }
    if (s.role.apart) {
      // The older lineage's base, asked for where a sync service keeps it online only (#1392).
      document.folder.askForBases(document.lineage())
      s.takeLine.holding()
    } else s.takeLine.release()
    return false
  }

  /** Another device's large change, as the windows' quiet line hears it (EA15d part 5): it never blocks the window. A take that ends without landing lets go of the document, and the line ends as `outcome` says. */
  s.takeLine = new TakeLine(sendLongWrite, () => s.line.nextId())
  const endTake = (outcome: LongWriteOutcome): void => {
    s.takeLine.end(outcome)
    s.taking = false
    s.document?.unpark()
    s.afterTaking()
  }

  /** The session goes on past a `cancel` that stopped a take's import (#2103): the take ends, and the next poll imports it again. One landing goes on by itself. */
  s.importStopped = (): void => {
    if (s.taking && s.document?.takeProgress() == null) endTake('cancelled')
  }

  /**
   * A large change's import, handed to the jobs process (part 8c): the session parks its
   * document work (one process writes `document.db` at a time) and the saves wait, the index keeping every edit.
   */
  const startTakeJob = (): void => {
    if (s.jobs === undefined || s.document === null) return
    s.taking = true
    s.document.park()
    const ask = s.document.takeImportAsk()
    s.takeLine.reading(ask.from)
    console.log("[document] another device's large change is imported in the jobs process")
    runTakeJob({ kind: 'take', dir: s.dir, folder: s.folder, deviceId: ask.deviceId, waiting: ask.waiting })
  }

  /**
   * A computer whose document is apart joins the workspace's again (#1378,
   * `rejoin.ts`), as a large take: imported in the jobs process, or here with
   * none, then landed in steps on the quiet line, naming the base's writer.
   */
  const startRejoin = (base: BaseManifest): void => {
    if (s.document === null) return
    s.taking = true
    s.document.park()
    s.takeLine.reading(deviceNameOf(s.document.folder, [base.by]))
    const job: TakeImportJob = { kind: 'take', dir: s.dir, folder: s.folder, deviceId: s.document.identity.id, waiting: [], rejoin: base.version }
    if (s.jobs !== undefined) {
      runTakeJob(job)
      return
    }
    let imported: boolean
    try {
      imported = runRejoinImport(job, () => {}).imported
    } catch (err) {
      console.error("[document] the workspace's document could not be joined again:", err)
      endTake('failed')
      return
    }
    if (imported) applyTake()
    else endTake('cancelled')
  }

  /** A take's import run in the jobs process, then landed. */
  const runTakeJob = (job: TakeImportJob): void => {
    if (s.jobs === undefined) return
    const run = s.jobs.run(job)
    s.takeRun = run
    void run.done.then((result) => {
      if (s.takeRun !== run) return
      s.takeRun = null
      if (s.stopped || s.current?.ctx.db !== s.db || !s.db.open) return
      if (!result.ok || result.take?.imported !== true) {
        const failed = result.ok === false && result.error !== 'stopped'
        if (failed) console.error("[document] another device's large change could not be imported:", result.error)
        endTake(failed ? 'failed' : 'cancelled')
        return
      }
      console.log(
        `[document] the jobs process imported another device's change (${result.take.records} records, ${result.take.bytes} bytes); the index takes it in ticks`,
      )
      applyTake()
    })
  }

  /** The imported take applied into the index, a slice a tick, the window answering between them. */
  const applyTake = (): void => {
    if (s.document === null) return
    s.taking = true
    s.document.park()
    const started = performance.now()
    if (!s.document.beginTakeApply()) {
      endTake('cancelled')
      return
    }
    const tick = (): void => {
      // A switch or a quit mid-apply: the record stays, and the next open applies the rest.
      if (s.stopped || s.current?.ctx.db !== s.db || !s.db.open) return
      auditScope('take-apply', () => {
        let step: ReturnType<WorkspaceDocument['takeStep']>
        try {
          step = present(s.document).takeStep(undefined, TAKE_STEP_MS)
        } catch (err) {
          console.error("[document] another device's large change could not be applied; the next open takes it up:", err)
          endTake('failed')
          return
        }
        // What the step wrote, told to the semantic index now: the change set of a call of yours made
        // while the take lands then names that call's rows alone, the landing's own one step's (part 7).
        const body = s.changes.drain()
        if (body !== null) s.semantic?.changed(body)
        s.takeLine.counting(present(s.document).takeProgress())
        if (!step.done) return void afterTakeStep(tick)
        landTake(step.applied, started)
      })
    }
    setImmediate(tick)
  }

  /**
   * The take's landing: the kept views read everything again, as after a
   * swap, and the windows hear one whole change (your answer of
   * 2026-11-15: the end lands everything).
   */
  const landTake = (applied: Applied | null, started: number): void => {
    const body = s.changes.drain()
    if (body !== null) s.semantic?.changed(body)
    s.clearKept()
    s.takeLine.end('done')
    s.taking = false
    s.document?.unpark()
    s.copies.checkPlaces()
    if (applied !== null) {
      console.log(`[document] took another device's large change in ticks in ${Math.round(performance.now() - started)} ms (${written(applied)})`)
      tablesTaken(applied.tables, false)
    }
    asDevice(s.requestOrgSync)
    sendEverything()
    s.afterTaking()
  }

  /**
   * The saves held back for a take, a large write or the document follow:
   * after a large write that waited for the take, and once the translator
   * has read what a save waited for (`DOCUMENT_BACKLOG`).
   */
  s.afterTaking = (): void => {
    if (s.stopped || s.taking || s.writing) return
    s.line.resume()
    if (s.writing) return
    if (s.saveOwed && s.flight === null && s.timer === null) {
      s.saveOwed = false
      s.armSave(0)
    }
  }
  s.devicesSoon = () => {
    if (s.devicesTimer !== null) clearTimeout(s.devicesTimer)
    s.devicesTimer = setTimeout(() => {
      auditScope('devices', () => {
        s.devicesTimer = null
        if (s.stopped || s.current?.ctx.db !== s.db) return
        s.takeFromDevices()
        if (s.flight === null && !s.taking && !s.writing && s.slicing === null) s.role.tick()
      })
    }, DEVICES_SETTLE_MS)
  }
}
