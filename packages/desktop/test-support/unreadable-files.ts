// Files and folders a test makes unreadable for any user, root included. `chmod 000` closes a file to everyone but
// root, and the cloud's container runs the tests as root, so a case that held "a file the open can't read" with it
// passed on the Mac and failed there (MD2, docs/test-audit.md). Here the call itself fails, through a mock of
// `node:fs`, as the system fails it, with the error's `code`, `syscall` and `path`: a file's reads (`refuseReads`,
// `EACCES` unless named), a folder's listing (`refuseList`), a file's size and time (`refuseStat`, `EIO` unless
// named). A refusal holds until a rename puts another file at its path or the file is removed, as with `chmod`.
// `readAttempts` counts the reads of a file that were refused. A test file mocks the module with `withUnreadable`,
// refuses what each case needs, and calls `readEverything` after each case:
//
//   vi.mock('node:fs', async (original) =>
//     (await import('../../test-support/unreadable-files.js')).withUnreadable(await original<typeof import('node:fs')>()),
//   )

import { resolve } from 'node:path'

/** The files whose reads fail, by their resolved paths, with the code each fails with. */
const refused = new Map<string, string>()
/** The folders whose listings fail, likewise. */
const unlisted = new Map<string, string>()
/** The files whose size and time fail, likewise. */
const unstated = new Map<string, string>()
/** How many reads of each refused file failed, by its resolved path. */
const attempts = new Map<string, number>()

/** From now on, a read of `file` fails as the system refuses a file no user may read (`EACCES`), or with `code`. */
export function refuseReads(file: string, code = 'EACCES'): void {
  refused.set(resolve(file), code)
}

/** From now on, a listing of the folder `dir` fails with `code`. */
export function refuseList(dir: string, code = 'EACCES'): void {
  unlisted.set(resolve(dir), code)
}

/** From now on, a read of `file`'s size and time fails with `code` (`EIO` unless named). */
export function refuseStat(file: string, code = 'EIO'): void {
  unstated.set(resolve(file), code)
}

/** How many reads of `file` were refused since the last `readEverything`. */
export function readAttempts(file: string): number {
  return attempts.get(resolve(file)) ?? 0
}

/** Every file and folder reads again, and the counts start over. */
export function readEverything(): void {
  refused.clear()
  unlisted.clear()
  unstated.clear()
  attempts.clear()
}

/** The calls of `node:fs` this module wraps. */
interface Fs {
  readFileSync: (...args: never[]) => unknown
  readdirSync: (...args: never[]) => unknown
  statSync: (...args: never[]) => unknown
  renameSync: (...args: never[]) => unknown
  rmSync: (...args: never[]) => unknown
}

/** The error the system gives for `code` on `syscall` of `file`. */
function failure(code: string, syscall: string, file: string): Error {
  return Object.assign(new Error(`${code}: refused, ${syscall} '${file}'`), { code, syscall, path: file })
}

/** The code `file` is refused with in `among`, when it is a path that is. */
function refusal(among: ReadonlyMap<string, string>, file: unknown): string | undefined {
  return typeof file === 'string' ? among.get(resolve(file)) : undefined
}

/** `fs` with its reads, listings and stats failing for what this module refused, until it is replaced or removed. */
export function withUnreadable<T extends Fs>(fs: T): T {
  const read = fs.readFileSync as (file: unknown, ...rest: unknown[]) => unknown
  const list = fs.readdirSync as (dir: unknown, ...rest: unknown[]) => unknown
  const stat = fs.statSync as (file: unknown, ...rest: unknown[]) => unknown
  const rename = fs.renameSync as (from: unknown, to: unknown) => unknown
  const rm = fs.rmSync as (file: unknown, ...rest: unknown[]) => unknown
  const forget = (file: unknown): void => {
    if (typeof file !== 'string') return
    const at = resolve(file)
    refused.delete(at)
    unlisted.delete(at)
    unstated.delete(at)
  }
  return {
    ...fs,
    readFileSync: (file: unknown, ...rest: unknown[]): unknown => {
      const code = refusal(refused, file)
      if (code !== undefined && typeof file === 'string') {
        attempts.set(resolve(file), readAttempts(file) + 1)
        throw failure(code, 'open', file)
      }
      return read(file, ...rest)
    },
    readdirSync: (dir: unknown, ...rest: unknown[]): unknown => {
      const code = refusal(unlisted, dir)
      if (code !== undefined && typeof dir === 'string') throw failure(code, 'scandir', dir)
      return list(dir, ...rest)
    },
    statSync: (file: unknown, ...rest: unknown[]): unknown => {
      const code = refusal(unstated, file)
      if (code !== undefined && typeof file === 'string') throw failure(code, 'stat', file)
      return stat(file, ...rest)
    },
    renameSync: (from: unknown, to: unknown): unknown => {
      const result = rename(from, to)
      forget(to)
      return result
    },
    rmSync: (file: unknown, ...rest: unknown[]): unknown => {
      const result = rm(file, ...rest)
      forget(file)
      return result
    },
  }
}
