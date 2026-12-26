// The phone's session (M6, docs/plans/m6-phone-peer.md, step 7): one workspace
// open on a phone, as a device of it. It drives one `WorkspaceDocument` as
// `session/devices.ts` drives it on a computer that does not write the files,
// in the same order of calls, with three differences a phone brings:
//
// - It never seeds. With no document of its own it waits for a whole base in
//   the folder, and writes nothing there until it has one to join.
// - Its index is loaded from no file: the document is read into it, in parts,
//   once (the first read), and again whenever the load's version changes. The
//   index says it was read whole in the record a computer keeps of its files
//   (`org_file_state`): the load's version in `build`, and no hash, so the
//   files' signature the document reads from that record stays the one of an
//   index no file loaded. An index without the record was cut short, and is
//   started again from the document, which is kept.
// - Nothing here runs on a timer. The host calls `step` while the state says
//   more waits, and each call does one unit of work: a look for the base, the
//   first read, a take's import, a part of a take's landing, or a take in one
//   pass with what it leaves for the log. The document's own ticks are never
//   scheduled (`later` runs nothing): what they would do, a step does.
//
// The first read is one unit, the document's `open()`: its parts tell the
// session how far it is, and a stop between two keeps the parts written,
// which the next open starts again (the plan's decision 14).

import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { PHONE_ENGINE_VERSION, now as clockNow, type PhoneOpen, type PhonePhase, type PhoneState, type PhoneStep } from '@aleph/shared'
import { DB_FILENAME, openDatabase, removeIndex } from '../db/index.js'
import { statement } from '../db/statements.js'
import { deviceIdIn, type DeviceIdentity } from '../document/device.js'
import { WorkspaceDocument, documentSeeded } from '../document/document.js'
import { DocumentFolder } from '../document/folder.js'
import { runRejoinImport } from '../document/rejoin.js'
import { runTakeImport, type TakeImportJob } from '../document/take-import.js'
import { DocumentTriggers } from '../document/triggers.js'
import { readOrgFileState } from '../org-file-state.js'
import { LOAD_STAMP } from '../org-sync/load-version.js'

/** The records a part of the first read takes (the plan's decision 13). */
const READ_PART = 2000

/**
 * From how many bytes of unheard log a take is imported first and lands in
 * steps, a part a `step`: a computer's own threshold (`session/state.ts`,
 * `TAKE_JOB_BYTES`), below which a take runs in one pass.
 */
const TAKE_IN_STEPS_BYTES = 16 * 1024

/** The phone says it runs, in its device file, at most this often. */
const SEEN_EVERY_MS = 60_000

/** What the tests give in the host's place. */
export interface SessionHost {
  /** The clock; the engine's own unless given. */
  now?: () => number
  /** The records a part of the first read takes; 2,000 unless given. */
  part?: number
  /** Called after each part of the first read. */
  read?: (done: number, of: number) => void
  /** What a step of a take's landing measures its time by, in milliseconds; the engine's own unless given. */
  clock?: () => number
}

/** What a unit of work changed: the nodes it wrote, and whether every open page should ask again. */
interface Did {
  changed: string[]
  whole: boolean
}

const NOTHING: Did = { changed: [], whole: false }

/** A failure as the state says it, in one line. */
const reason = (err: unknown): string => (err instanceof Error ? err.message : String(err)).split('\n')[0] ?? ''

/**
 * The id of a phone whose host keeps none: made at the first open and kept
 * beside the index, in the file a computer keeps its own in. A computer's
 * own maker of it is not asked, since it reads the computer's name from the
 * system, where a phone's comes from its host.
 */
function keptId(data: string, name: string): string {
  const held = deviceIdIn(data)
  if (held !== null) return held
  const id = randomUUID()
  // Through a staged file renamed into place: a write cut short leaves no file, and the next open makes the id again.
  const path = join(data, 'device.json')
  writeFileSync(`${path}.writing`, `${JSON.stringify({ id, name }, null, 2)}\n`)
  renameSync(`${path}.writing`, path)
  return id
}

export class PhoneSession {
  private readonly now: () => number
  private phase: PhonePhase = 'no-base'
  private identity: DeviceIdentity | null = null
  private folder: DocumentFolder | null = null
  private index: Database | null = null
  private doc: WorkspaceDocument | null = null
  /** The first read still to run: whether the document is this phone's already, and is read into a new index (`intoIndex`), or is joined from the base. */
  private first: { intoIndex: boolean } | null = null
  /** While `waiting`: how many of the base's packs are here, once its manifest names them. */
  private waiting: { here: number; of: number } | null = null
  /** While `reading`: how far the first read is, from its first part on. */
  private reading: { done: number; of: number } | null = null
  private failure: string | null = null
  private heardAt: number | null = null
  /** The folder may hold what this session has not looked at: a base, or the others' logs. True at the open. */
  private due = true
  /** A take imported, landing in the index a part a step. */
  private landing = false
  /** When the phone last said it runs. */
  private saidAt = -Infinity
  private closed = false

  /** Opens the workspace in `ask.folder`, with the phone's index and document in `ask.data`. It throws nothing: what fails is the state's `failed`. */
  constructor(
    private readonly ask: PhoneOpen,
    private readonly host: SessionHost = {},
  ) {
    this.now = host.now ?? clockNow
    try {
      this.start()
    } catch (err) {
      // why: `fail` prints it and keeps its reason for the state, which is how the host hears of it.
      this.fail(err)
    }
  }

  /** The index, for the calls that read it; null before it is open, and once the session failed or closed. */
  get db(): Database | null {
    return this.index
  }

  /** The document, once the phone holds one whose first read ended. */
  get document(): WorkspaceDocument | null {
    return this.doc
  }

  state(): PhoneState {
    return {
      version: PHONE_ENGINE_VERSION,
      phase: this.phase,
      blocks: this.index?.open === true ? (statement(this.index, 'SELECT COUNT(*) FROM blocks', { pluck: true }).get() as number) : 0,
      heardAt: this.heardAt,
      ...(this.phase === 'waiting' && this.waiting !== null ? { waiting: this.waiting } : {}),
      ...(this.phase === 'reading' && this.reading !== null ? { reading: this.reading } : {}),
      ...(this.failure === null ? {} : { failure: this.failure }),
      more: !this.closed && this.more(),
    }
  }

  /** The folder changed, or may have: the next `step` looks at it. */
  folderChanged(): void {
    this.due = true
  }

  /** One unit of the work that waits. */
  step(): PhoneStep {
    if (this.closed) throw new Error('the session is closed')
    let did = NOTHING
    try {
      if (this.phase === 'no-base' || this.phase === 'waiting') this.lookAgain()
      else if (this.phase === 'reading') did = this.firstRead()
      else if (this.phase === 'ready' && this.doc !== null) did = this.work(this.doc)
    } catch (err) {
      // why: `fail` prints it and keeps its reason for the state this step answers with.
      this.fail(err)
    }
    return { state: this.state(), changed: did.changed, whole: did.whole }
  }

  /** What the phone wrote is in its document and its log, and both databases close. */
  close(): void {
    if (this.closed) return
    this.closed = true
    try {
      this.doc?.close()
    } catch (err) {
      console.error('[phone] the document could not be closed:', err)
    }
    this.doc = null
    if (this.index?.open === true) this.index.close()
    this.index = null
  }

  private more(): boolean {
    if (this.phase === 'reading') return true
    if (this.phase === 'ready') return this.landing || this.due
    // Waiting for a base: there is work once the folder changes.
    return this.phase !== 'failed' && this.due
  }

  // --- the open ------------------------------------------------------------------

  private start(): void {
    const { folder, data, device } = this.ask
    mkdirSync(data, { recursive: true })
    this.identity = { id: device.id ?? keptId(data, device.name), name: device.name }
    this.folder = new DocumentFolder(folder, this.identity.id)
    const seeded = documentSeeded(data)
    const built = this.openIndex(seeded)
    if (seeded && built) {
      const doc = this.makeDocument()
      try {
        doc.open()
      } catch (err) {
        doc.store.close()
        throw err
      }
      this.ready(doc)
    } else if (seeded) {
      // The document is this phone's already: it is read into the new index, with no base asked of the folder.
      this.toRead(true)
    } else {
      this.lookForBase()
    }
  }

  /**
   * The index opened, with the computers' schema. True when it holds a
   * whole read of this phone's document by this build's load. One a first
   * read left cut short, one another version of the load built, and one
   * whose document is gone are deleted, and a new one is opened.
   */
  private openIndex(seeded: boolean): boolean {
    const { data } = this.ask
    const had = existsSync(join(data, DB_FILENAME))
    let index: Database
    try {
      index = openDatabase(data)
    } catch (err) {
      // One this build can't upgrade, or one that won't open: it is derived, and built again.
      console.error('[phone] the index could not be opened; a new one is made:', err)
      removeIndex(data)
      index = openDatabase(data)
    }
    const built = seeded && readOrgFileState(index)?.loadVersion === LOAD_STAMP
    if (!built && had) {
      index.close()
      removeIndex(data)
      index = openDatabase(data)
    }
    this.index = index
    return built
  }

  private makeDocument(): WorkspaceDocument {
    if (this.index === null || this.identity === null) throw new Error('the session has no index')
    return new WorkspaceDocument(this.index, {
      dir: this.ask.data,
      folder: this.ask.folder,
      zone: this.ask.zone,
      // Nothing runs behind a call: a step does the document's work.
      later: () => {},
      now: this.now,
      writes: () => false,
      kind: 'phone',
      identity: this.identity,
      ...(this.host.clock === undefined ? {} : { clock: this.host.clock }),
      parts: {
        size: this.host.part ?? READ_PART,
        progress: (done, of) => {
          this.reading = { done, of }
          this.host.read?.(done, of)
        },
      },
    })
  }

  /** The folder's base looked at: whole, the first read is due; arriving, the phone waits and says how far it is; none, it says so. */
  private lookForBase(): void {
    if (this.folder === null) return
    const state = this.folder.baseState()
    if (state.kind === 'whole') {
      this.toRead(false)
      return
    }
    this.first = null
    // Looked at: nothing more to do until the folder changes.
    this.due = false
    if (state.kind === 'none') {
      this.phase = 'no-base'
      this.waiting = null
      return
    }
    // What a sync service keeps online only is asked for, as a computer waiting for its base asks (`base-wait.ts`).
    this.folder.askForBases(null)
    this.phase = 'waiting'
    this.waiting = state.total === null ? null : { here: state.here, of: state.total }
  }

  /** A step while no whole base is here: the folder is looked at again once it changed. */
  private lookAgain(): void {
    if (this.due) this.lookForBase()
  }

  private toRead(intoIndex: boolean): void {
    this.first = { intoIndex }
    this.phase = 'reading'
    this.waiting = null
    this.reading = null
    this.sayRunning()
  }

  // --- the first read ----------------------------------------------------------------

  /**
   * The document's open: the base joined where the phone holds no document,
   * and the document read into the index, in parts. A read that fails leaves
   * the index without its record, so the next open starts it again, and
   * nothing of it is read back into the document: its store closes as a
   * stop would leave it.
   */
  private firstRead(): Did {
    const index = this.index
    const first = this.first
    if (index === null || first === null || this.folder === null) throw new Error('the session has no read to run')
    // The base went since it was seen whole: the phone waits again.
    if (!first.intoIndex && this.folder.baseState().kind !== 'whole') {
      this.lookForBase()
      return NOTHING
    }
    const doc = this.makeDocument()
    try {
      doc.open(first.intoIndex ? { intoIndex: true } : {})
    } catch (err) {
      doc.store.close()
      // Nothing was joined, and no base is whole any more: the index is as it was, and the phone waits.
      if (!first.intoIndex && !documentSeeded(this.ask.data) && this.folder.baseState().kind !== 'whole') {
        new DocumentTriggers(index).uninstall()
        this.lookForBase()
        return NOTHING
      }
      throw err
    }
    // The index holds a whole read by this build's load, and no file's hash: the files' signature reads as before.
    statement(
      index,
      "INSERT INTO org_file_state (id, sha256, size, written_at, dirty, build) VALUES (1, '', 0, ?, 0, ?) " +
        'ON CONFLICT(id) DO UPDATE SET written_at = excluded.written_at, build = excluded.build',
    ).run(this.now(), LOAD_STAMP)
    this.ready(doc)
    return { changed: [], whole: true }
  }

  private ready(doc: WorkspaceDocument): void {
    this.doc = doc
    this.first = null
    this.phase = 'ready'
    this.reading = null
    this.waiting = null
    // What the logs gained meanwhile, and a take a stop left unlanded.
    this.due = true
    this.heardAt = this.lastHeard(doc, true)
    this.sayRunning()
  }

  private fail(err: unknown): void {
    console.error('[phone] the session failed:', err)
    this.phase = 'failed'
    this.failure = reason(err)
    this.first = null
    this.landing = false
    // A document mid-read is let go with nothing flushed, and the index with it.
    if (this.doc !== null) {
      try {
        this.doc.store.close()
      } catch (closing) {
        console.error('[phone] the document could not be let go:', closing)
      }
      this.doc = null
    }
    if (this.index?.open === true) this.index.close()
    this.index = null
  }

  // --- the others' writes ------------------------------------------------------------

  /**
   * A unit of work on a phone in step, in the order `session/devices.ts`
   * keeps: a take landing goes on; else, once the folder changed, a take a
   * stop left unlanded lands, then a base of another lineage is joined again,
   * then a large take is imported to land in steps, then a take runs in one
   * pass. What a take leaves this phone to write reaches its log in the same
   * step.
   */
  private work(doc: WorkspaceDocument): Did {
    if (this.landing) return this.land(doc)
    if (!this.due) return NOTHING
    this.sayRunning()
    if (doc.pendingTake()) {
      this.beginLanding(doc)
      return NOTHING
    }
    const rejoin = doc.rejoinDue()
    if (rejoin !== null) {
      this.importTake(doc, rejoin.version)
      return NOTHING
    }
    if (doc.takeBytesWaiting() >= TAKE_IN_STEPS_BYTES) {
      this.importTake(doc, null)
      return NOTHING
    }
    this.due = false
    let applied: ReturnType<WorkspaceDocument['take']>
    try {
      applied = doc.take()
    } catch (err) {
      // The next change in the folder takes it.
      console.error("[phone] another device's writes could not be taken:", err)
      return NOTHING
    }
    this.toLog(doc)
    if (applied === null) return NOTHING
    this.heardAt = this.lastHeard(doc, false)
    // A list or a settings row written names no node: every open page asks again.
    return { changed: [...new Set(applied.blocks)], whole: applied.lists > 0 || applied.settings > 0 }
  }

  /**
   * A take's import, or a rejoin's with `rejoin` the base's version, run here
   * as a computer with no jobs process runs a rejoin's: the document parked
   * while another connection writes its store, then the record landed.
   */
  private importTake(doc: WorkspaceDocument, rejoin: string | null): void {
    doc.park()
    const job: TakeImportJob = {
      kind: 'take',
      dir: this.ask.data,
      folder: this.ask.folder,
      deviceId: doc.identity.id,
      waiting: rejoin === null ? doc.takeImportAsk().waiting : [],
      ...(rejoin === null ? {} : { rejoin }),
    }
    let imported = false
    try {
      imported = (rejoin === null ? runTakeImport(job, () => {}) : runRejoinImport(job, () => {})).imported
    } catch (err) {
      console.error(
        `[phone] ${rejoin === null ? "another device's large change could not be imported" : "the workspace's document could not be joined again"}:`,
        err,
      )
    }
    if (imported) {
      this.beginLanding(doc)
      return
    }
    // Nothing to land: the next change in the folder looks again.
    doc.unpark()
    this.due = false
  }

  private beginLanding(doc: WorkspaceDocument): void {
    doc.park()
    if (doc.beginTakeApply()) {
      this.landing = true
      return
    }
    doc.unpark()
    this.due = false
  }

  /** One step of the take landing. Its last has every open page ask again, as a computer's windows hear one whole change. */
  private land(doc: WorkspaceDocument): Did {
    let step: ReturnType<WorkspaceDocument['takeStep']>
    try {
      step = doc.takeStep()
    } catch (err) {
      // The record stays: the next change in the folder, or the next open, lands the take again.
      console.error("[phone] another device's large change could not be applied:", err)
      this.landing = false
      doc.unpark()
      this.due = false
      return NOTHING
    }
    if (!step.done) return NOTHING
    this.landing = false
    doc.unpark()
    this.toLog(doc)
    this.heardAt = this.lastHeard(doc, true)
    return { changed: [...new Set(step.applied?.blocks ?? [])], whole: true }
  }

  /** What a take left this phone to write (a repair, a record its index reads otherwise) is in its document, and its log holds it. */
  private toLog(doc: WorkspaceDocument): void {
    if (!doc.pending()) return
    doc.settle()
    doc.saved()
  }

  /**
   * When another device last wrote something this phone holds: the latest
   * time of a log it has taken records from, as that device's file system
   * kept it, and with `base` the time the base it holds was made, where that
   * is later. Null for a phone that holds neither.
   */
  private lastHeard(doc: WorkspaceDocument, base: boolean): number | null {
    let at = base ? 0 : (this.heardAt ?? 0)
    for (const [, , heard] of doc.store.allHeard()) if (heard.offset > 0 && heard.mtime > at) at = heard.mtime
    if (base) {
      const held = this.folder?.latestBase() ?? null
      if (held !== null && held.version === doc.heldBase() && held.made > at) at = held.made
    }
    return at === 0 ? null : at
  }

  /** The phone's file in the folder says it runs, at most once a minute; what the document wrote there stays. */
  private sayRunning(): void {
    const { folder, identity } = this
    if (folder === null || identity === null) return
    const now = this.now()
    if (now - this.saidAt < SEEN_EVERY_MS) return
    this.saidAt = now
    try {
      folder.writeDevice({ ...folder.readDevice(identity.id), name: identity.name, kind: 'phone', seen: now })
    } catch (err) {
      console.error('[phone] the device file could not be written:', err)
    }
  }
}
