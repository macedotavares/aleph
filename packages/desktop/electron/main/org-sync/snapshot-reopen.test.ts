// The phone's snapshot thread once the index is built again (MC10 of the test
// audit): the reload's rebuild and a rebuild behind the window make a new
// index file under the old name, and `reopened` has the thread open it. A
// thread still reading the file it opened first builds the old snapshot.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { Database } from 'better-sqlite3'
import { present, type GraphSnapshot } from '@aleph/shared'
import { SEARCH, SOURCE, STEP } from '../../../test-support/writer-workspace.js'
import { DB_FILENAME } from '../db/index.js'
import { openWorkspaceIndex } from '../open-workspace.js'
import { loadWorkspace } from './load.js'
import { searchResults } from './snapshot.js'
import { snapshotsHere, startSnapshotThread } from './snapshot-builds.js'
import { writeFolderText } from './test-support.js'

const opts = {
  load: (db: Database, content: string, trash: string) => {
    loadWorkspace(db, content, { trash })
  },
  loadVersion: 'b',
  zone: 'Europe/Lisbon',
}

let root: string
let folder: string
let indexDir: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-snapshot-reopen-'))
  folder = join(root, 'w')
  indexDir = join(root, 'index')
})
afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

/** The index of `text`, written into the folder and loaded: built again from nothing when one stood there. */
function indexOf(text: string): Database {
  writeFolderText(folder, text, opts.zone)
  for (const suffix of ['', '-wal', '-shm']) rmSync(join(indexDir, DB_FILENAME) + suffix, { force: true })
  const opened = openWorkspaceIndex(indexDir, folder, opts)
  if (!opened.ok) throw opened.error
  return opened.db
}

describe('the snapshot thread once the index is built again', () => {
  it('opens the new index file at `reopened`, and builds what the main process builds from it', async () => {
    let db = indexOf(SOURCE)
    // The thread's TypeScript runs through tsx, by a shim that registers it.
    process.env['ALEPH_TSX_WORKER_ENTRY'] = resolve(import.meta.dirname, '../snapshot-worker.ts')
    const thread = startSnapshotThread({
      workerPath: resolve(import.meta.dirname, '../../../test-support/tsx-worker.mjs'),
      indexPath: join(indexDir, DB_FILENAME),
      folder,
      db: () => db,
    })
    try {
      const first = present(await thread.build())
      expect(first).toEqual(await snapshotsHere(folder, () => db).build())

      // A row renamed in the files, and the index built again under the old name.
      db.close()
      db = indexOf(SOURCE.replace('* A step\n', '* A step renamed\n'))
      thread.reopened()
      const again = present(await thread.build())
      expect(again).toEqual(await snapshotsHere(folder, () => db).build())
      expect(again.orgSha256).not.toBe(first.orgSha256)
      // The snapshot the thread writes holds the row as the new index does.
      // A search node's results are run on that index too.
      const results = present(await searchResults({ db, requestOrgSync: () => {} }, again.searchNodes))
      expect(results.get(SEARCH)).toContain(STEP)
      await thread.write(results, again.orgSha256, {})
      const written = JSON.parse(readFileSync(join(folder, '.aleph', 'snapshot.json'), 'utf8')) as GraphSnapshot
      expect(present(written.nodes[STEP]).title).toBe('A step renamed')
      expect(written.nodes[SEARCH]?.results).toEqual(results.get(SEARCH))
      expect(written.orgSha256).toBe(again.orgSha256)
    } finally {
      thread.stop()
      db.close()
    }
  }, 60_000)
})
