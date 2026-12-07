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

import { resolve } from 'node:path'

/** The calls of `node:fs` this module writes with, and the two it wraps. */
interface Fs {
  readFileSync: (...args: never[]) => unknown
  existsSync(file: string): boolean
  statSync(file: string): { mtimeMs: number }
  writeFileSync(file: string, data: string | Buffer): void
  truncateSync(file: string, length: number): void
  utimesSync(file: string, atime: Date, mtime: Date): void
  copyFileSync: (...args: never[]) => unknown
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
  const mtime = new Date((fs.existsSync(file) ? fs.statSync(file).mtimeMs : Date.now()) + 1000)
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

/** Whether `file` is dataless still. */
export function isMadeDataless(file: string): boolean {
  return away.has(resolve(file))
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
  if (typeof file !== 'string' || !away.has(resolve(file))) return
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
