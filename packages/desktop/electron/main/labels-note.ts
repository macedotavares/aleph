// The note of a rename's catch-up, in the workspace folder (EA15b part 2d,
// docs/plans/ea15-the-budgets.md, decision 15):
//
//   .aleph/labels-behind.json   { "<node id>": { "name": "<the name its holders are to show>",
//                                                "was": ["<a name a file may still hold>", …] } }
//
// It is what the index lists as behind, written out (`behindNote`,
// `services/labels-behind.ts`): each node whose holders' files may still
// hold a name it had. A rebuild from the files reads it (`open-workspace.ts`)
// so a label equal to one of those names follows the node, where a load
// alone would read it as a label of your own. With no node behind there is
// no file.
//
// The computer that writes the files writes it, and nobody else
// (`workspace-session.ts`, `syncLabelsNote`): before the files of each save,
// and after the landing that takes a node off the list. It is no part of the
// copies' records (`aleph_file_state`) or of a device's file: the index
// decides it, and the writer writes it again from the index whenever the
// two differ. Sorted by id, one node a line, through a temporary file
// renamed over it.

import { rmSync } from 'node:fs'
import { join } from 'node:path'
import type { BehindEntry } from './services/labels-behind.js'
import { objectText, readText, writeCopyText } from './workspace-files.js'
import { SETTINGS_DIR } from './workspace-settings.js'

export const LABELS_NOTE_FILE = 'labels-behind.json'

/** The note's text: none for no node, else one node a line, sorted by id. */
export function renderLabelsNote(note: ReadonlyMap<string, BehindEntry>): string {
  if (note.size === 0) return ''
  return objectText([...note].map(([id, entry]): [string, string] => [id, JSON.stringify({ name: entry.name, was: entry.was })]))
}

/** The note `text` holds; anything but its shape throws. */
export function parseLabelsNote(text: string): Map<string, BehindEntry> {
  const raw: unknown = JSON.parse(text)
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error('the note is no object')
  const note = new Map<string, BehindEntry>()
  for (const [id, value] of Object.entries(raw)) {
    const entry = value as { name?: unknown; was?: unknown } | null
    if (
      typeof entry !== 'object' ||
      entry === null ||
      typeof entry.name !== 'string' ||
      !Array.isArray(entry.was) ||
      !entry.was.every((name): name is string => typeof name === 'string')
    ) {
      throw new Error(`the note's entry for ${id} has another shape`)
    }
    note.set(id, { name: entry.name, was: [...entry.was] })
  }
  return note
}

/** The note's text as `folder` holds it: none when there is no file, or one that can't be read. */
export function readLabelsNoteText(folder: string): string {
  const found = readText(folder, LABELS_NOTE_FILE)
  if (found.kind === 'unreadable') console.error(`[org] ${SETTINGS_DIR}/${LABELS_NOTE_FILE} could not be read:`, found.error)
  return found.kind === 'text' ? found.text : ''
}

/** The note `folder` holds: none when there is no file, and none, with a line logged, for one that can't be read or parsed. */
export function readLabelsNote(folder: string): Map<string, BehindEntry> {
  const text = readLabelsNoteText(folder)
  if (text === '') return new Map()
  try {
    return parseLabelsNote(text)
  } catch (err) {
    console.error(`[org] ${SETTINGS_DIR}/${LABELS_NOTE_FILE} is no note of a rename's catch-up, and is read as none:`, err)
    return new Map()
  }
}

/** Write the note's `text` into `folder`; none removes the file. */
export function writeLabelsNote(folder: string, text: string): void {
  if (text === '') rmSync(join(folder, SETTINGS_DIR, LABELS_NOTE_FILE), { force: true })
  else writeCopyText(folder, LABELS_NOTE_FILE, text)
}
