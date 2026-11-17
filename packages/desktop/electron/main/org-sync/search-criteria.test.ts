// Relation, text and time criteria for search nodes (O2b), against real rows.
//
// The structure relations read every placement: a clone is the block itself
// (decided 2026-09-25), so Dune cloned under Ideas is a child of Ideas, and
// its chapter is a descendant of Ideas through the clone.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FilterNode, SearchRelation } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { executeSearchQuery } from '../services/search.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'

const STAMP = '[2026-09-25 Fri 10:00]'
const id = (n: number) => `aa000000-0000-4000-a000-0007000000${String(n).padStart(2, '0')}`
const READING = id(1)
const DUNE = id(2)
const CHAPTER = id(3)
const NOTE = id(4)
const IDEAS = id(5)
const FILM = id(6)
const STRAY = id(7)
const SEARCH = id(99)
const ABOUT = 'a1000000-0000-4000-a000-000700000001'

function heading(level: number, title: string, blockId: string, extra = ''): string {
  return `${'*'.repeat(level)} ${title}\n:PROPERTIES:\n:ID: ${blockId}\n:CREATED: ${STAMP}\n${extra}:END:\n`
}

const SOURCE =
  heading(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  heading(2, 'Library', '00000000-0000-0000-0000-000000000002') +
  heading(3, 'shelf', SEARCH, ':KIND: search\n') +
  heading(3, 'Reading list', READING) +
  heading(4, 'Dune', DUNE) +
  heading(5, 'Chapter one', CHAPTER) +
  heading(4, `About [[id:${DUNE}][Dune]] and the sea`, NOTE) +
  heading(3, 'Ideas', IDEAS) +
  heading(3, 'Film', FILM, `:about: [[id:${DUNE}][Dune]]\n`) +
  heading(3, `The id ${DUNE} typed as text`, STRAY) +
  heading(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  heading(3, 'about', ABOUT, ':TYPE: free\n')

const DAY = 24 * 60 * 60 * 1000

async function withCtx<T>(fn: (ctx: Ctx) => T | Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-criteria-'))
  try {
    const db = openDatabase(dir)
    try {
      const ctx: Ctx = { db, requestOrgSync: () => {} }
      loadWorkspace(db, SOURCE)
      // Dune cloned under Ideas.
      db.prepare(
        "INSERT INTO placements (id, block_id, parent_id, position, created_at, is_reference) VALUES ('clone', ?, ?, 'a5', 0, 1)",
      ).run(DUNE, IDEAS)
      // Everything a month old; Dune made two days ago, Film edited today.
      const now = Date.now()
      db.prepare('UPDATE blocks SET created_at = ?, updated_at = ?').run(now - 30 * DAY, now - 30 * DAY)
      db.prepare('UPDATE blocks SET created_at = ? WHERE id = ?').run(now - 2 * DAY, DUNE)
      db.prepare('UPDATE blocks SET updated_at = ? WHERE id = ?').run(now, FILM)
      return await fn(ctx)
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function run(filter: FilterNode): Promise<string[]> {
  return withCtx(async (ctx) =>
    (await executeSearchQuery(ctx, SEARCH, { filter })).map((r) => r.block.content.replace(/\[\[id:[^\]]+\]\[([^\]]*)\]\]/g, '$1')).sort(),
  )
}

const rel = (relation: SearchRelation, target: string): FilterNode => ({ kind: 'relation', relation, target })

describe('structure', () => {
  it('child of: every placement, the clone included', async () => {
    expect(await run(rel('child-of', READING))).toEqual(['About Dune and the sea', 'Dune'])
    expect(await run(rel('child-of', IDEAS))).toEqual(['Dune'])
  })

  it('descendant of reaches through a clone', async () => {
    expect(await run(rel('descendant-of', IDEAS))).toEqual(['Chapter one', 'Dune'])
    expect(await run(rel('descendant-of', READING))).toEqual(['About Dune and the sea', 'Chapter one', 'Dune'])
  })

  it('parent of and ancestor of go up every placement', async () => {
    expect(await run(rel('parent-of', DUNE))).toEqual(['Ideas', 'Reading list'])
    expect(await run(rel('ancestor-of', CHAPTER))).toEqual(['Dune', 'Ideas', 'Reading list'])
  })

  it('a missing target matches nothing', async () => {
    expect(await run(rel('child-of', 'aa000000-0000-4000-a000-00070000dead'))).toEqual([])
  })
})

describe('links', () => {
  it('links to: a link in the content, not the id typed as text', async () => {
    expect(await run(rel('links-to', DUNE))).toEqual(['About Dune and the sea'])
  })

  it('linked from: the blocks a block links to', async () => {
    expect(await run(rel('linked-from', NOTE))).toEqual(['Dune'])
  })

  it('references: links, the parents of its placements, and property values', async () => {
    expect(await run(rel('references', DUNE))).toEqual(['About Dune and the sea', 'Film', 'Ideas', 'Reading list'])
  })
})

describe('text', () => {
  it('matches every word as a prefix, in any order', async () => {
    expect(await run({ kind: 'text', text: 'sea abo' })).toEqual(['About Dune and the sea'])
  })

  it('"exactly" matches the phrase as typed, ignoring case', async () => {
    expect(await run({ kind: 'text', text: 'THE SEA', exact: true })).toEqual(['About Dune and the sea'])
    expect(await run({ kind: 'text', text: 'sea the', exact: true })).toEqual([])
  })

  it('treats % and _ as themselves', async () => {
    expect(await run({ kind: 'text', text: '%', exact: true })).toEqual([])
  })
})

describe('time', () => {
  it('created in the last N days', async () => {
    expect(await run({ kind: 'time', field: 'created', op: 'within', days: 7 })).toEqual(['Dune'])
  })

  it('edited after / before a day', async () => {
    const lastWeek = new Date(Date.now() - 7 * DAY)
    const iso = `${lastWeek.getFullYear()}-${String(lastWeek.getMonth() + 1).padStart(2, '0')}-${String(lastWeek.getDate()).padStart(2, '0')}`
    expect(await run({ kind: 'time', field: 'edited', op: 'after', date: iso })).toEqual(['Film'])
    expect(await run({ kind: 'time', field: 'edited', op: 'before', date: 'today' })).not.toContain('Film')
    expect(await run({ kind: 'time', field: 'edited', op: 'before', date: 'today' })).toContain('Dune')
  })

  it('on a day: from its start to the next', async () => {
    const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    expect(await run({ kind: 'time', field: 'edited', op: 'on', date: 'today' })).toEqual(['Film'])
    const made = new Date(Date.now() - 2 * DAY)
    expect(await run({ kind: 'time', field: 'created', op: 'on', date: isoOf(made) })).toEqual(['Dune'])
    // The day before Dune's, by the calendar: 72 hours back lands on Dune's
    // own day late in the evening of the days after the clocks go back.
    const dayBefore = new Date(made)
    dayBefore.setDate(made.getDate() - 1)
    expect(await run({ kind: 'time', field: 'created', op: 'on', date: isoOf(dayBefore) })).toEqual([])
  })

  it('before or after a moment: to the minute', async () => {
    const pad = (n: number) => String(n).padStart(2, '0')
    const momentOf = (ms: number) => {
      const d = new Date(ms)
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
    }
    // Dune was made two days ago, to the millisecond; the rest a month ago.
    const dune = Date.now() - 2 * DAY
    expect(await run({ kind: 'time', field: 'created', op: 'after', date: momentOf(dune - 60 * 60 * 1000) })).toEqual(['Dune'])
    expect(await run({ kind: 'time', field: 'created', op: 'after', date: momentOf(dune + 60 * 60 * 1000) })).toEqual([])
    expect(await run({ kind: 'time', field: 'created', op: 'before', date: momentOf(dune - 60 * 60 * 1000) })).not.toContain('Dune')
    expect(await run({ kind: 'time', field: 'created', op: 'before', date: momentOf(dune + 60 * 60 * 1000) })).toContain('Dune')
  })

  it('an unreadable date matches nothing', async () => {
    expect(await run({ kind: 'time', field: 'created', op: 'before', date: 'soon' })).toEqual([])
  })
})
