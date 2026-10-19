// An edit made to the org file outside Aleph (P2,
// docs/plans/p2-saves-write-what-changed.md; LR1, docs/plans/live-reload.md).
//
// The index records the hash of the text Aleph last wrote (P1). A file that
// no longer hashes to it was changed by something else: another editor, a
// sync service, `git`, Claude. Aleph never writes over it: the session
// reloads from it, merged with what Aleph holds unsaved
// (`workspace-session.ts`), and a launch loads it (`open-workspace.ts`).
//
// This module holds the checks.

import { readFileSync, statSync } from 'node:fs'
import { hashText } from './org-file-state.js'

/** The file's size and modification time, to notice a change cheaply. */
export interface FileStamp {
  size: number
  mtimeMs: number
}

export function stampOf(path: string): FileStamp | null {
  try {
    const s = statSync(path)
    return { size: s.size, mtimeMs: s.mtimeMs }
  } catch {
    return null
  }
}

/**
 * Whether the file no longer holds the text Aleph last wrote. The size and
 * the modification time answer most saves for free; when either moved, the
 * hash decides, so a sync service that only touches the file reloads
 * nothing. A file that is gone has changed.
 */
export function changedOutside(path: string, recordedSha: string | undefined, last: FileStamp | null): boolean {
  const now = stampOf(path)
  if (now === null) return true
  if (last !== null && now.size === last.size && now.mtimeMs === last.mtimeMs) return false
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch {
    return true
  }
  return hashText(text) !== recordedSha
}
