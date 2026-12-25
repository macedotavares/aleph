// `node:fs` on the phone (M6, docs/plans/m6-phone-peer.md, step 4): the
// synchronous calls the engine's files make, and the few promised ones, over
// the host's file port. The port works on two roots, the workspace folder and
// the phone's data folder, and coordinates each call in the workspace folder
// with iCloud; a file iCloud hasn't brought is listed as `.<name>.icloud`,
// which `document/folder.ts` reads as away. A failure throws as Node's do,
// with Node's `code`, which the engine's files test. File descriptors live
// here: a read at an offset and an append are the port's own calls.

import { hostBytes, hostGlobal } from './host.js'
import { Buffer } from './node-buffer.js'

/** The file port's calls this file makes (`FilePort.swift`, step 3). A call that fails throws an Error whose `code` is Node's: ENOENT, EEXIST, ENOTDIR, EISDIR, ENOTEMPTY, EACCES, EXDEV, or EIO for any other. */
interface FilePort {
  /** What is at `path`, or null when nothing is. */
  stat(path: string): { size: number; mtimeMs: number; directory: boolean } | null
  /** The file's bytes: all of them, or `length` of them from `offset`. */
  read(path: string, offset?: number, length?: number): ArrayBuffer
  /** The file made or replaced with `bytes`. */
  write(path: string, bytes: ArrayBuffer): void
  /** `bytes` added at the file's end; the file made when missing. */
  append(path: string, bytes: ArrayBuffer): void
  /** A folder's entries, each with whether it is a folder. */
  list(path: string): Array<{ name: string; directory: boolean }>
  /** `from` moved to `to`, replacing a file there. */
  rename(from: string, to: string): void
  /** A file, or a folder with all it holds. */
  remove(path: string): void
  /** A folder, with any folders missing above it. */
  mkdir(path: string): void
}

const port = (): FilePort => hostGlobal('__fs') as FilePort

type Data = string | Uint8Array
type Options = string | { encoding?: string | null; flag?: string } | null | undefined

const MESSAGES: Record<string, string> = {
  ENOENT: 'no such file or directory',
  EEXIST: 'file already exists',
  ENOTDIR: 'not a directory',
  EISDIR: 'illegal operation on a directory',
  ENOTEMPTY: 'directory not empty',
  EBADF: 'bad file descriptor',
}

/** An error as Node's file calls throw one. */
function fsError(code: string, syscall: string, path: string): Error {
  return Object.assign(new Error(`${code}: ${MESSAGES[code] ?? 'i/o error'}, ${syscall} '${path}'`), { code, syscall, path })
}

/** A port call, its failure thrown as Node's with a `code` (the port's, or one its message starts with, or EIO). */
function through<T>(syscall: string, path: string, run: () => T): T {
  try {
    return run()
  } catch (err) {
    const given = (err as { code?: unknown }).code
    const code = typeof given === 'string' ? given : (/^E[A-Z]+\b/.exec(err instanceof Error ? err.message : '')?.[0] ?? 'EIO')
    throw fsError(code, syscall, path)
  }
}

function encodingOf(options: Options): string | null {
  if (typeof options === 'string') return options
  return options?.encoding ?? null
}

function bytesOf(data: Data, options?: Options): Uint8Array {
  return typeof data === 'string' ? Buffer.from(data, encodingOf(options) ?? 'utf8') : data
}

class Stats {
  readonly mtime: Date
  readonly blocks: number

  constructor(
    readonly size: number,
    readonly mtimeMs: number,
    private readonly directory: boolean,
  ) {
    this.mtime = new Date(mtimeMs)
    this.blocks = Math.ceil(size / 512)
  }

  isFile(): boolean {
    return !this.directory
  }

  isDirectory(): boolean {
    return this.directory
  }

  isSymbolicLink(): boolean {
    return false
  }
}

class Dirent {
  constructor(
    readonly name: string,
    readonly parentPath: string,
    private readonly directory: boolean,
  ) {}

  isFile(): boolean {
    return !this.directory
  }

  isDirectory(): boolean {
    return this.directory
  }

  isSymbolicLink(): boolean {
    return false
  }
}

function found(path: string): { size: number; mtimeMs: number; directory: boolean } | null {
  return through('stat', path, () => port().stat(path))
}

export function existsSync(path: string): boolean {
  try {
    return found(path) !== null
  } catch {
    // why: Node's existsSync answers false for any path it can't stat.
    return false
  }
}

function statsOf(st: { size: number; mtimeMs: number; directory: boolean } | null, syscall: string, path: string): Stats {
  if (st === null) throw fsError('ENOENT', syscall, path)
  return new Stats(st.size, st.mtimeMs, st.directory)
}

export function statSync(path: string, options?: { throwIfNoEntry?: boolean }): Stats | undefined {
  const st = found(path)
  return st === null && options?.throwIfNoEntry === false ? undefined : statsOf(st, 'stat', path)
}

export function readFileSync(path: string, options?: Options): InstanceType<typeof Buffer> | string {
  const bytes = Buffer.from(through('open', path, () => port().read(path)))
  const encoding = encodingOf(options)
  return encoding === null ? bytes : bytes.toString(encoding)
}

export function writeFileSync(path: string, data: Data, options?: Options): void {
  const bytes = hostBytes(bytesOf(data, options))
  through('open', path, () => {
    port().write(path, bytes)
  })
}

export function appendFileSync(path: string, data: Data, options?: Options): void {
  const bytes = hostBytes(bytesOf(data, options))
  through('open', path, () => {
    port().append(path, bytes)
  })
}

export function mkdirSync(path: string, options?: { recursive?: boolean }): string | undefined {
  const st = found(path)
  if (options?.recursive === true) {
    if (st?.directory === true) return undefined
  } else {
    if (st !== null) throw fsError('EEXIST', 'mkdir', path)
    const parent = path.slice(0, Math.max(1, path.lastIndexOf('/')))
    if (found(parent)?.directory !== true) throw fsError('ENOENT', 'mkdir', path)
  }
  through('mkdir', path, () => {
    port().mkdir(path)
  })
  return path
}

export function rmSync(path: string, options?: { force?: boolean; recursive?: boolean }): void {
  const st = found(path)
  if (st === null) {
    if (options?.force === true) return
    throw fsError('ENOENT', 'rm', path)
  }
  if (st.directory && options?.recursive !== true) throw fsError('EISDIR', 'rm', path)
  through('rm', path, () => {
    port().remove(path)
  })
}

export function renameSync(from: string, to: string): void {
  through('rename', from, () => {
    port().rename(from, to)
  })
}

export function readdirSync(path: string, options?: { withFileTypes?: boolean }): string[] | Dirent[] {
  const entries = through('scandir', path, () => port().list(path))
  return options?.withFileTypes === true ? entries.map((e) => new Dirent(e.name, path, e.directory)) : entries.map((e) => e.name)
}

export function truncateSync(path: string, length = 0): void {
  const kept = through('open', path, () => port().read(path, 0, length))
  through('open', path, () => {
    port().write(path, kept)
  })
}

export function copyFileSync(from: string, to: string): void {
  const bytes = through('copyfile', from, () => port().read(from))
  through('copyfile', to, () => {
    port().write(to, bytes)
  })
}

// --- descriptors: a path and how it was opened ------------------------------

const descriptors = new Map<number, { path: string; flags: string }>()
let nextFd = 3

function descriptor(fd: number, syscall: string): { path: string; flags: string } {
  const d = descriptors.get(fd)
  if (d === undefined) throw fsError('EBADF', syscall, String(fd))
  return d
}

export function openSync(path: string, flags = 'r'): number {
  if (flags.startsWith('r')) {
    if (found(path) === null) throw fsError('ENOENT', 'open', path)
  } else if (flags.startsWith('w')) writeFileSync(path, new Uint8Array(0))
  else appendFileSync(path, new Uint8Array(0))
  const fd = nextFd++
  descriptors.set(fd, { path, flags })
  return fd
}

export function closeSync(fd: number): void {
  descriptor(fd, 'close')
  descriptors.delete(fd)
}

export function fstatSync(fd: number): Stats {
  const { path } = descriptor(fd, 'fstat')
  return statsOf(found(path), 'fstat', path)
}

/** `length` bytes from the file at `position` into `buffer` at `offset`: how many were read. */
export function readSync(fd: number, buffer: Uint8Array, offset: number, length: number, position: number | null): number {
  const { path } = descriptor(fd, 'read')
  const bytes = new Uint8Array(through('read', path, () => port().read(path, position ?? 0, length)))
  buffer.set(bytes.subarray(0, Math.min(length, buffer.length - offset)), offset)
  return bytes.length
}

/** `data` at the file's end, as a file opened to append or to write takes it from the start: how many bytes were written. */
export function writeSync(fd: number, data: Data): number {
  const { path } = descriptor(fd, 'write')
  const bytes = bytesOf(data)
  appendFileSync(path, bytes)
  return bytes.length
}

// --- promised ------------------------------------------------------------------

/** What `promises.open` gives: writes in order from the start, as `workspace-folder.ts`'s `writeWhole` makes them. */
class FileHandle {
  constructor(readonly fd: number) {}

  write(bytes: Uint8Array, offset = 0, length = bytes.length - offset): Promise<{ bytesWritten: number }> {
    return Promise.resolve({ bytesWritten: writeSync(this.fd, bytes.subarray(offset, offset + length)) })
  }

  close(): Promise<void> {
    closeSync(this.fd)
    return Promise.resolve()
  }
}

/** A sync call's answer as a promise, its throw as a rejection. */
function promised<T>(run: () => T): Promise<T> {
  try {
    return Promise.resolve(run())
  } catch (err) {
    // why: a promised call fails by rejecting, as Node's do.
    return Promise.reject(err)
  }
}

export const promises = {
  mkdir: (path: string, options?: { recursive?: boolean }) => promised(() => mkdirSync(path, options)),
  open: (path: string, flags = 'r') => promised(() => new FileHandle(openSync(path, flags))),
  rename: (from: string, to: string) =>
    promised(() => {
      renameSync(from, to)
    }),
  writeFile: (path: string, data: Data, options?: Options) =>
    promised(() => {
      writeFileSync(path, data, options)
    }),
  readFile: (path: string, options?: Options) => promised(() => readFileSync(path, options)),
}

export default {
  existsSync,
  statSync,
  readFileSync,
  writeFileSync,
  appendFileSync,
  mkdirSync,
  rmSync,
  renameSync,
  readdirSync,
  truncateSync,
  copyFileSync,
  openSync,
  closeSync,
  fstatSync,
  readSync,
  writeSync,
  promises,
}
