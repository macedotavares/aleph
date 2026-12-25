// `node:fs` on the phone (M6, docs/plans/m6-phone-peer.md, step 4): the
// synchronous calls the engine's files make, and the few promised ones, over
// the host's file port (`__fs`, `host-interface.ts`). The port works on two
// roots, the workspace folder and the phone's data folder, and coordinates
// each call in the workspace folder with iCloud; a file iCloud hasn't
// brought is listed as `.<name>.icloud`, which `document/folder.ts` reads as
// away. A failure throws the host's error, which carries Node's `code`,
// `errno`, `syscall` and `path`, the fields the engine's files test. File
// descriptors live here: a read at an offset is the port's own call, and a
// file opened to write or append takes its writes at its end.

import { hostGlobal } from './host.js'
import type { FileKind, FileStat } from './host-interface.js'
import { Buffer } from './node-buffer.js'

const files = () => hostGlobal('__fs')

type Data = string | Uint8Array
type Options = string | { encoding?: string | null; flag?: string } | null | undefined

/** The error Node throws for a path with nothing at it, where the port answers null or false. */
function missing(syscall: string, path: string): Error {
  return Object.assign(new Error(`ENOENT: no such file or directory, ${syscall} '${path}'`), { errno: -2, code: 'ENOENT', syscall, path })
}

function encodingOf(options: Options): string | null {
  if (typeof options === 'string') return options
  return options?.encoding ?? null
}

const isUtf8Name = (encoding: string): boolean => encoding === 'utf8' || encoding === 'utf-8'

/** What the port writes for `data`: text in UTF-8 as it is, text in another encoding as its bytes. */
function written(data: Data, options?: Options): Data {
  if (typeof data !== 'string') return data
  const encoding = encodingOf(options) ?? 'utf8'
  return isUtf8Name(encoding.toLowerCase()) ? data : Buffer.from(data, encoding)
}

/** A Buffer over the port's bytes, with no copy. */
const bufferOf = (bytes: Uint8Array): InstanceType<typeof Buffer> => Buffer.from(bytes.buffer as ArrayBuffer, bytes.byteOffset, bytes.byteLength)

class Stats {
  readonly size: number
  readonly mtimeMs: number
  readonly mtime: Date
  readonly blocks: number
  private readonly kind: FileKind

  constructor(st: FileStat) {
    this.size = st.size
    this.mtimeMs = st.mtimeMs
    this.mtime = new Date(st.mtimeMs)
    this.blocks = st.blocks
    this.kind = st.kind
  }

  isFile(): boolean {
    return this.kind === 'file'
  }

  isDirectory(): boolean {
    return this.kind === 'folder'
  }

  isSymbolicLink(): boolean {
    return this.kind === 'link'
  }
}

class Dirent {
  constructor(
    readonly name: string,
    readonly parentPath: string,
    private readonly kind: FileKind,
  ) {}

  isFile(): boolean {
    return this.kind === 'file'
  }

  isDirectory(): boolean {
    return this.kind === 'folder'
  }

  isSymbolicLink(): boolean {
    return this.kind === 'link'
  }
}

export function existsSync(path: string): boolean {
  try {
    return files().stat(path) !== null
  } catch {
    // why: Node's existsSync answers false for any path it can't stat.
    return false
  }
}

export function statSync(path: string, options?: { throwIfNoEntry?: boolean }): Stats | undefined {
  const st = files().stat(path)
  if (st !== null) return new Stats(st)
  if (options?.throwIfNoEntry === false) return undefined
  throw missing('stat', path)
}

export function readFileSync(path: string, options?: Options): InstanceType<typeof Buffer> | string {
  const encoding = encodingOf(options)
  if (encoding !== null && isUtf8Name(encoding.toLowerCase())) return files().readText(path)
  const bytes = bufferOf(files().read(path))
  return encoding === null ? bytes : bytes.toString(encoding)
}

export function writeFileSync(path: string, data: Data, options?: Options): void {
  const flag = typeof options === 'object' && options !== null ? options.flag : undefined
  if (flag?.startsWith('a') === true) files().append(path, written(data, options))
  else files().write(path, written(data, options))
}

export function appendFileSync(path: string, data: Data, options?: Options): void {
  files().append(path, written(data, options))
}

/** With `recursive`, Node answers the first folder it made; this answers `path` when the call made it, and undefined when it was there. */
export function mkdirSync(path: string, options?: { recursive?: boolean }): string | undefined {
  const recursive = options?.recursive === true
  if (recursive && files().stat(path)?.kind === 'folder') return undefined
  files().makeFolder(path, recursive)
  return recursive ? path : undefined
}

export function rmSync(path: string, options?: { force?: boolean; recursive?: boolean }): void {
  // Node finds what is there with lstat first, and names it when nothing is.
  if (!files().remove(path, options?.recursive === true) && options?.force !== true) throw missing('lstat', path)
}

export function renameSync(from: string, to: string): void {
  files().rename(from, to)
}

export function readdirSync(path: string, options?: { withFileTypes?: boolean }): string[] | Dirent[] {
  const entries = files().list(path)
  return options?.withFileTypes === true ? entries.map((e) => new Dirent(e.name, path, e.kind)) : entries.map((e) => e.name)
}

export function truncateSync(path: string, length = 0): void {
  files().truncate(path, length)
}

export function copyFileSync(from: string, to: string): void {
  files().write(to, files().read(from))
}

// --- descriptors: a path, how it was opened, and where a read goes next ------

interface Descriptor {
  path: string
  flags: string
  position: number
}

const descriptors = new Map<number, Descriptor>()
let nextFd = 3

function descriptor(fd: number, syscall: string): Descriptor {
  const d = descriptors.get(fd)
  if (d === undefined) throw Object.assign(new Error(`EBADF: bad file descriptor, ${syscall}`), { errno: -9, code: 'EBADF', syscall })
  return d
}

/** Opens `path`: 'r' and 'r+' need the file, 'w' empties or makes it, 'a' makes it when missing; 'x' refuses one that is there. */
export function openSync(path: string, flags = 'r'): number {
  const port = files()
  if (flags.includes('x') && port.stat(path) !== null)
    throw Object.assign(new Error(`EEXIST: file already exists, open '${path}'`), { errno: -17, code: 'EEXIST', syscall: 'open', path })
  if (flags.startsWith('r')) {
    if (port.stat(path) === null) throw missing('open', path)
  } else if (flags.startsWith('w')) port.write(path, '')
  else port.append(path, '')
  const fd = nextFd++
  descriptors.set(fd, { path, flags, position: 0 })
  return fd
}

export function closeSync(fd: number): void {
  descriptor(fd, 'close')
  descriptors.delete(fd)
}

export function fstatSync(fd: number): Stats {
  const { path } = descriptor(fd, 'fstat')
  const st = files().stat(path)
  if (st === null) throw missing('fstat', path)
  return new Stats(st)
}

/** `length` bytes from the file into `buffer` at `offset`, read at `position`, or where the last read ended when it is null: how many were read. */
export function readSync(fd: number, buffer: Uint8Array, offset: number, length: number, position: number | bigint | null = null): number {
  const d = descriptor(fd, 'read')
  const at = position === null || position === -1 ? d.position : Number(position)
  const bytes = files().read(d.path, at, Math.min(length, buffer.length - offset))
  buffer.set(bytes, offset)
  if (position === null || position === -1) d.position += bytes.length
  return bytes.length
}

/** `data` at the file's end, as a file opened to append, or to write from its start, takes it: how many bytes were written. */
export function writeSync(fd: number, data: Data): number {
  const { path } = descriptor(fd, 'write')
  const bytes = typeof data === 'string' ? Buffer.from(data) : data
  files().append(path, bytes)
  return bytes.length
}

// --- promised ------------------------------------------------------------------

/** What `promises.open` gives: writes in order from the start, as `workspace-folder.ts`'s `writeWhole` makes them. */
class FileHandle {
  constructor(readonly fd: number) {}

  write(bytes: Uint8Array, offset = 0, length = bytes.length - offset): Promise<{ bytesWritten: number }> {
    return promised(() => ({ bytesWritten: writeSync(this.fd, bytes.subarray(offset, offset + length)) }))
  }

  close(): Promise<void> {
    return promised(() => {
      closeSync(this.fd)
    })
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
