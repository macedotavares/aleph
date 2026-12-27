// The zone a workspace opens in (docs/plans/home-time-zone.md), read without
// a write: the one its settings file records, else the one the kept index was
// read in, else the Mac's (backlog #1346).
//
// The settings file isn't read while it stands at the size and time the kept
// index recorded and the index's settings are the file's (#1423,
// docs/plans/files-kept-online-only.md): the zone is among them. So a launch
// waits on no file a sync service keeps online only, and reads the zone the
// folder records with the file away. An index whose settings moved ahead of
// the file, or an index from before the sizes and times, reads the file.

import Sqlite from 'better-sqlite3'
import type { Database } from 'better-sqlite3'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { hostTimeZone } from '@aleph/shared'
import { DB_FILENAME } from './db/index.js'
import { hashText } from './org-file-state.js'
import { asRecorded, readRecords } from './workspace-files.js'
import { SETTINGS_FILE, fileZone, settingsFileText, settingsFromIndex } from './workspace-settings.js'

/** The zone the workspace in `folder`, its index in `dir`, opens in. */
export function launchZone(folder: string, dir: string): string {
  const recorded = recordedZone(folder, dir)
  return (recorded === null ? fileZone(folder) : recorded.zone) ?? keptIndexZone(dir) ?? hostTimeZone()
}

/** The zone the settings file records, as the kept index holds it; null where the index can't vouch for the file. */
const recordedZone = (folder: string, dir: string): { zone: string | null } | null =>
  readKept(dir, (db) => {
    const record = readRecords(db).get(SETTINGS_FILE)
    if (record === undefined || !asRecorded(folder, SETTINGS_FILE, record)) return null
    const settings = settingsFromIndex(db)
    return hashText(settingsFileText(settings)) === record.sha256 ? { zone: settings.timeZone } : null
  })

/**
 * The zone the kept index in `dir` was read in; null with no index, one that
 * won't open or read, or one that records none. The open takes its zone from
 * here when the folder's settings file records none that reads (backlog #1346).
 */
export const keptIndexZone = (dir: string): string | null =>
  readKept(dir, (db) => (db.prepare('SELECT zone FROM index_zone WHERE id = 1').pluck().get() as string | undefined) ?? null)

/** What `read` finds in the kept index in `dir`, opened read-only, as `rebuildNeeded` opens it. */
function readKept<T>(dir: string, read: (db: Database) => T | null): T | null {
  const file = join(dir, DB_FILENAME)
  if (!existsSync(file)) return null
  let db: Database | null = null
  try {
    db = new Sqlite(file, { readonly: true, fileMustExist: true })
    return read(db)
  } catch {
    // why: an index that won't open or read has nothing to offer; the open falls back to the file or the Mac, and the index's own checks decide whether it serves.
    return null
  } finally {
    try {
      db?.close()
    } catch {
      // why: the handle is read-only, so a failed close leaves nothing unwritten.
    }
  }
}
