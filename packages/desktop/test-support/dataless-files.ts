// Files whose bytes a sync service keeps online only, as macOS 14 leaves them (#1399,
// docs/plans/icloud-placeholders-reads.md): the file keeps its name, size and time and holds no bytes on disk
// until a read downloads them, holding the reader meanwhile (Apple's TN3150). No test can use a sync service:
// `makeDataless` leaves the file sparse at its size (no blocks on disk, as a dataless file has none) with a moved
// time, and a read of it through the mocked `node:fs` downloads it first, as the system does, and is counted
// (`downloadReads`). Only the system sets the flag `isOnlineOnly` (platform.ts) reads: a test mocks it to
// `isMadeDataless`. A test file mocks `node:fs` with `withDataless`, over `withUnreadable` where it uses both:
//
//   vi.mock('node:fs', async (original) =>
//     (await import('../../test-support/dataless-files.js')).withDataless(await original<typeof import('node:fs')>()),
//   )
//
// A reader through the thread pool (the phone's captures, the snapshot's hashes) is caught by `node:fs/promises` mocked
// the same way with `withDatalessPromises`, and git, which reads a month's bundle in a process of its own, by
// `node:child_process` with `withDatalessPrograms` (#1421): a program started with a dataless file among its arguments
// reads it. `dataless-files.test.ts` holds that each of them catches such a read.

import { join, resolve } from 'node:path'
import type { Database } from 'better-sqlite3'

/** The calls of `node:fs` this module writes with, and the two it wraps. */
interface Fs {
  readFileSync: (...args: never[]) => unknown
  existsSync(file: string): boolean
  statSync(file: string): { mtimeMs: number; size: number; blocks: number }
  writeFileSync(file: string, data: string | Buffer): void
  truncateSync(file: string, length: number): void
  utimesSync(file: string, atime: Date, mtime: Date): void
  copyFileSync: (...args: never[]) => unknown
}

/** The calls of `node:fs/promises` that read a file's bytes. */
interface FsPromises {
  readFile: (...args: never[]) => unknown
  copyFile: (...args: never[]) => unknown
  open: (...args: never[]) => unknown
}

/** The calls of `node:child_process` that start a program with its arguments in a list. */
interface Programs {
  execFile: (...args: never[]) => unknown
  spawn: (...args: never[]) => unknown
  spawnSync: (...args: never[]) => unknown
}

/** What each dataless file downloads to, by its resolved path. */
const away = new Map<string, { bytes: Buffer; mtime: Date }>()
/** How many reads of each downloaded it. */
const reads = new Map<string, number>()
/** The `node:fs` the mock was made from: what this module writes with. */
let real: Fs | null = null

function need(): Fs {
  if (real === null) throw new Error('mock node:fs with withDataless first')
  return real
}

/** `file` as macOS 14 leaves a file whose bytes a sync service keeps online only: `text` (a version another computer wrote) or its own bytes kept, the file sparse at their size, its time a second later. */
export function makeDataless(file: string, text?: string): void {
  const fs = need()
  const bytes = text === undefined ? (fs.readFileSync as (file: string) => Buffer)(file) : Buffer.from(text)
  leaveNoBytes(file, bytes, new Date((fs.existsSync(file) ? fs.statSync(file).mtimeMs : Date.now()) + 1000))
}

/** `file` evicted as it is, its size and its time kept (#1420): the file an index recorded, whose bytes are online only now. Its time has no part of a millisecond (`wholeTimes`), or the time kept would be another. */
export function evictBytes(file: string): void {
  const fs = need()
  const { mtimeMs } = fs.statSync(file)
  if (!Number.isInteger(mtimeMs)) throw new Error(`${file} was given no whole time: call wholeTimes first`)
  leaveNoBytes(file, (fs.readFileSync as (file: string) => Buffer)(file), new Date(mtimeMs))
}

/** Each file `db`, an index of the workspace folder `folder`, recorded given a time of whole seconds, in its record too: a time set by `utimes` is then the one a `stat` gives back. */
export function wholeTimes(db: Database, folder: string): void {
  const fs = need()
  for (const path of db.prepare('SELECT path FROM org_files').pluck().all() as string[]) {
    const file = join(folder, path)
    const time = new Date(Math.floor(fs.statSync(file).mtimeMs / 1000) * 1000)
    fs.utimesSync(file, time, time)
    db.prepare('UPDATE org_files SET mtime_ms = ? WHERE path = ?').run(time.getTime(), path)
  }
}

/** `file` left at the size of `bytes` with none of them on disk, at the time `mtime`. */
function leaveNoBytes(file: string, bytes: Buffer, mtime: Date): void {
  const fs = need()
  fs.writeFileSync(file, '')
  fs.truncateSync(file, bytes.length)
  fs.utimesSync(file, mtime, mtime)
  away.set(resolve(file), { bytes, mtime })
}

/** The download: the bytes written, the time kept, as the system's download keeps the file's size and time. */
export function materialize(file: string): void {
  const kept = away.get(resolve(file))
  if (kept === undefined) throw new Error(`${file} was never made dataless`)
  away.delete(resolve(file))
  const fs = need()
  fs.writeFileSync(file, kept.bytes)
  fs.utimesSync(file, kept.mtime, kept.mtime)
}

/** Whether `file` is dataless still: not downloaded, and no other file written or renamed over it. */
export function isMadeDataless(file: string): boolean {
  const kept = away.get(resolve(file))
  if (kept === undefined) return false
  const fs = need()
  const now = fs.existsSync(file) ? fs.statSync(file) : null
  if (now !== null && now.size === kept.bytes.length && now.blocks === 0) return true
  away.delete(resolve(file))
  return false
}

/** How many reads downloaded `file`: each is one a process held for. */
export function downloadReads(file: string): number {
  return reads.get(resolve(file)) ?? 0
}

/** Every file forgotten, and the counts: after each case. */
export function forgetDataless(): void {
  away.clear()
  reads.clear()
}

/** A read of a dataless file downloads it first, and is counted. */
function downloadOnRead(file: unknown): void {
  if (typeof file !== 'string' || !isMadeDataless(file)) return
  reads.set(resolve(file), downloadReads(file) + 1)
  materialize(file)
}

/** `fs` whose reads and copies of a dataless file download it first. */
export function withDataless<T extends Fs>(fs: T): T {
  real = fs
  const read = fs.readFileSync as (file: unknown, ...rest: unknown[]) => unknown
  const copy = fs.copyFileSync as (from: unknown, ...rest: unknown[]) => unknown
  return {
    ...fs,
    readFileSync: (file: unknown, ...rest: unknown[]): unknown => {
      downloadOnRead(file)
      return read(file, ...rest)
    },
    copyFileSync: (from: unknown, ...rest: unknown[]): unknown => {
      downloadOnRead(from)
      return copy(from, ...rest)
    },
  }
}

/** `promises` whose reads, copies and opened handles of a dataless file download it first. */
export function withDatalessPromises<T extends FsPromises>(promises: T): T {
  const after = (call: (...args: never[]) => unknown) => {
    const run = call as (file: unknown, ...rest: unknown[]) => unknown
    return (file: unknown, ...rest: unknown[]): unknown => {
      downloadOnRead(file)
      return run(file, ...rest)
    }
  }
  return { ...promises, readFile: after(promises.readFile), copyFile: after(promises.copyFile), open: after(promises.open) }
}

/** `programs` whose processes, started with a dataless file among their arguments, download it first, as git reads a bundle it is given. */
export function withDatalessPrograms<T extends Programs>(programs: T): T {
  const reading = (start: (...args: never[]) => unknown) => {
    const run = start as (program: unknown, args: unknown, ...rest: unknown[]) => unknown
    return (program: unknown, args: unknown, ...rest: unknown[]): unknown => {
      if (Array.isArray(args)) for (const arg of args) downloadOnRead(arg)
      return run(program, args, ...rest)
    }
  }
  return { ...programs, execFile: reading(programs.execFile), spawn: reading(programs.spawn), spawnSync: reading(programs.spawnSync) }
}
