// The bases in the folder, kept by the document (`WorkspaceDocument`): written by the computer that writes the files,
// after the seed and again once a month, or once the logs since it pass 10 MB (EA13 §4, §6); looked at once by every
// computer for what they hold (backlog #2244, `base-look.ts`); and each computer's own logs taken away 90 days after
// their day, once a base holds them. A pack is written, and a base looked at, in the document's ticks.

import type { DeviceIdentity } from './device.js'
import { LOGS_KEPT_MS, PACK_BUCKETS, baseStamp, type BaseManifest, type DocumentFolder, type DocumentRecord, type LogFile } from './folder.js'
import { lookAtBase, looked } from './base-look.js'
import type { Lineage } from './lineage.js'
import type { BucketStore } from './store.js'

/** A base older than this is written again. */
const BASE_EVERY_MS = 30 * 24 * 3600 * 1000

/** Logs past the base this large have it written again. */
const BASE_PAST_BYTES = 10 * 1024 * 1024

/** What the upkeep asks of the document. */
export interface UpkeepHooks {
  identity: DeviceIdentity
  zone: string
  now: () => number
  /** Whether this computer writes the folder's shared files now (§6). */
  writes: () => boolean
  lineage: () => Lineage | null
  /** How far the index has taken each device's log (`heardVersion`). */
  heard: () => Record<string, readonly [day: string, end: number]>
  /** The document holds the base just written. */
  holdBase: (version: string) => void
}

export class BaseUpkeep {
  /** The base being written: the next pack, each device's last day of log it holds, the packs' sizes so far, and the bases this document held all of as it began. */
  private writing: { version: string; next: number; logs: Record<string, string>; sizes: number[]; taken: ReadonlySet<string> } | null = null
  /** The base being looked at, and the look, a bucket a step. */
  private looking: { version: string; steps: Generator<void, void, void> } | null = null
  /** Bases that would not read, or went as they were read: not looked at again before the next open. */
  private readonly unread = new Set<string>()
  /** Whether the log said once that this document, joined before lineages, writes no base. */
  private lineageless = false

  constructor(
    private readonly folder: DocumentFolder,
    private readonly store: BucketStore,
    private readonly at: UpkeepHooks,
  ) {}

  /** Whether a base is being written or looked at. */
  get busy(): boolean {
    return this.writing !== null || this.looking !== null
  }

  /** The next step of the base being written, else of the one being looked at. */
  step(): void {
    if (this.writing !== null) this.writeStep()
    else if (this.looking !== null) this.lookStep(this.looking)
  }

  /** A tick's work: a pack written, or the look gone on with while there is `time`. */
  tick(time: () => boolean): void {
    if (this.writing !== null) this.writeStep()
    else while (this.looking !== null && time()) this.lookStep(this.looking)
  }

  /** Whether a whole base in the folder may hold what this document lacks: one not looked at yet, or found to and not taken. */
  waits(): boolean {
    return this.looking !== null || looked(this.store).lacks !== null || this.nextBase() !== null
  }

  /** A whole base this computer hasn't looked at begun, with none under way and nothing found still to take. True when one was. */
  look(): boolean {
    if (this.looking !== null || looked(this.store).lacks !== null) return false
    const base = this.nextBase()
    if (base === null) return false
    this.looking = { version: base.version, steps: lookAtBase(this.folder, this.store, base, this.dayOf(this.at.now())) }
    return true
  }

  private nextBase(): BaseManifest | null {
    return this.folder.nextBase(this.store.meta('seed'), new Set([...looked(this.store).taken, ...this.unread]))
  }

  private lookStep(look: NonNullable<BaseUpkeep['looking']>): void {
    try {
      if (look.steps.next().done !== true) return
      const { lacks } = looked(this.store)
      if (lacks !== null)
        console.log(`[document] base ${lacks.version} holds what this document lacks, in ${String(lacks.buckets.length)} buckets: the next take takes it`)
    } catch (err) {
      this.unread.add(look.version)
      console.error(`[document] base ${look.version} could not be looked at:`, err)
    }
    this.looking = null
  }

  /**
   * The base written again by the computer that writes the files (§4, §6)
   * when there is none, it's a month old, or the devices' logs past it pass
   * 10 MB. On every computer, its own logs go after 90 days (`dropLogs`).
   */
  keep(): void {
    if (this.writing !== null) return
    if (this.at.writes()) {
      const base = this.folder.latestBase(this.at.lineage() ?? undefined)
      if (base === null || this.at.now() - base.made > BASE_EVERY_MS || this.pastBase(base) > BASE_PAST_BYTES) {
        this.start()
        return
      }
    }
    this.dropLogs()
    this.store.forgetOwnTextsBefore(this.at.now() - LOGS_KEPT_MS)
  }

  /** The bytes of every device's logs past `base`. */
  private pastBase(base: BaseManifest): number {
    let past = 0
    for (const device of [this.at.identity.id, ...this.folder.others()]) {
      const held = base.logs[device] ?? ''
      for (const l of this.folder.logs(device)) if (l.day > held) past += l.size
    }
    return past
  }

  /**
   * This computer's own logs of more than 90 days ago (#2244): one the newest
   * base looked at holds all of goes. One it lacks never reached the computer
   * that wrote it, whatever its manifest claims: what it holds is written
   * again into the newest log, a file the sync service has yet to bring, and
   * only then does it go. So a log that never arrives is one log's worth of
   * bytes, and never keeps those after it. One no base was asked about, or
   * that changed since, waits for the next look.
   */
  private dropLogs(): void {
    const old = this.dayOf(this.at.now() - LOGS_KEPT_MS)
    const { logs } = looked(this.store)
    for (const log of this.folder.logs()) {
      if (log.day >= old) return
      const verdict = logs[log.day]
      if (verdict === undefined || (log.away === undefined && log.size !== verdict.size)) continue
      if (!verdict.held && !this.writtenAgain(log)) continue
      this.folder.removeLog(log.path)
    }
  }

  /** A past log's records written again into the newest one; false for one kept online only, which is not read here. */
  private writtenAgain(log: LogFile): boolean {
    if (log.away !== undefined) return false
    const { records, seed } = this.folder.readLog(log.path)
    this.folder.append(records, this.at.now(), this.at.zone, seed ?? this.at.lineage()?.seed ?? null)
    console.warn(`[document] the workspace's base lacks this computer's log of ${log.day}: written again in its newest log`)
    return true
  }

  private dayOf(at: number): string {
    return this.folder.logFile(at, this.at.zone).day
  }

  /** The base begun, naming how far it holds each device's log: as far as the index has taken it. A day before that whose log never came goes unseen, so no log goes by these days (`dropLogs`). */
  start(): void {
    if (this.at.lineage() === null) {
      if (!this.lineageless) console.warn('[document] this document has no lineage; it writes no base')
      this.lineageless = true
      return
    }
    const now = this.at.now()
    const logs = Object.fromEntries(Object.entries(this.at.heard()).map(([device, [day]]) => [device, day]))
    logs[this.at.identity.id] ??= this.dayOf(now)
    const version = `${baseStamp(now)}-${this.at.identity.id.slice(0, 8)}`
    this.writing = { version, next: 0, logs, sizes: [], taken: new Set(looked(this.store).taken) }
    this.folder.beginBase(version)
  }

  private writeStep(): void {
    const b = this.writing
    if (b === null) return
    // The role given up meanwhile: the next writer writes it.
    if (!this.at.writes()) {
      this.writing = null
      this.folder.dropBase(b.version)
      return
    }
    const pack = b.next
    const records: DocumentRecord[] = []
    for (const bucket of this.store.stored(pack * PACK_BUCKETS, (pack + 1) * PACK_BUCKETS)) {
      const whole = this.store.snapshot(bucket)
      if (whole === null) continue
      records.push([bucket, whole.snapshot])
      if (whole.pending !== undefined) records.push([bucket, whole.pending])
    }
    b.sizes.push(this.folder.writePack(b.version, pack, records))
    b.next++
    if (b.next * PACK_BUCKETS < this.store.n) return
    this.writing = null
    const lineage = this.at.lineage() ?? { seed: '', at: 0 }
    this.folder.finishBase(
      {
        version: b.version,
        buckets: this.store.n,
        packs: Math.ceil(this.store.n / PACK_BUCKETS),
        made: this.at.now(),
        by: this.at.identity.id,
        logs: b.logs,
        sizes: b.sizes,
        seed: lineage.seed,
        seededAt: lineage.at,
      },
      b.taken,
    )
    this.at.holdBase(b.version)
  }
}
