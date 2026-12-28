// What a rebuild of the index reads, and what it can't go on without
// (macedotavares/aleph-backlog#1420, docs/plans/files-kept-online-only.md).
//
// No process of Aleph's reads bytes a sync service keeps online only. Such a
// file, with the size and time its record has, is one Aleph wrote or read
// already: the rebuild takes Aleph's own copy of it (`LastWritten`), once the
// copy's hash is the record's. It downloads nothing and works offline, and
// it trusts the record an ordinary open trusts.
//
// Any other file that is away has something to say that Aleph doesn't hold:
// the rebuild names it (`away`) and reads nothing. The open job waits for it
// (`when-here.ts`), a reload is put off, and any other rebuild refuses.

import { namedByLayout } from '@aleph/org'
import { ONLINE_ONLY_CODE, placeholderByCode } from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import { join } from 'node:path'
import { LABELS_NOTE_FILE, labelsNotePath, readLabelsNote } from './labels-note.js'
import type { LocalState } from './local-state.js'
import { blobId, recordFound, type OrgFileRecord } from './org-file-state.js'
import type { BehindEntry } from './services/labels-behind.js'
import { recordFile, type FoundText } from './workspace-files.js'
import {
  fetchKeptOnline,
  listOrgFiles,
  readOrgTexts,
  unreadError,
  whereFileIs,
  wholeListing,
  type FolderListing,
  type LastWritten,
} from './workspace-folder.js'
import { SETTINGS_DIR } from './workspace-settings.js'
import { TRASH_FILE } from './workspace-trash.js'

/** Files kept online only, by each one's path inside the folder, with its code. */
export type AwayFiles = ReadonlyMap<string, string>

/** What the open job's rebuild does about a file that is away: named for the job to wait for (`wait`), or, its wait out, not asked for again (`waited`). */
export type AwayWait = 'wait' | 'waited'

/** The folder a rebuild reads, and what Aleph holds of it. */
interface RebuildFrom {
  folder: string
  listing: FolderListing
  copies: Pick<LastWritten, 'read'>
  /** The files the index to replace recorded. */
  local: Pick<LocalState, 'orgFiles' | 'orgRecords'>
  /** What the rebuild does about a file that is away (`OpenOptions.away`). */
  away: AwayWait | undefined
  /** The trash file as found. */
  trash: FoundText
  /** A trash of the index's, or the caller's, stands for the file. */
  ownTrash: boolean
}

/** Where a rebuild finds the files it can't read from the folder. */
interface NotHere {
  /** The text of each file whose bytes are online only and as recorded: Aleph's copy. */
  held: Map<string, string>
  /** The recorded files a sync service's placeholder holds and Aleph keeps a copy of, with their codes (#1942): loaded from the copy (`withAway`), and named unread. */
  covered: Map<string, string>
  /** What the rebuild can't go on without, and which can be asked for. */
  away: Map<string, string>
}

/** Whether Aleph can ask for a file kept online only with `code`: not one Nextcloud or ownCloud keeps (#1942). */
const canAsk = (code: string): boolean => code === ONLINE_ONLY_CODE || placeholderByCode(code)?.asks === true

/**
 * Where a rebuild finds the files that aren't here, no file read but Aleph's
 * copies. The open job waits for a recorded file under a placeholder too,
 * before Aleph's copy stands in for it. A file nobody can ask for is waited
 * for by no one: it is covered, or refuses the rebuild as its listing says.
 */
function filesNotHere(from: RebuildFrom): NotHere {
  const out: NotHere = { held: new Map(), covered: new Map(), away: new Map() }
  for (const [path, stamp] of from.listing.files) if (stamp.noBlocks === true && namedByLayout(path)) placeBytes(from, path, out)
  for (const [path, code] of from.listing.unread) if (placeholderByCode(code) !== null && namedByLayout(path)) placeCovered(from, path, code, out)
  // The note of a rename's catch-up: read as none, the rebuild would take old names for labels of the user's own (#1421).
  const note = whereFileIs(labelsNotePath(from.folder))
  if (note.kind === 'away' && canAsk(note.code)) out.away.set(`${SETTINGS_DIR}/${LABELS_NOTE_FILE}`, note.code)
  // A trash loaded as none, its rows would be in no index.
  if (from.trash.kind === 'away' && !from.ownTrash && canAsk(from.trash.code)) out.away.set(`${SETTINGS_DIR}/${TRASH_FILE}`, from.trash.code)
  return out
}

/** Where a file that takes no blocks is found: in Aleph's copy when it is as recorded, with no question asked of the system, else away when its bytes are online only. */
function placeBytes({ folder, copies, local }: RebuildFrom, path: string, out: NotHere): void {
  const at = join(folder, path)
  const record = local.orgRecords?.get(path)
  if (record !== undefined) {
    const place = whereFileIs(at, record)
    const copy = place.kind === 'here' && place.asRecorded === true ? copies.read(path) : null
    if (copy !== null && blobId(copy) === record.blob) {
      out.held.set(path, copy)
      return
    }
  }
  const place = whereFileIs(at)
  if (place.kind === 'away') out.away.set(path, place.code)
}

/** Where a file a placeholder holds is found: in Aleph's copy of a recorded one, unless the open job is to wait for it first. */
function placeCovered({ copies, local, away }: RebuildFrom, path: string, code: string, out: NotHere): void {
  const asks = canAsk(code)
  if (!(away === 'wait' && asks) && local.orgFiles.includes(path) && copies.read(path) !== null) out.covered.set(path, code)
  else if (asks) out.away.set(path, code)
}

/** What a rebuild read: every file's text but those `covered`, and the nodes the note of a rename's catch-up names (EA15b part 2d); or why it can't. */
type RebuildRead =
  | { ok: true; found: Map<string, string>; covered: AwayFiles; behind: Map<string, BehindEntry> }
  | { ok: false; error: unknown; away?: AwayFiles }

/**
 * Every file read, a rebuild's input. A place or a file that won't read
 * refuses the rebuild (#1345): an index built without it would drop its
 * rows. So does a file it can't go on without that is away, the first one's
 * code its error; it is asked for, but by the open job, whose wait asks.
 */
export function readRebuildFiles(from: RebuildFrom): RebuildRead {
  const { folder, listing } = from
  const { held, covered, away } = filesNotHere(from)
  if (from.away === undefined) fetchKeptOnline(new Map([...covered, ...away].map(([path, code]) => [join(folder, path), code])))
  try {
    const files = wholeListing(folder, listing, (path) => namedByLayout(path) && !covered.has(path) && !away.has(path))
    const [first] = away
    if (first !== undefined) return { ok: false, error: unreadError(folder, ...first), away }
    const here = [...files.keys()].filter((path) => namedByLayout(path) && !held.has(path))
    return { ok: true, found: new Map([...held, ...readOrgTexts(folder, here)]), covered, behind: readLabelsNote(folder) }
  } catch (error) {
    // why: the error goes back in the result, and every caller logs it or throws it; the files were only read.
    return { ok: false, error }
  }
}

/** What a rebuild of the index with `records` couldn't go on without, asked before the index is closed (#1420): the session's trash stands for its file. */
export function awayFromRebuild(folder: string, records: ReadonlyMap<string, OrgFileRecord>, copies: Pick<LastWritten, 'read'>): AwayFiles {
  const local = { orgFiles: [...records.keys()], orgRecords: records }
  return filesNotHere({ folder, listing: listOrgFiles(folder), copies, local, away: undefined, trash: { kind: 'missing' }, ownTrash: true }).away
}

/**
 * The records of what a rebuild loaded without the file (#2116), carried into
 * the index it built (`db`), as an open that builds nothing keeps them: each
 * file `covered` by Aleph's copy, while that copy is what the record says the
 * file holds, and the trash's while its file is away and the old index's
 * stood for it (`ownTrash`). Without its month's, the next rebuild would
 * refuse a file it holds a copy of; without the trash's, the file's return
 * would bring back what another computer has emptied since. Returned: the
 * files, as the blobs the folder holds.
 */
export function carryRecords(
  db: Database,
  from: Pick<RebuildFrom, 'copies' | 'trash' | 'ownTrash'> & { local: Pick<LocalState, 'orgRecords' | 'records'> },
  covered: AwayFiles,
): Map<string, { blob: string }> {
  const { copies, local, trash, ownTrash } = from
  const carried = new Map<string, OrgFileRecord>()
  for (const path of covered.keys()) {
    const record = local.orgRecords?.get(path)
    const copy = record === undefined ? null : copies.read(path)
    if (record !== undefined && copy !== null && blobId(copy) === record.blob) carried.set(path, record)
  }
  recordFound(db, carried, [])
  const last = local.records.get(TRASH_FILE)
  if (trash.kind === 'away' && ownTrash && last !== undefined) recordFile(db, TRASH_FILE, last.sha256, last.writtenAt, last.stamp)
  return new Map([...carried].map(([path, { blob }]) => [path, { blob }]))
}
