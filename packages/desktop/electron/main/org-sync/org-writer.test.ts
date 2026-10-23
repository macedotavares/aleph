// P2's guarantee (docs/plans/p2-saves-write-what-changed.md): a save that
// reads only what changed writes the text a full render writes. Each case
// drives the services, then renders through the writer and in full, and
// holds the two equal; a seeded random walk then mixes the same operations.
// The cases and the walk are shared with the change sets' test
// (`test-support/writer-workspace.ts`).

import { linkRows } from '../../../test-support/link-rows.js'
import {
  DIRECTOR,
  DETAIL,
  FILM,
  MENTION,
  PERSON,
  PROJECT,
  SCENARIOS,
  SOURCE,
  STEP,
  seeded,
  walkOps,
  type Check,
} from '../../../test-support/writer-workspace.js'
import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { addTag, addTagProperty, getOrCreateDate, removeTagProperty, updateBlock } from '../services/blocks.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'
import { OrgWriter } from './org-writer.js'
import { serializeWorkspace } from './sync.js'

async function withWorkspace(fn: (ctx: Ctx, check: Check) => void | Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-org-writer-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, SOURCE)
    const writer = new OrgWriter(db)
    writer.install()
    expect(writer.render().full).not.toBeNull()
    const check = (label: string) => {
      const saved = writer.render()
      const full = serializeWorkspace(db)
      if (saved.text !== full) {
        const a = saved.text.split('\n')
        const b = full.split('\n')
        const at = a.findIndex((line, i) => line !== b[i])
        expect.fail(
          `${label}: the save differs from a full render at line ${at + 1}\n` +
            `  saved: ${a.slice(Math.max(0, at - 2), at + 3).join('\n         ')}\n` +
            `  full:  ${b.slice(Math.max(0, at - 2), at + 3).join('\n         ')}`,
        )
      }
    }
    // A copy of rows reads the writer's own model, as the session's does.
    await fn({ db, requestOrgSync: () => {}, serializeData: () => writer.currentData() }, check)
    writer.uninstall()
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('a save that reads what changed writes what a full render writes', () => {
  for (const [name, run] of SCENARIOS) it(name, () => withWorkspace(run))
})

describe('a tag change writes what it touches (P3)', () => {
  it('a binding renders the tag\'s own headings alone, however many blocks carry it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-org-writer-'))
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, SOURCE)
      const ctx: Ctx = { db, requestOrgSync: () => {} }
      for (const id of [PROJECT, STEP, DETAIL, PERSON, MENTION, FILM]) addTag(ctx, id, 'task')
      const writer = new OrgWriter(db)
      writer.install()
      writer.render()
      addTagProperty(ctx, 'task', DIRECTOR)
      const saved = writer.render()
      expect(saved.text).toBe(serializeWorkspace(db))
      // The definition's heading and its new line in Fields. Before P3 each
      // of the seven blocks carrying #task took an empty row and rendered.
      expect(saved.rendered).toBeLessThanOrEqual(3)
      removeTagProperty(ctx, 'task', DIRECTOR)
      expect(writer.render().rendered).toBeLessThanOrEqual(3)
      writer.uninstall()
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('what a write changed (E5, docs/efficiency-audit.md)', () => {
  it('records nothing for a write that changes nothing the file holds, and the rest as before', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-org-writer-'))
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, SOURCE)
      let asked = 0
      const ctx: Ctx = { db, requestOrgSync: () => { asked++ } }
      const writer = new OrgWriter(db)
      writer.install()
      writer.render()
      expect(writer.changed()).toBe(false)
      // Rows written as they were: an update, and an upsert of the same value.
      db.prepare('UPDATE blocks SET content = content, updated_at = updated_at WHERE id = ?').run(STEP)
      db.prepare('UPDATE placements SET position = position WHERE block_id = ?').run(STEP)
      expect(writer.changed()).toBe(false)
      // A day found asks for no save; a day made does.
      getOrCreateDate(ctx, 2026, 9, 30)
      expect(asked).toBe(0)
      expect(writer.changed()).toBe(false)
      getOrCreateDate(ctx, 2026, 10, 1)
      expect(asked).toBe(1)
      expect(writer.changed()).toBe(true)
      expect(writer.render().text).toBe(serializeWorkspace(db))
      expect(writer.changed()).toBe(false)
      // A column changed is a change, as before.
      updateBlock(ctx, STEP, 'A step, retold', null)
      expect(writer.changed()).toBe(true)
      writer.render()
      // The tables read whole name no block, and still stale the file.
      db.prepare('UPDATE tag_properties SET required = 1 - required WHERE tag = ?').run('task')
      expect(writer.changed()).toBe(true)
      expect(writer.render().text).toBe(serializeWorkspace(db))
      db.prepare('INSERT OR REPLACE INTO org_preamble (id, text) VALUES (1, ?)').run('#+TITLE: Notes')
      expect(writer.changed()).toBe(true)
      expect(writer.render().text).toBe(serializeWorkspace(db))
      expect(writer.changed()).toBe(false)
      writer.uninstall()
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('a random walk over the same operations', () => {
  it('2,000 steps, each save equal to a full render', async () => {
    await withWorkspace(async (ctx, check) => {
      const { ops, at, pick, clipboardSteps } = walkOps(ctx, seeded())
      for (at.n = 0; at.n < 2000; at.n++) {
        // A statement's native memory goes back when the process yields, as
        // the app does between requests; a loop that never yields keeps it.
        if (at.n % 100 === 0) await new Promise(resolve => setImmediate(resolve))
        try {
          pick(ops)()
        } catch {
          // A refused operation (a move into its own subtree, a name taken)
          // changes nothing, or rolls back what it began.
        }
        check(`step ${at.n}`)
      }
      expect(clipboardSteps()).toBeGreaterThan(100)
      // And the links table kept through all of it, as a parse of every text reads them (EA5).
      const links = linkRows(ctx.db)
      expect(links.table).toEqual(links.texts)
    })
  }, 120_000)
})
