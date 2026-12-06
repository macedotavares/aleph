// A file iCloud keeps online only, as macOS 13 leaves it (#1363, docs/plans/icloud-placeholders.md): the file removed
// and a small hidden `.<name>.icloud` written beside it. No test can use iCloud, and the listing reads names only, so a
// placeholder on disk is exactly what Aleph meets. `evict` makes one, keeping the file's bytes and times, and
// `download` brings the file back as iCloud's download does. It is its own module: `unreadable-files.ts` is loaded
// inside the `node:fs` mock's factory and can't import `node:fs`.

import { readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'

/** What each evicted file held, by its resolved path, for `download`. */
const evicted = new Map<string, { bytes: Buffer; atime: Date; mtime: Date }>()

/** Where iCloud's placeholder of `file` lies: `.<name>.icloud` beside it. */
export function placeholderOf(file: string): string {
  return join(dirname(file), `.${basename(file)}.icloud`)
}

/** `file` as macOS 13's iCloud leaves a file it keeps online only: the placeholder written first, then the file removed. Its bytes and times are kept for `download`. */
export function evict(file: string): void {
  const stat = statSync(file)
  evicted.set(resolve(file), { bytes: readFileSync(file), atime: stat.atime, mtime: stat.mtime })
  writeFileSync(placeholderOf(file), 'bplist00 iCloud placeholder (test)')
  rmSync(file)
}

/** iCloud's download of an evicted file: its own bytes and times back, or `text` (a version another device wrote) with the time now; then the placeholder removed. */
export function download(file: string, text?: string): void {
  const kept = evicted.get(resolve(file))
  if (kept === undefined) throw new Error(`${file} was never evicted`)
  writeFileSync(file, text ?? kept.bytes)
  if (text === undefined) utimesSync(file, kept.atime, kept.mtime)
  rmSync(placeholderOf(file))
  evicted.delete(resolve(file))
}
