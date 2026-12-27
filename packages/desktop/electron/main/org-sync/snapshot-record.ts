// What the index records of the phone's snapshot (macedotavares/aleph-backlog#1423,
// docs/plans/files-kept-online-only.md): the two hashes the file holds, with
// its size and time, in the row `aleph_file_state` keeps of any file in
// `.aleph/`. An open asks only whether the snapshot is the index's own, and
// the file is the largest there, so one as recorded answers from the row,
// here or online only. One another computer wrote, or none recorded, is read.

import type { Database } from 'better-sqlite3'
import { join } from 'node:path'
import { SNAPSHOT_FILE, now as clockNow } from '@aleph/shared'
import { asRecorded, readRecords, recordFile, stoodThrough } from '../workspace-files.js'
import { readFolderFileAsync, type OrgFileStamp } from '../workspace-folder.js'
import { SETTINGS_DIR } from '../workspace-settings.js'

/** The files a snapshot says it was made of: the index's record its rows are of, and the one its searches ran on. */
export interface SnapshotShas {
  orgSha256: string
  resultsSha256: string
}

/** A snapshot written, with the size and time of the file. */
export interface SnapshotWritten extends SnapshotShas {
  stamp: OrgFileStamp
}

const SHAS = /^([0-9a-f]{64}) ([0-9a-f]{64})$/u

/** Record what the snapshot file holds, as written or read. One that names no run of its searches (a quit before the first) is left out: the next open reads it as before. */
export function recordSnapshot(db: Database, { orgSha256, resultsSha256, stamp }: SnapshotWritten): void {
  const shas = `${orgSha256} ${resultsSha256}`
  if (SHAS.test(shas)) recordFile(db, SNAPSHOT_FILE, shas, clockNow(), stamp)
}

/** The hashes of the snapshot file by its record in `db`, which its size and time must be; null for one to read. */
export function recordedSnapshot(folder: string, db: Database): SnapshotShas | null {
  const record = readRecords(db).get(SNAPSHOT_FILE)
  const [, orgSha256, resultsSha256] = SHAS.exec(record?.sha256 ?? '') ?? []
  if (orgSha256 === undefined || resultsSha256 === undefined || !asRecorded(folder, SNAPSHOT_FILE, record)) return null
  return { orgSha256, resultsSha256 }
}

/**
 * The snapshot's two hashes alone, scanned from the raw text: the open asks
 * whether the file is the index's, and parsing the whole snapshot held the
 * main process 195 ms at 100,000 blocks (EA15b part 8). The fields sit at
 * the top level, written by `writeSnapshot`; a file that holds neither
 * reads as none. Its size and time come with them when they stood through
 * the read.
 */
export async function readSnapshotShas(folder: string): Promise<(SnapshotShas & { stamp: OrgFileStamp | null }) | null> {
  // The snapshot is the phone's copy, built from the index: one missing, away or unreadable reads as none, and the next build writes it whole.
  const file = join(folder, SETTINGS_DIR, SNAPSHOT_FILE)
  const read = await readFolderFileAsync(file)
  if (read.kind !== 'read') return null
  const raw = read.bytes.toString('utf8')
  const field = (name: string): string | null => {
    const m = new RegExp(`"${name}"\\s*:\\s*"([0-9a-f]{64})"`, 'u').exec(raw.slice(0, 4096)) ?? new RegExp(`"${name}"\\s*:\\s*"([0-9a-f]{64})"`, 'u').exec(raw)
    return m?.[1] ?? null
  }
  const orgSha256 = field('orgSha256')
  const resultsSha256 = field('resultsSha256')
  return orgSha256 === null || resultsSha256 === null ? null : { orgSha256, resultsSha256, stamp: stoodThrough(file, read.stamp, read.bytes.length) }
}
