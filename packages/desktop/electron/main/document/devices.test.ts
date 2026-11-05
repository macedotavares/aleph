// Two devices over one folder (EA13b, docs/plans/ea13-devices-in-sync.md,
// Tests): each with its own index, document and app data, seeded from the
// same files. One writes and the other takes its log: the second's index
// reads as the first's, and its document writes nothing back.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { hostTimeZone } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { renderWorkspace } from '../org-sync/sync.js'
import { throughFolder } from '../org-sync/test-support.js'
import type { Ctx } from '../services/context.js'
import { SOURCE, seeded, walkOps } from '../../../test-support/writer-workspace.js'
import { WorkspaceDocument } from './document.js'
import { differences, documentState, indexState } from './test-support.js'

interface Device {
  ctx: Ctx
  doc: WorkspaceDocument
  clock: { now: number }
}

/**
 * Two devices over one folder, each seeded from the walk's workspace as
 * Aleph saves it: a load gives a heading the file names no id for a new
 * one each time (a tag's `Fields`), and a seed is a function of the files
 * Aleph saved. Everything goes after `fn`.
 */
async function withDevices(fn: (a: Device, b: Device) => void | Promise<void>): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), 'aleph-devices-'))
  const zone = hostTimeZone()
  const folder = join(root, 'folder')
  const made: Device[] = []
  try {
    const first = openDatabase(join(root, 'source'))
    loadWorkspace(first, throughFolder(SOURCE, zone), { zone })
    const text = renderWorkspace(first).text
    first.close()
    for (const name of ['a', 'b']) {
      const dir = join(root, name)
      const db = openDatabase(dir)
      loadWorkspace(db, text, { zone })
      const clock = { now: Date.UTC(2026, 10, 5, 12) }
      const doc = new WorkspaceDocument(db, { dir, folder, zone, later: () => {}, now: () => clock.now })
      doc.open()
      doc.settle()
      doc.store.takeOutbox()
      made.push({ ctx: { db, requestOrgSync: () => {} }, doc, clock })
    }
    await fn(made[0]!, made[1]!)
  } finally {
    for (const d of made) {
      d.doc.close()
      d.ctx.db.close()
    }
    rmSync(root, { recursive: true, force: true })
  }
}

// More walks, longer: `DEVICES_SEEDS=5 DEVICES_STEPS=2000`.
const SEEDS = Number(process.env['DEVICES_SEEDS'] ?? 1)
const STEPS = Number(process.env['DEVICES_STEPS'] ?? 300)
/** Steps between the second device's takes. */
const EVERY = 3

describe('another device (EA13b)', () => {
  it.each(Array.from({ length: SEEDS }, (_, i) => i))("takes another device's writes from its log (seed %i)", async seed => {
    await withDevices(async (a, b) => {
      const { ops, at, pick } = walkOps(a.ctx, seeded(0xde5 + seed), { calendar: false })
      for (at.n = 0; at.n < STEPS; at.n++) {
        if (at.n % 50 === 0) await new Promise(resolve => setImmediate(resolve))
        try {
          pick(ops)()
        } catch {
          // A refused operation changes nothing.
        }
        a.doc.changed()
        a.doc.settle()
        a.doc.saved()
        if (at.n % EVERY !== EVERY - 1) continue
        b.doc.take()
        b.doc.settle()
        expect(differences(indexState(b.ctx.db), indexState(a.ctx.db)), `step ${at.n}`).toEqual([])
        expect(differences(documentState(b.doc.store), documentState(a.doc.store)), `step ${at.n}`).toEqual([])
        expect(b.doc.store.takeOutbox().map(([bucket]) => bucket), `step ${at.n}: written back`).toEqual([])
      }
    })
  }, 300_000)
})
