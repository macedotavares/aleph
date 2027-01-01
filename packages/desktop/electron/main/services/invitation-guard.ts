// No write of the person's hand puts an invitation link into their files
// (backlog #2413). The link carries what joins its node, so it is a secret,
// and the folder syncs: a row's text, a tag's or a field's name and a field's
// value holding a link the stored text didn't hold are refused here, whatever
// surface or connection the write came from. The window opens Join for a
// pasted or dropped link before anything is written (`src/lib/invitation-paste.ts`);
// this is the layer a surface added later can't get past.
//
// What the check leaves alone: a load of the files (a link typed in Emacs is
// the person's and loads as it is), the sharing service's own writes of
// another member's text (`asSharing`), and text another of the person's
// devices wrote, kept beside a row (`notByHand`). A row an older build wrote
// with a link keeps it and takes edits, since the check compares with the
// stored text. Nothing repairs such a row.

import type { Database } from 'better-sqlite3'
import { INVITATION_NOT_WRITTEN, invitationTagFormsIn, invitationsIn } from '@aleph/shared'
import { AppError } from './context.js'
import { sharingLifted } from './shared-guard.js'

const quiet = new WeakMap<Database, number>()

/** `run` with the check lifted on `db`: a write of text another device wrote, which no hand of this person's typed here. */
export function notByHand<T>(db: Database, run: () => T): T {
  quiet.set(db, (quiet.get(db) ?? 0) + 1)
  try {
    return run()
  } finally {
    quiet.set(db, (quiet.get(db) ?? 1) - 1)
  }
}

/**
 * Refuses `text` when it holds an invitation link that the text it replaces,
 * `stored`, didn't hold: as a link, or as a tag's name writes one, its marks
 * made `_`. `stored` is read only once a link is found, so a write with none
 * costs two scans of its text.
 */
export function assertNoNewInvitation(db: Database, text: string, stored: () => string | null | undefined = () => null): void {
  const links = [...invitationsIn(text), ...invitationTagFormsIn(text)]
  if (links.length === 0 || sharingLifted(db) || (quiet.get(db) ?? 0) > 0) return
  const held = stored() ?? ''
  if (links.some((link) => !held.includes(link))) throw AppError.invalidInput(INVITATION_NOT_WRITTEN)
}
