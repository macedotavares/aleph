// A computer new to the workspace while the base is still arriving (backlog #1346). Sync brings
// `.aleph/document/` file by file, so a base's manifest can come before its packs. Joined then, the packs still to
// come read as empty, and the join took every block they hold out of the new computer's index. The joins of a whole
// base are devices.test.ts's (a computer new to the workspace).

import { describe, expect, it } from 'vitest'
import { renameSync } from 'node:fs'
import { join } from 'node:path'
import { HOME_BLOCK_ID, bucketOf, hostTimeZone } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { renderWorkspace } from '../org-sync/sync.js'
import { renderTrash } from '../org-sync/trash-render.js'
import { updateBlock } from '../services/block-edits.js'
import { WorkspaceDocument } from './document.js'
import { DocumentFolder, PACK_BUCKETS } from './folder.js'
import { settled, withDevices } from '../../../test-support/devices.js'
import { PERSON } from '../../../test-support/writer-workspace.js'

describe('a computer new to the workspace, while the base arrives', () => {
  it('joins no base with a pack still to come, and keeps every row of the files in its index', async () => {
    await withDevices(
      (a) => {
        const base = a.doc.folder.latestBase()
        if (base === null) throw new Error('the writer wrote no base')
        // The pack holding Home's bucket has not arrived yet.
        const pack = Math.floor(bucketOf(HOME_BLOCK_ID, base.buckets) / PACK_BUCKETS)
        const path = join(a.doc.folder.folder, '.aleph', 'document', base.version, `pack-${String(pack).padStart(2, '0')}.loro`)
        renameSync(path, `${path}.away`)
        // The new computer: an index from the files a saves, and no document.
        const saved = renderWorkspace(a.ctx.db)
        const trash = renderTrash(a.ctx.db, saved.written).text
        const dir = join(a.doc.folder.folder, '..', 'c')
        const db = openDatabase(dir)
        const zone = hostTimeZone()
        loadWorkspace(db, saved.text, { zone, trash })
        const doc = new WorkspaceDocument(db, { dir, folder: a.doc.folder.folder, zone, later: () => {}, now: () => a.clock.now, writes: () => false })
        try {
          doc.open()
          doc.settle()
          const ids = (d: typeof db) => d.prepare('SELECT id FROM blocks ORDER BY id').pluck().all() as string[]
          const missing = ids(a.ctx.db).filter((id) => !new Set(ids(db)).has(id))
          expect(missing).toEqual([])
          expect(ids(db)).toContain(HOME_BLOCK_ID)
          // It seeds its own document, as with no base, and merges once the base has come (probe 2c, #1346's plan).
          expect(doc.joined).toBeNull()
        } finally {
          doc.close()
          db.close()
        }
      },
      [true, false],
    )
  })
})

describe('a computer new to the workspace, beside a log of another lineage (#1391)', () => {
  it('takes no log of another lineage as it joins (#1391)', async () => {
    await withDevices(
      (a) => {
        updateBlock(a.ctx, PERSON, 'Written on the first before the new one came', null)
        settled(a)
        const zone = hostTimeZone()
        const [firstLog] = a.doc.folder.logs()
        if (firstLog === undefined) throw new Error('the first computer wrote no log')
        // A device of another lineage, whose log holds a record as the first computer's does.
        const records = a.doc.folder.readLog(firstLog.path).records.slice(0, 1)
        new DocumentFolder(a.doc.folder.folder, 'other-lineage').append(records, a.clock.now, zone, '999')
        const saved = renderWorkspace(a.ctx.db)
        const trash = renderTrash(a.ctx.db, saved.written).text
        const dir = join(a.doc.folder.folder, '..', 'c')
        const db = openDatabase(dir)
        loadWorkspace(db, saved.text, { zone, trash })
        const doc = new WorkspaceDocument(db, { dir, folder: a.doc.folder.folder, zone, later: () => {}, now: () => a.clock.now, writes: () => false })
        try {
          doc.open()
          doc.settle()
          expect(doc.joined, 'it joined the base').not.toBeNull()
          const [otherLog] = doc.folder.logs('other-lineage')
          expect(doc.store.heard('other-lineage', otherLog?.day ?? '')?.offset, 'the other lineage’s log, heard with nothing taken').toBe(0)
          expect(
            doc.store.stored().filter((b) => doc.store.snapshot(b)?.pending !== undefined),
            'buckets pending',
          ).toEqual([])
        } finally {
          doc.close()
          db.close()
        }
      },
      [true, false],
    )
  })
})

describe("a document's lineage (#1378)", () => {
  it("a computer that seeds records its seed and when, and one that joins records the base's, in the store and the device file", async () => {
    await withDevices((a, b) => {
      const seed = a.doc.store.meta('seed')
      expect(seed).not.toBeNull()
      expect(a.doc.store.meta('seededAt')).toBe(String(a.clock.now))
      expect(a.doc.lineage()).toEqual({ seed, at: a.clock.now })
      const base = a.doc.folder.latestBase()
      expect(base).toMatchObject({ seed, seededAt: a.clock.now })
      expect(a.doc.folder.readDevice(a.doc.identity.id)).toMatchObject({ seed, seededAt: a.clock.now })
      // The second joined the first's base.
      expect(b.doc.joined).not.toBeNull()
      expect(b.doc.store.meta('seed')).toBe(seed)
      expect(b.doc.store.meta('seededAt')).toBe(String(a.clock.now))
      expect(b.doc.folder.readDevice(b.doc.identity.id)).toMatchObject({ seed, seededAt: a.clock.now })
    })
  })
})
