// P2's guarantee (docs/plans/p2-saves-write-what-changed.md): a save that
// reads only what changed writes the files a full render writes (by file
// since EA12a, docs/plans/ea12-the-folder-of-org-files.md), and the files
// join into the one text the index renders whole: a load of them builds
// what the index holds, the order of every list included. Each case drives
// the services, then renders through the writer and in full, and holds them
// equal; a seeded random walk then mixes the same operations.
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
import { HOME_BLOCK_ID, ROOT_BLOCK_ID, joinFolder, serialize } from '@aleph/org'
import { loadWorkspace } from './load.js'
import { OrgWriter } from './org-writer.js'
import { loadSerializeData } from './serialize-data.js'
import { renderFolder } from './sync.js'
import { IndexFiles, renderFiles } from './file-scope.js'
import { throughFolder } from './test-support.js'

/** `got` against `want`, line by line, failing where they part. */
function same(label: string, got: string, want: string): void {
  if (got === want) return
  const a = got.split('\n')
  const b = want.split('\n')
  const at = a.findIndex((line, i) => line !== b[i])
  expect.fail(
    `${label} at line ${at + 1}\n` +
      `  saved: ${a.slice(Math.max(0, at - 2), at + 3).join('\n         ')}\n` +
      `  full:  ${b.slice(Math.max(0, at - 2), at + 3).join('\n         ')}`,
  )
}

/** The index as one text, Root as the join makes it from Home's creation. */
function whole(db: Parameters<typeof loadSerializeData>[0]): string {
  const data = loadSerializeData(db)
  const created = data.blocks.get(HOME_BLOCK_ID)![1]
  const blocks = new Map(data.blocks)
  blocks.set(ROOT_BLOCK_ID, ['Root', created, created])
  return serialize({ ...data, blocks })
}

/** How often each file rendered alone (`renderFiles`, the idle check's) found a shape it can't scope. */
const unscoped = { checks: 0, whole: 0 }

async function withWorkspace(fn: (ctx: Ctx, check: Check) => void | Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-org-writer-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, throughFolder(SOURCE))
    const writer = new OrgWriter(db)
    writer.install()
    expect(writer.render().full).not.toBeNull()
    // Every file a render has written, so one the index no longer writes is asked for too.
    const seen = new Set<string>()
    const check = (label: string) => {
      const saved = writer.render()
      const full = renderFolder(db)
      expect([...saved.files.keys()].sort(), label).toEqual([...full.files.keys()].sort())
      for (const [path, text] of full.files) same(`${label}: the save of ${path} differs from a full render`, saved.files.get(path)!, text)
      same(`${label}: the files join into another text than the index's`, joinFolder(saved.files).text, whole(db))
      // And each file rendered alone, as the idle check renders it (EA12a).
      for (const path of full.files.keys()) seen.add(path)
      // And where the index says each heading and each placement line is
      // written: the reload by file reads the files those name (EA12a).
      const where = new IndexFiles(db)
      for (const [path, text] of full.files) {
        let level = 0
        let line: string | null = null
        for (const l of text.split('\n')) {
          const stars = /^(\*+) (.*)$/u.exec(l)
          if (stars !== null) {
            level = stars[1]!.length
            line = stars[2]!
            const link = /^\[\[(?:id|ref):([^\]]+)\]\[[^\]]*\]\]$/u.exec(line)
            if (link !== null && !where.placeFiles(link[1]!).includes(path)) {
              expect.fail(`${label}: the line placing ${link[1]} is in ${path}, and the index names ${where.placeFiles(link[1]!).join(', ')}`)
            }
            continue
          }
          const id = /^:ID: (\S+)$/u.exec(l)
          if (id === null || line === null) continue
          if (where.headingFile(id[1]!) !== path) {
            expect.fail(`${label}: the heading of ${id[1]} (${line}, level ${level}) is in ${path}, and the index names ${where.headingFile(id[1]!)}`)
          }
          line = null
        }
      }
      // One at a time: what a file reads from the others comes from the index.
      for (const path of seen) {
        const alone = renderFiles(db, [path])
        unscoped.checks++
        if (alone === null) {
          unscoped.whole++
          continue
        }
        same(`${label}: ${path} rendered alone differs from a full render`, alone.get(path) ?? '(no file)', full.files.get(path) ?? '(no file)')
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
      expect(saved.files).toEqual(renderFolder(db).files)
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
      expect(writer.render().files).toEqual(renderFolder(db).files)
      expect(writer.changed()).toBe(false)
      // A column changed is a change, as before.
      updateBlock(ctx, STEP, 'A step, retold', null)
      expect(writer.changed()).toBe(true)
      writer.render()
      // The tables read whole name no block, and still stale the file.
      db.prepare('UPDATE tag_properties SET required = 1 - required WHERE tag = ?').run('task')
      expect(writer.changed()).toBe(true)
      expect(writer.render().files).toEqual(renderFolder(db).files)
      db.prepare('INSERT OR REPLACE INTO org_preamble (id, text) VALUES (1, ?)').run('#+TITLE: Notes')
      expect(writer.changed()).toBe(true)
      expect(writer.render().files).toEqual(renderFolder(db).files)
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
      // The idle check rendered the files alone nearly always.
      expect(unscoped.whole).toBeLessThan(unscoped.checks / 20)
      // And the links table kept through all of it, as a parse of every text reads them (EA5).
      const links = linkRows(ctx.db)
      expect(links.table).toEqual(links.texts)
    })
  }, 120_000)
})
