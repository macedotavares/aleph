// The idle check's render, in the jobs process (EA15b part 8d — part 1d of
// the save by heading, docs/plans/ea15-the-budgets.md): at a quiet stretch
// the files the saves wrote are rendered alone from the index, whole and
// without the writer's model, and compared with what each was given, the
// trash file's render beside them. The render's cost is the files' size
// (1.8 s at 500k beside a 106 MB file), so it reads the index here, over a
// read-only connection, while the session answers. A clean check — the
// common case — costs the main process nothing; a difference is a writer
// bug being healed, and the session renders everything and commits it, as
// it always has (`checkFull`).

import { join } from 'node:path'
import Sqlite from 'better-sqlite3'
import { DB_FILENAME } from './db/index.js'
import { registerIndexFunctions } from './db/links.js'
import { registerQueryFunctions } from './db/query-functions.js'
import { blobId, hashText, readOrgFileRecords } from './org-file-state.js'
import { renderFiles } from './org-sync/file-scope.js'
import { FilesCarry } from './org-sync/files-carry.js'
import { renderTrash } from './org-sync/trash-render.js'
import { trashRecord } from './workspace-trash.js'

export interface CheckJob {
  kind: 'check'
  /** The workspace's index folder in app data. */
  dir: string
  /** The files the saves wrote since the check last ran. */
  paths: string[]
}

/** What the check found: clean, or a reason the session renders everything for. */
export interface Checked {
  clean: boolean
  reason?: string
}

/** `rendered` runs between the render and the records' read: a test lands a write there. */
export function runCheckJob(job: CheckJob, rendered: () => void = () => {}): Checked {
  const db = new Sqlite(join(job.dir, DB_FILENAME), { readonly: true, fileMustExist: true })
  try {
    // The serializer's reads may call the index's registered functions.
    registerIndexFunctions(db)
    registerQueryFunctions(db)
    // One read for the render and the records (E102): the render takes tens
    // of seconds at a million, and a reload or a save landing in that time
    // moves the index and a file's record together. Read apart, the render
    // came from before it and the record from after: a file apart that
    // wasn't, and the whole folder rendered on the main process.
    return db.transaction(() => check(db, job, rendered))()
  } finally {
    try {
      db.close()
    } catch {
      // why: the check's handle is read-only, so a failed close leaves nothing unwritten, and the job's process ends with it.
    }
  }
}

function check(db: Sqlite.Database, job: CheckJob, rendered: () => void): Checked {
  const alone = job.paths.length === 0 ? new Map<string, string | null>() : renderFiles(db, job.paths)
  if (alone === null) return { clean: false, reason: 'a render alone cannot scope the files' }
  rendered()
  const records = readOrgFileRecords(db)
  for (const path of job.paths) {
    const text = alone.get(path) ?? null
    const record = records.get(path)
    if (text === null ? record !== undefined : record?.blob !== blobId(text)) {
      return { clean: false, reason: `${path} differs from its render` }
    }
  }
  // The trash file's render, against the file as this Mac last wrote it.
  const trash = renderTrash(db, new FilesCarry(db, alone))
  const record = trashRecord(db)
  if (hashText(trash.text) !== record?.sha256 && !(trash.text === '' && record === null)) {
    return { clean: false, reason: 'the trash file differs from its render' }
  }
  return { clean: true }
}
