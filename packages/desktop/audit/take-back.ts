// What a step of the catalogue leaves behind, taken back after it,
// unmeasured, so every gesture after it meets the workspace in the state its
// ceilings were set in: the state a step run alone (`AUDIT_ONLY`) meets
// (backlog #1911). Each says in the run's output whether it took all of it
// back, in counts, never the workspace's text.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { present } from '@aleph/shared'
import { invokeIn, type Session } from './harness.js'

/** `TRASH_FILE` of `workspace-trash.ts`, named here so the runner never loads the index's modules. */
const TRASH_FILE = 'trash.org'

/** How many lines one text holds that the other lacks, counted both ways: 0 when they hold the same lines. */
export function linesApart(a: string, b: string): number {
  const count = new Map<string, number>()
  for (const line of a.split('\n')) count.set(line, (count.get(line) ?? 0) + 1)
  for (const line of b.split('\n')) count.set(line, (count.get(line) ?? 0) - 1)
  let apart = 0
  for (const n of count.values()) apart += Math.abs(n)
  return apart
}

/** Every block id the workspace's files hold. */
export function idsIn(text: string): Set<string> {
  return new Set([...text.matchAll(/^:ID: (\S+)$/gm)].map((m) => present(m[1])))
}

/**
 * A gesture that changed the files undone by one Cmd+Z, and its save's later
 * work waited out: `before` is the files' text before it. A gesture that
 * changed nothing (its step failed) is left alone, so the undo never takes
 * the step before it.
 */
export async function undoOne(s: Session, before: string, what: string): Promise<void> {
  if (s.text() === before) return
  await s.page.keyboard.press('Meta+z')
  await s.quiet()
  const apart = linesApart(s.text(), before)
  console.log(`${what} ${apart === 0 ? 'undone' : `not undone: ${String(apart)} lines differ`}`)
}

/**
 * The edit holding the caret ended, as a click elsewhere ends it, and its
 * later work waited out. A rename typed in a title relabels its holders when
 * its edit ends (`services/labels.ts`); left to the next step's set-up, the
 * catch-up that writes their files landed inside the gesture after it.
 */
export async function endEdit(s: Session): Promise<void> {
  await s.page.evaluate(() => {
    ;(document.activeElement as HTMLElement | null)?.blur()
  })
  await s.quiet()
}

/** The trash file's text (`.aleph/trash.org`), or '' when there is none. */
function trashText(s: Session): string {
  try {
    return readFileSync(path.join(s.dir, '.aleph', TRASH_FILE), 'utf8')
  } catch {
    return ''
  }
}

/** The files' text and the trash file's, as `takeAwayMade` compares them. */
export interface Held {
  files: string
  trash: string
}

/** What the workspace holds now, for a later `takeAwayMade`. */
export function heldNow(s: Session): Held {
  return { files: s.text(), trash: trashText(s) }
}

/**
 * Every block the files or the trash hold now and did not in `before`, out of
 * the workspace for good: trashed, then deleted from the trash, so the trash
 * file is as it was too. A block a step sent to the trash counts: a merge's
 * row left there keeps a place on the day, and a save that writes near it
 * renders the trash again in every step after.
 */
export async function takeAwayMade(s: Session, before: Held, what: string): Promise<void> {
  const had = new Set([...idsIn(before.files), ...idsIn(before.trash)])
  const inFiles = [...idsIn(s.text())].filter((id) => !had.has(id))
  const made = [...new Set([...inFiles, ...idsIn(trashText(s))])].filter((id) => !had.has(id))
  if (made.length === 0) return
  if (inFiles.length > 0) {
    await invokeIn(s.page, 'trash_blocks', { blockIds: inFiles })
    await s.quiet()
  }
  await invokeIn(s.page, 'delete_for_good', { ids: made })
  await s.quiet()
  const after = heldNow(s)
  const left = [...idsIn(after.files), ...idsIn(after.trash)].filter((id) => !had.has(id)).length
  console.log(
    `${what}: ${String(made.length)} blocks made, ${String(made.length - inFiles.length)} of them in the trash, ${left === 0 ? 'all taken away' : `${String(left)} still held`}; ${String(linesApart(after.files, before.files))} lines of the files and ${String(linesApart(after.trash, before.trash))} of the trash differ from before them`,
  )
}
