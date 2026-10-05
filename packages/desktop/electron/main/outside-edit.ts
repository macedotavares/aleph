// An edit made to the org file outside Aleph (P2,
// docs/plans/p2-saves-write-what-changed.md, "An edit made outside Aleph").
//
// The index records the hash of the text Aleph last wrote (P1). A file that
// no longer hashes to it was changed by something else: another editor, a
// sync service, `git`. Aleph never loads it, or writes over it, without
// asking. The question is put at launch, at a save, and at quit; the version
// not kept goes to a recovery file in the workspace's index folder.
//
// This module holds the question and the checks. The native alert that asks
// it lives with the window, in `index.ts`.

import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { hashText } from './org-file-state.js'

/** Load the file into the index, or keep the index and write it over the file. */
export type OutsideEditAnswer = 'load' | 'keep'

export interface OutsideEditQuestion {
  orgPath: string
  /** Aleph holds edits the file lacks. */
  unsaved: boolean
  /** Where each version goes when the other is kept. */
  keptAs: RecoveryFiles
}

export interface RecoveryFiles {
  /** Aleph's version, when the file is loaded. */
  aleph: string
  /** The file's version, when Aleph's is kept. */
  file: string
}

/** Asks the question, and waits for the answer. */
export type AskOutsideEdit = (question: OutsideEditQuestion) => OutsideEditAnswer

export function recoveryFiles(indexDir: string, now: number): RecoveryFiles {
  const stamp = new Date(now).toISOString().replace(/[:.]/g, '-')
  return { aleph: join(indexDir, `aleph-${stamp}.org`), file: join(indexDir, `outside-${stamp}.org`) }
}

/** The alert's words. Load the File comes first: it is the default. */
export function outsideEditAlert(q: OutsideEditQuestion): { message: string; detail: string; buttons: [string, string] } {
  const name = basename(q.orgPath)
  const unsaved = q.unsaved ? ' Aleph also has edits it hasn’t saved to it.' : ''
  return {
    message: `“${name}” changed outside Aleph`,
    detail:
      `It was changed after Aleph last saved it, by another app, a sync service or git.${unsaved}\n\n` +
      `Load the File reads it into Aleph; Aleph’s version is kept in ${q.keptAs.aleph}.\n\n` +
      `Keep Aleph’s Version writes it over the file; the file’s version is kept in ${q.keptAs.file}.`,
    buttons: ['Load the File', 'Keep Aleph’s Version'],
  }
}

/**
 * The answer when no one can be asked: background mode and tests. Set by
 * `ALEPH_OUTSIDE_EDIT` (`load` or `keep`); `load` otherwise, what a launch
 * did before P2.
 */
export function answerWithoutAsking(): OutsideEditAnswer {
  return process.env['ALEPH_OUTSIDE_EDIT'] === 'keep' ? 'keep' : 'load'
}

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
 * hash decides, so a sync service that only touches the file asks nothing.
 * A file that is gone has changed.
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

/** Keep `text` in a recovery file, and say where. */
export function keepVersion(path: string, text: string, what: string): void {
  writeFileSync(path, text, 'utf8')
  console.error(`[org] ${what} is kept in ${path}`)
}
