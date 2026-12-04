// The document in the workspace's folder (EA13, docs/plans/ea13-devices-in-sync.md,
// §4, question 2):
//
//   .aleph/devices/<device>/device.json          its name, its kind, its part in the role (§6)
//   .aleph/devices/<device>/log/2026-11/05.loro  its updates of a day
//   .aleph/document/<version>/manifest.json      the base: the version it holds
//   .aleph/document/<version>/pack-00.loro …     … and the whole document, 64 packs
//
// Every file has one writer: a device writes only into its own folder, and
// the base is written by the computer that writes the files. A day's log is
// appended at each settle, a record a bucket touched, and folded into one
// update a bucket once the day is over. A log or a pack is a run of records,
// each a bucket's number and its bytes' length (32 bits each, little-endian)
// and the bytes; a reader stops at a record cut short, which the next append
// completes.

import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { wallTime } from '@aleph/shared'
import type { Tenure } from './role.js'

const ALEPH_DIR = '.aleph'

/** A log's first bytes, then its flags: whether it is folded. */
const LOG_MAGIC = Buffer.from('ALG1', 'ascii')
const FOLDED = 1

/** Buckets a pack holds: 4,096 buckets in 64 packs. */
export const PACK_BUCKETS = 64

export type DocumentRecord = [bucket: number, bytes: Uint8Array]

/** Records as a log or a pack holds them. */
export function encodeRecords(records: Iterable<DocumentRecord>): Buffer {
  const parts: Buffer[] = []
  for (const [b, bytes] of records) {
    const head = Buffer.alloc(8)
    head.writeUInt32LE(b, 0)
    head.writeUInt32LE(bytes.byteLength, 4)
    parts.push(head, Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength))
  }
  return Buffer.concat(parts)
}

/** The records in `buf` from `at`, up to the first cut short. */
export function decodeRecords(buf: Buffer, at = 0): DocumentRecord[] {
  return decodeRecordsTo(buf, at).records
}

/** The records in `buf` from `at`, and where the last whole one ends. */
export function decodeRecordsTo(buf: Buffer, at = 0): { records: DocumentRecord[]; end: number } {
  const records: DocumentRecord[] = []
  while (at + 8 <= buf.length) {
    const b = buf.readUInt32LE(at)
    const len = buf.readUInt32LE(at + 4)
    if (at + 8 + len > buf.length) break
    records.push([b, new Uint8Array(buf.subarray(at + 8, at + 8 + len))])
    at += 8 + len
  }
  return { records, end: at }
}

/** A device's facts in the folder. */
export interface DeviceFile {
  name: string
  /** A computer can write the org files (§6); a phone never does. */
  kind: 'desktop' | 'phone'
  /** A computer's part in who writes the files (`role.ts`): when it last ran, when it was last used, its time as the writer. */
  seen?: number
  used?: number
  writes?: Tenure | null
}

/** The base's manifest. */
export interface BaseManifest {
  version: string
  buckets: number
  packs: number
  made: number
  by: string
  /** Each device's last day of log the base holds, `YYYY-MM/DD`. */
  logs: Record<string, string>
}

/** A device's log file, by its day. */
export interface LogFile {
  /** `YYYY-MM/DD`. */
  day: string
  path: string
  size: number
  mtime: number
}

export class DocumentFolder {
  constructor(
    readonly folder: string,
    readonly device: string,
  ) {}

  private get aleph(): string {
    return join(this.folder, ALEPH_DIR)
  }

  get deviceDir(): string {
    return this.dirOf(this.device)
  }

  private dirOf(device: string): string {
    return join(this.aleph, 'devices', device)
  }

  /** The other devices that write into the folder. */
  others(): string[] {
    try {
      return readdirSync(join(this.aleph, 'devices'), { withFileTypes: true })
        .filter(d => d.isDirectory() && d.name !== this.device && !d.name.startsWith('.'))
        .map(d => d.name)
        .sort()
    } catch (err) {
      // why: with no devices folder yet no other device has written; any other failure is printed, since their edits go unread.
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.error('[document] the other devices could not be listed:', err)
      return []
    }
  }

  private get documentDir(): string {
    return join(this.aleph, 'document')
  }

  /** A device's facts, as it wrote them; null where it wrote none, or none that read. */
  readDevice(device: string): DeviceFile | null {
    try {
      const read = JSON.parse(readFileSync(join(this.dirOf(device), 'device.json'), 'utf8')) as Partial<DeviceFile>
      if (typeof read.name !== 'string') return null
      return {
        name: read.name,
        kind: read.kind === 'phone' ? 'phone' : 'desktop',
        ...(typeof read.seen === 'number' ? { seen: read.seen } : {}),
        ...(typeof read.used === 'number' ? { used: read.used } : {}),
        ...(isTenure(read.writes) ? { writes: read.writes } : {}),
      }
    } catch (err) {
      // why: a device that wrote no file yet has no facts; a file that won't read or parse is printed, since its tenure goes unheard.
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.error(`[document] the facts of device ${device} could not be read:`, err)
      return null
    }
  }

  /** When a device last wrote its file, in ms; null where it wrote none. */
  deviceWrittenAt(device: string): number | null {
    try {
      return Math.floor(statSync(join(this.dirOf(device), 'device.json')).mtimeMs)
    } catch (err) {
      // why: a device that wrote no file yet has no time; any other failure is printed, since the device then reads as never heard from.
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.error(`[document] the time of device ${device}'s file could not be read:`, err)
      return null
    }
  }

  /** The device's facts, written when they changed, through a rename: a reader never finds half of them. */
  writeDevice(file: DeviceFile): void {
    const path = join(this.deviceDir, 'device.json')
    const text = `${JSON.stringify(file, null, 2)}\n`
    try {
      if (readFileSync(path, 'utf8') === text) return
    } catch {
      // why: the read only skips a write that changes nothing; a file not written yet, or one that won't read, is written below, and that write throws on its own failure.
    }
    mkdirSync(this.deviceDir, { recursive: true })
    const staged = `${path}.writing`
    writeFileSync(staged, text)
    renameSync(staged, path)
  }

  // --- the log ------------------------------------------------------------------

  /** The log file of the day `at` falls on in the home zone. */
  logFile(at: number, zone: string): LogFile {
    const t = wallTime(at, zone)
    const day = `${t.y}-${String(t.m).padStart(2, '0')}/${String(t.d).padStart(2, '0')}`
    const path = join(this.deviceDir, 'log', `${day}.loro`)
    const st = existsSync(path) ? statSync(path) : null
    return { day, path, size: st?.size ?? 0, mtime: Math.floor(st?.mtimeMs ?? 0) }
  }

  /** The records appended to the log of the day `at` falls on. */
  append(records: readonly DocumentRecord[], at: number, zone: string): void {
    if (records.length === 0) return
    const { path } = this.logFile(at, zone)
    mkdirSync(join(path, '..'), { recursive: true })
    const head = existsSync(path) ? Buffer.alloc(0) : Buffer.concat([LOG_MAGIC, Buffer.alloc(4)])
    appendFileSync(path, Buffer.concat([head, encodeRecords(records)]))
  }

  /** A device's logs, this one's by default, oldest first. */
  logs(device = this.device): LogFile[] {
    const root = join(this.dirOf(device), 'log')
    const out: LogFile[] = []
    let months: string[]
    try {
      months = readdirSync(root).filter(m => /^\d{4}-\d{2}$/u.test(m)).sort()
    } catch (err) {
      // why: a device that wrote no log yet has none to read; any other failure is printed, since its edits go unread.
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.error(`[document] the logs of device ${device} could not be listed:`, err)
      return out
    }
    for (const month of months) {
      for (const file of readdirSync(join(root, month)).filter(f => /^\d{2}\.loro$/u.test(f)).sort()) {
        const path = join(root, month, file)
        const st = statSync(path)
        out.push({ day: `${month}/${file.slice(0, 2)}`, path, size: st.size, mtime: Math.floor(st.mtimeMs) })
      }
    }
    return out
  }

  /** Whether a log is folded, read from its first bytes alone. */
  isFolded(path: string): boolean {
    const head = Buffer.alloc(8)
    const fd = openSync(path, 'r')
    try {
      if (readSync(fd, head, 0, 8, 0) < 8 || !head.subarray(0, 4).equals(LOG_MAGIC)) return false
    } finally {
      closeSync(fd)
    }
    return (head.readUInt32LE(4) & FOLDED) !== 0
  }

  /** A log's records, and whether it is folded. */
  readLog(path: string): { folded: boolean; records: DocumentRecord[] } {
    const { folded, records } = this.readLogFrom(path, 0)
    return { folded, records }
  }

  /** A log's records from `offset` on (its start, with 0), whether it is folded, and where its last whole record ends. */
  readLogFrom(path: string, offset: number): { folded: boolean; records: DocumentRecord[]; end: number } {
    const buf = readFileSync(path)
    if (buf.length < 8 || !buf.subarray(0, 4).equals(LOG_MAGIC)) return { folded: false, records: [], end: 0 }
    const { records, end } = decodeRecordsTo(buf, Math.max(8, offset))
    return { folded: (buf.readUInt32LE(4) & FOLDED) !== 0, records, end }
  }

  /** A day's log written again, folded: one update a bucket. */
  writeFolded(path: string, records: readonly DocumentRecord[]): void {
    const flags = Buffer.alloc(4)
    flags.writeUInt32LE(FOLDED, 0)
    const staged = `${path}.folding`
    writeFileSync(staged, Buffer.concat([LOG_MAGIC, flags, encodeRecords(records)]))
    renameSync(staged, path)
  }

  /** A log the base holds, gone: its records live in the base. */
  removeLog(path: string): void {
    rmSync(path, { force: true })
  }

  // --- the base -----------------------------------------------------------------

  /** The newest base whose manifest is written, or null. */
  latestBase(): BaseManifest | null {
    let versions: string[]
    try {
      versions = readdirSync(this.documentDir).filter(v => !v.endsWith('.partial')).sort()
    } catch (err) {
      // why: a folder no device has seeded yet has no base; any other failure is printed, since the folder then reads as holding none.
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.error('[document] the bases could not be listed:', err)
      return null
    }
    for (const v of versions.reverse()) {
      try {
        return JSON.parse(readFileSync(join(this.documentDir, v, 'manifest.json'), 'utf8')) as BaseManifest
      } catch (err) {
        // why: a base's manifest is written before the base takes its name, so one missing is a sync still arriving and an older base serves; a manifest that won't parse is printed.
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.error(`[document] the manifest of base ${v} could not be read:`, err)
      }
    }
    return null
  }

  /** A base being written: its packs go into a folder of their own until its manifest completes it. */
  beginBase(version: string): void {
    const dir = join(this.documentDir, `${version}.partial`)
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
  }

  writePack(version: string, pack: number, records: readonly DocumentRecord[]): void {
    writeFileSync(join(this.documentDir, `${version}.partial`, `pack-${String(pack).padStart(2, '0')}.loro`), encodeRecords(records))
  }

  /** A base begun and left unfinished, gone. */
  dropBase(version: string): void {
    rmSync(join(this.documentDir, `${version}.partial`), { recursive: true, force: true })
  }

  /** The base complete: its manifest written, it takes its name, and the older ones go. */
  finishBase(manifest: BaseManifest): void {
    const partial = join(this.documentDir, `${manifest.version}.partial`)
    writeFileSync(join(partial, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
    renameSync(partial, join(this.documentDir, manifest.version))
    for (const v of readdirSync(this.documentDir)) {
      if (v !== manifest.version) rmSync(join(this.documentDir, v), { recursive: true, force: true })
    }
  }

  /** A base's packs' records, every bucket it holds. */
  readBase(manifest: BaseManifest): DocumentRecord[] {
    const out: DocumentRecord[] = []
    for (let p = 0; p < manifest.packs; p++) out.push(...this.readPack(manifest, p))
    return out
  }

  /** One pack of a base's: the snapshots of its 64 buckets, each followed by what it held still waiting for an operation it builds on; none when the pack is missing. */
  readPack(manifest: BaseManifest, pack: number): DocumentRecord[] {
    const path = join(this.documentDir, manifest.version, `pack-${String(pack).padStart(2, '0')}.loro`)
    return existsSync(path) ? decodeRecords(readFileSync(path)) : []
  }
}

/** A tenure as a device's file holds it, checked: a file another build wrote may hold anything. */
function isTenure(v: unknown): v is Tenure {
  if (typeof v !== 'object' || v === null) return false
  const t = v as Partial<Tenure>
  return (
    typeof t.since === 'number' &&
    (t.yielded === null || typeof t.yielded === 'number') &&
    typeof t.files === 'object' &&
    t.files !== null &&
    (t.trash === null || typeof t.trash === 'string') &&
    typeof t.heard === 'object' &&
    t.heard !== null &&
    (t.copies === undefined || (typeof t.copies === 'object' && t.copies !== null)) &&
    (t.history === undefined || typeof t.history === 'string') &&
    (t.held === undefined || (typeof t.held === 'object' && t.held !== null && typeof t.held.files === 'string' && typeof t.held.base === 'string'))
  )
}
