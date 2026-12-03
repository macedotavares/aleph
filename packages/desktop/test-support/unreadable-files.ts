// Files a test makes unreadable for any user, root included. `chmod 000` closes a file to everyone but root, and the
// cloud's container runs the tests as root, so a case that held "a file the open can't read" with it passed on the
// Mac and failed there (MD2, docs/test-audit.md). Here the read itself fails, through a mock of `node:fs`, as a file
// no user may read fails it, until a rename puts another file at its path or the file is removed, as with `chmod`. A
// test file mocks the module with `withUnreadable`, calls `refuseReads` for each file whose reads should fail, and
// `readEverything` after each case:
//
//   vi.mock('node:fs', async (original) =>
//     (await import('../../test-support/unreadable-files.js')).withUnreadable(await original<typeof import('node:fs')>()),
//   )

import { resolve } from 'node:path'

/** The files whose reads fail, by their resolved paths. */
const refused = new Set<string>()

/** From now on, a read of `file` fails as the system refuses a file no user may read (`EACCES`). */
export function refuseReads(file: string): void {
  refused.add(resolve(file))
}

/** Every file reads again. */
export function readEverything(): void {
  refused.clear()
}

/** The three calls of `node:fs` this module wraps. */
interface Fs {
  readFileSync: (...args: never[]) => unknown
  renameSync: (...args: never[]) => unknown
  rmSync: (...args: never[]) => unknown
}

/** `fs` with `readFileSync` failing for each file `refuseReads` named, until it is replaced or removed. */
export function withUnreadable<T extends Fs>(fs: T): T {
  const read = fs.readFileSync as (file: unknown, ...rest: unknown[]) => unknown
  const rename = fs.renameSync as (from: unknown, to: unknown) => unknown
  const rm = fs.rmSync as (file: unknown, ...rest: unknown[]) => unknown
  const forget = (file: unknown): void => {
    if (typeof file === 'string') refused.delete(resolve(file))
  }
  return {
    ...fs,
    readFileSync: (file: unknown, ...rest: unknown[]): unknown => {
      if (typeof file === 'string' && refused.has(resolve(file))) {
        throw Object.assign(new Error(`EACCES: permission denied, open '${file}'`), { code: 'EACCES', errno: -13, syscall: 'open', path: file })
      }
      return read(file, ...rest)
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
