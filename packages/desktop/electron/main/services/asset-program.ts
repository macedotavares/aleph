// What a click on an attachment may hand to the system (security findings S3).
// A program is shown in the file manager and never opened: opening it would
// run it, and a file reaches assets/ by sync or from a kept page.

import { realpathSync, statSync } from 'node:fs'
import { extname } from 'node:path'

/** Extensions the systems run or install when opened (macOS, Windows, Linux). */
const PROGRAM_EXTENSIONS: ReadonlySet<string> = new Set([
  'command',
  'terminal',
  'tool',
  'sh',
  'bash',
  'zsh',
  'csh',
  'ksh',
  'app',
  'pkg',
  'dmg',
  'workflow',
  'action',
  'scpt',
  'py',
  'pl',
  'rb',
  'jar',
  'exe',
  'bat',
  'cmd',
  'msi',
  'ps1',
  'lnk',
  'desktop',
  'appimage',
])

/**
 * Whether the file is a program: a folder or bundle, a file with an execute
 * bit, or one of the kinds above, by its own name or by the name of what a
 * link points to. A path that can't be read counts as a program, so the
 * click shows it and runs nothing.
 */
export function isProgram(file: string): boolean {
  try {
    const target = realpathSync(file)
    const kind = (path: string) => extname(path).slice(1).toLowerCase()
    if (PROGRAM_EXTENSIONS.has(kind(file)) || PROGRAM_EXTENSIONS.has(kind(target))) return true
    const stat = statSync(target)
    return !stat.isFile() || (stat.mode & 0o111) !== 0
  } catch {
    // why: a path that cannot be read is shown, never opened
    return true
  }
}
