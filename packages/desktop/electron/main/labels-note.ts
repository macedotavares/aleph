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
// (`session/catch-up.ts`, `syncLabelsNote`): before the files of each save,
// and after the landing that takes a node off the list. It is no part of the
// copies' records (`aleph_file_state`) or of a device's file: the index
// decides it, and the writer writes it again from the index whenever the
// two differ. A device's file does name the ids the index lists (backlog
// #65, `Tenure.behind` in `document/role.ts`), for the computers that don't
// write the files; it names nothing of this note. Sorted by id, one node a
// line, through a temporary file renamed over it.
//
// A note a sync service keeps online only is away, never "no note" (#1421,
// docs/plans/files-kept-online-only.md). A rebuild that took it for none
// would read the old names as labels of your own, so it waits for the note,
// and refuses while it is away. The writer leaves it as it is, neither
// written over nor beside its placeholder, and goes on once it is back.

import { rmSync } from 'node:fs'
import { join } from 'node:path'
import type { BehindEntry } from './services/labels-behind.js'
import { objectText, readText, writeCopyText } from './workspace-files.js'
import { askAway, unreadError, whereFileIs } from './workspace-folder.js'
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

/** Where the note lies in `folder`. */
export const labelsNotePath = (folder: string): string => join(folder, SETTINGS_DIR, LABELS_NOTE_FILE)

/** The note's text as `folder` holds it: none when there is no file, or one that can't be read; the code of a note kept online only, which is asked for. */
export function readLabelsNoteText(folder: string): string | { away: string } {
  const found = readText(folder, LABELS_NOTE_FILE)
  if (found.kind === 'unreadable') console.error(`[org] ${SETTINGS_DIR}/${LABELS_NOTE_FILE} could not be read:`, found.error)
  if (found.kind === 'away') return { away: found.code }
  return found.kind === 'text' ? found.text : ''
}

/** The note `folder` holds: none when there is no file, and none, with a line logged, for one that can't be read or parsed. It throws for one kept online only (`unreadError`): what it says is unknown. */
export function readLabelsNote(folder: string): Map<string, BehindEntry> {
  const text = readLabelsNoteText(folder)
  if (typeof text !== 'string') throw unreadError(folder, `${SETTINGS_DIR}/${LABELS_NOTE_FILE}`, text.away)
  if (text === '') return new Map()
  try {
    return parseLabelsNote(text)
  } catch (err) {
    console.error(`[org] ${SETTINGS_DIR}/${LABELS_NOTE_FILE} is no note of a rename's catch-up, and is read as none:`, err)
    return new Map()
  }
}

/** Write the note's `text` into `folder`; none removes the file. False, with nothing written or removed, while the note is kept online only: it is asked for. */
export function writeLabelsNote(folder: string, text: string): boolean {
  const file = labelsNotePath(folder)
  const place = whereFileIs(file)
  if (place.kind === 'away') {
    askAway(file, place.code)
    return false
  }
  if (text === '') rmSync(file, { force: true })
  else writeCopyText(folder, LABELS_NOTE_FILE, text)
  return true
}
