// A computer new to the workspace that finds no `.aleph/document/` while another device's folder is there
// (backlog #1368). With no base to join, it seeds its own document from the files it loaded. A seed's peer comes from
// the files' signature, so two computers that seed the same files make the same operations; `withDevices` seeds both
// of its devices that way. Here the files changed between the first computer's seed and the new one's, as they do in
// a workspace in use, so the two seeds differ. Neither computer then takes the other's writes: each one's edits build
// on its own seed, which no log carries, so the other holds them pending (known: #1378). `it.fails` turns red when that
// is put right, and the test becomes a plain one.

import { describe, expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { hostTimeZone } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { blobId, recordOrgFiles } from '../org-file-state.js'
import { loadWorkspace } from '../org-sync/load.js'
import { renderWorkspace } from '../org-sync/sync.js'
import { renderTrash } from '../org-sync/trash-render.js'
import { updateBlock } from '../services/blocks.js'
import { WorkspaceDocument } from './document.js'
import { differences, indexState } from './test-support.js'
import { exchange, settled, withDevices, type Device } from '../../../test-support/devices.js'
import { PERSON, PROJECT, STEP } from '../../../test-support/writer-workspace.js'
import { listRowsApart } from '../../../test-support/list-rows.js'

const content = (d: Device, id: string) => d.ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id)

/** The first computer writes and saves; the new one loads those files with no base there, seeds, and each writes once. */
async function seededApart(check: (a: Device, c: Device) => void): Promise<void> {
  await withDevices(
    (a) => {
      // A write after the first computer's seed: the files change, and so would a seed of them.
      updateBlock(a.ctx, PROJECT, 'Written after the first seed', null)
      settled(a)
      expect(a.doc.folder.latestBase(), 'the first computer wrote a base').not.toBeNull()
      const saved = renderWorkspace(a.ctx.db)
      const trash = renderTrash(a.ctx.db, saved.written).text
      // The base has not arrived on the new computer: sync brought the devices' folders first.
      rmSync(join(a.doc.folder.folder, '.aleph', 'document'), { recursive: true, force: true })
      const dir = join(a.doc.folder.folder, '..', 'c')
      const db = openDatabase(dir)
      const zone = hostTimeZone()
      loadWorkspace(db, saved.text, { zone, trash })
      // The files it loaded, recorded as an open records them: what its seed's peer comes from.
      recordOrgFiles(db, new Map([['home.org', { blob: blobId(saved.text), size: saved.text.length, mtimeMs: 0 }]]), [], { all: [] }, 'test')
      const clock = { now: a.clock.now }
      const doc = new WorkspaceDocument(db, { dir, folder: a.doc.folder.folder, zone, later: () => {}, now: () => clock.now, writes: () => false })
      const c: Device = { ctx: { db, requestOrgSync: () => {} }, doc, clock, role: { writes: false } }
      try {
        doc.open()
        doc.settle()
        expect(doc.joined, 'no base to join: it seeded its own').toBeNull()
        expect(doc.store.meta('seed'), 'a seed apart from the first computer’s').not.toBe(a.doc.store.meta('seed'))
        expect(differences(indexState(c.ctx.db), indexState(a.ctx.db)), 'its index, from the files').toEqual([])
        // A write on each after the new computer came, each taking the other's.
        updateBlock(a.ctx, PERSON, 'Written on the first, after the new one came', null)
        settled(a)
        updateBlock(c.ctx, STEP, 'Written on the new computer', null)
        settled(c)
        exchange([a, c])
        check(a, c)
      } finally {
        doc.close()
        db.close()
      }
    },
    [true, false],
  )
}

describe('a computer new to the workspace that finds no base, seeding apart from the others', () => {
  it('seeds apart from the first computer, from the files it loaded, and each keeps its own write', async () => {
    await seededApart((a, c) => {
      expect(content(a, PERSON)).toBe('Written on the first, after the new one came')
      expect(content(c, STEP)).toBe('Written on the new computer')
    })
  }, 120_000)

  it.fails(
    "takes the others' writes, and they take its own (known: #1378)",
    async () => {
      await seededApart((a, c) => {
        expect(content(c, PERSON), "the first computer's write, on the new one").toBe('Written on the first, after the new one came')
        expect(content(a, STEP), "the new computer's write, on the first").toBe('Written on the new computer')
        expect(differences(indexState(c.ctx.db), indexState(a.ctx.db)), 'the two indexes').toEqual([])
        for (const d of [a, c]) expect(listRowsApart(d.ctx.db, 'after')).toBe('')
      })
    },
    120_000,
  )
})
