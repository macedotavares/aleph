// The quiet line for another device's large change (EA15d part 5,
// docs/plans/ea15d-waiting-screens.md, §4.3). A take whose log passes the
// job's threshold is imported in the jobs process and then lands in the
// index in steps; the window shows how far it has got in the toast's pill,
// and goes on working beside it. This module tells the windows, in the
// shape a large write of your own does (`LongWriteProgress`, kind `device`,
// `blocking: false`), under an id the write line hands out.
//
// Reading: the import runs in the job, nothing counted yet (`total: 0`).
// Counting: the landing's steps, `done` of `total` nodes, at most every
// `LONG_WRITE_PROGRESS_MS`. End: at once, with how it ended. `done`: the
// whole change landed. `failed`: a step threw, and the record waits for the
// next poll or the next open. `cancelled`: the session stopped (a switch or
// a quit) and the next open goes on.
//
// Held (#1378): a computer whose document is apart keeps what you write away
// from the files until the workspace's base arrives. The line says so, with
// no end time, and the rejoin's take follows it under the same id; a held
// line that no take follows ends as cancelled.

import { LONG_WRITE_PROGRESS_MS, type LongWriteOutcome, type LongWriteProgress } from '@aleph/shared'
import type { DocumentFolder, LogFile } from './folder.js'
import { sameSeed } from './lineage.js'
import { readUnheard } from './log-read.js'
import type { BucketStore, Heard } from './store.js'

/**
 * What a test sets to see a landing at its lengths (`e2e/device-take-line.spec.ts`),
 * as `ALEPH_SLICE_MS` and `ALEPH_SLICE_PAUSE_MS` slow a large write: how long
 * a step of the landing works, ms (0: one unit of work), and the wait between
 * two steps, ms. Unset, a step works its usual time and the next follows at once.
 */
const envMs = (name: string): number | undefined => {
  const ms = Number(process.env[name] ?? '')
  return process.env[name] !== undefined && Number.isFinite(ms) && ms >= 0 ? ms : undefined
}
export const TAKE_STEP_MS = envMs('ALEPH_TAKE_TICK_MS')
const TAKE_PAUSE_MS = envMs('ALEPH_TAKE_PAUSE_MS') ?? 0

/** The next step of a landing: at once, or after the test's pause. */
export function afterTakeStep(next: () => void): NodeJS.Immediate | NodeJS.Timeout {
  return TAKE_PAUSE_MS > 0 ? setTimeout(next, TAKE_PAUSE_MS) : setImmediate(next)
}

/** The other devices whose logs hold bytes this one has not heard, with how many. */
export function unheardDevices(folder: DocumentFolder, store: BucketStore): Map<string, number> {
  const waiting = new Map<string, number>()
  const mine = store.meta('seed')
  for (const device of folder.others()) {
    for (const log of folder.logs(device)) {
      const bytes = waitingIn(folder, store, { device, log, mine })
      if (bytes !== null) waiting.set(device, (waiting.get(device) ?? 0) + bytes)
    }
  }
  return waiting
}

/**
 * The bytes of a device's log that wait to be taken; null where none wait. A log kept online only waits with none
 * counted until it is back (#1392), and one heard before it was evicted is left alone; another lineage's log (#1391)
 * is never taken, so nothing of it waits. A log put back shorter or with other bytes waits whole (#2101).
 */
function waitingIn(folder: DocumentFolder, store: BucketStore, at: { device: string; log: LogFile; mine: string | null }): number | null {
  const { device, log, mine } = at
  const was = store.heard(device, log.day)
  if (was?.size === log.size && was.mtime === log.mtime) return null
  if (log.away !== undefined) return was === undefined || log.size > 0 ? 0 : null
  const from = readsFrom(folder, log.path, { was, mine })
  if (from === null) return null
  const bytes = Math.max(0, log.size - from)
  return bytes > 0 ? bytes : null
}

/** Where the next take reads a log from; null for another lineage's (#1391), which none takes. */
function readsFrom(folder: DocumentFolder, path: string, at: { was: Heard | undefined; mine: string | null }): number | null {
  const { was, mine } = at
  try {
    const head = folder.logHead(path)
    if (!sameSeed(head.seed, mine)) return null
    if (was === undefined || was.offset === 0) return 0
    // A day folded since is read whole again, and is mostly what was heard: only what it grew by counts.
    if (head.folded && was.folded === 0) return was.offset
    return readUnheard(folder, path, was).from
  } catch {
    // why: a log gone since the listing counts as unheard, as before #1391; the take that reads it finds it gone.
    return was?.offset ?? 0
  }
}

/**
 * The name of the device whose change a take holds, as Settings › Workspace
 * shows it: the one device among `devices`. Absent with several, or with a
 * name not known yet; the window's line then says `your other devices`.
 */
export function deviceNameOf(folder: DocumentFolder, devices: Iterable<string>): string | undefined {
  const [only, ...more] = new Set(devices)
  const name = only !== undefined && more.length === 0 ? folder.readDevice(only)?.name : undefined
  return name === undefined || name.trim() === '' ? undefined : name
}

/** The ids a landing has still to write: its blocks, child lists and settings rows. */
export function idsLeft(t: { records: ReadonlySet<string>; lists: ReadonlySet<string>; settings: ReadonlyMap<string, ReadonlySet<string>> }): number {
  return t.records.size + t.lists.size + [...t.settings.values()].reduce((n, owners) => n + owners.size, 0)
}

/** The ids a take's record names: its blocks, child lists and settings rows. */
export function idsNamed(record: {
  records: readonly string[]
  lists: readonly string[]
  settings: ReadonlyArray<readonly [string, readonly string[]]>
}): number {
  return record.records.length + record.lists.length + record.settings.reduce((n, [, owners]) => n + owners.length, 0)
}

/** How far a landing has got: `done` of `total` nodes (the ids a take's record names). */
export interface TakeProgress {
  done: number
  total: number
  from: string | undefined
}

/** One a session: the take's line to the windows. */
export class TakeLine {
  private id: number | null = null
  private told = -Infinity
  private last: TakeProgress = { done: 0, total: 0, from: undefined }
  /** The line says this computer keeps what you write away from the files (#1378). */
  private held = false

  constructor(
    private readonly send: (p: LongWriteProgress) => void,
    private readonly nextId: () => number,
    private readonly clock: () => number = () => performance.now(),
  ) {}

  /** The import runs in the jobs process: the windows hear a take reading, with no count. */
  reading(from: string | undefined): void {
    this.last = { done: 0, total: 0, from }
    // The take that follows a held line keeps its id: the line changes in place.
    if (!this.held) this.id = this.nextId()
    this.held = false
    this.told = this.clock()
    this.tell(false)
  }

  /**
   * This computer keeps what you write away from the files until the
   * workspace's base arrives: told again at every call, so a window opened
   * since hears it. Nothing while a take runs.
   */
  holding(): void {
    if (this.id !== null && !this.held) return
    this.id ??= this.nextId()
    this.held = true
    this.last = { done: 0, total: 0, from: undefined }
    this.tell(false)
  }

  /** The held line ends with no take after it: the computer is apart no more. */
  release(): void {
    if (this.held) this.end('cancelled')
  }

  /** A step of the landing ran: the count, at most every `LONG_WRITE_PROGRESS_MS`. */
  counting(progress: TakeProgress | null): void {
    if (progress === null) return
    this.last = progress
    this.id ??= this.nextId()
    const now = this.clock()
    if (now - this.told < LONG_WRITE_PROGRESS_MS) return
    this.told = now
    this.tell(false)
  }

  /** The take is over, or the session stopped it: the windows hear its end at once, once. */
  end(outcome: LongWriteOutcome): void {
    if (this.id === null) return
    this.tell(true, outcome)
    this.id = null
    this.held = false
  }

  private tell(ended: boolean, outcome?: LongWriteOutcome): void {
    if (this.id === null) return
    const { done, total, from } = this.last
    const progress: LongWriteProgress = {
      id: this.id,
      kind: 'device',
      done: ended && outcome === 'done' ? total : done,
      total,
      ended,
      cancellable: false,
      blocking: false,
    }
    if (from !== undefined) progress.from = from
    if (this.held) progress.held = true
    if (outcome !== undefined) progress.outcome = outcome
    try {
      this.send(progress)
    } catch (err) {
      console.error("[document] another device's large change could not report its progress:", err)
    }
  }
}
