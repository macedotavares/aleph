// A node picker's list before anything is typed: the blocks edited most
// recently (`recentBlocks`), for the node clause and `move to…`.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { HOME_BLOCK_ID, present, PROPERTIES_BLOCK_ID } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import type { Ctx } from './context.js'
import { loadWorkspace } from '../org-sync/load.js'
import { recentBlocks } from './block-search.js'
import { movePlacement } from './placement-edits.js'
import { connectCandidates } from './trail-candidates.js'

let dir: string
let db: Database
let ctx: Ctx

function block(id: string, content: string, updatedAt: number, parentId: string | null = HOME_BLOCK_ID): void {
  db.prepare(
    'INSERT INTO blocks (id, content, type, kind, created_at, updated_at) VALUES (?, ?, NULL, NULL, 0, ?)',
  ).run(id, content, updatedAt)
  if (parentId !== null) {
    db.prepare(
      'INSERT INTO placements (id, block_id, parent_id, position, created_at, is_reference) VALUES (?, ?, ?, ?, 0, 0)',
    ).run(`p-${id}`, id, parentId, `a${updatedAt}`)
  }
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-recent-'))
  db = openDatabase(dir)
  ctx = { db, requestOrgSync: () => {} }
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('recentBlocks', () => {
  it('lists named, placed blocks, the latest edit first', () => {
    block('old', 'Old note', 10)
    block('new', 'New note', 30)
    block('mid', 'Middle note', 20)
    expect(recentBlocks(ctx).map((b) => b.block.id).slice(0, 3)).toEqual(['new', 'mid', 'old'])
  })

  it('leaves out empty rows, unplaced blocks, the trash and schema', () => {
    block('keep', 'A real note', 50)
    block('blank', '   ', 60)
    block('orphan', 'A value block', 70, null)
    block('gone', 'Trashed note', 80)
    db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, 0)').run('gone')
    block('def', 'status', 90, PROPERTIES_BLOCK_ID)
    db.prepare(
      "INSERT INTO property_definitions (id, type, multi, created_at, updated_at) VALUES ('def', 'text', 0, 0, 0)",
    ).run()
    const ids = recentBlocks(ctx).map((b) => b.block.id)
    expect(ids).toContain('keep')
    for (const id of ['blank', 'orphan', 'gone', 'def']) expect(ids).not.toContain(id)
  })

  it('leaves out the rows of a block in the Trash, which go with it', () => {
    block('parent', 'A list', 10)
    block('row', 'A row of the list', 20, 'parent')
    db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, 0)').run('parent')
    expect(recentBlocks(ctx).map((b) => b.block.id)).not.toContain('row')
  })

  it('stops at its limit', () => {
    for (let i = 0; i < 20; i++) block(`b${i}`, `Note ${i}`, i + 1)
    expect(recentBlocks(ctx, 5)).toHaveLength(5)
  })
})

// A value typed in a field is a node whose only place is the field (FD5): the
// lists count it as a place, so it shows beside every other node, with the
// node and field that hold it as its breadcrumb. Date and Number values too.
const STAMP = '[2026-11-24 Tue 09:00]'
const h = (lvl: number, title: string, bid: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${bid}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const v = (n: number) => `rb000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const MEET = v(1)
const CAROL = v(2)
const FACT = v(3)
const WHEN = v(4)
const COUNT = v(5)
const ATTENDEES = v(10)
const FINDING = v(11)
const WHENDEF = v(12)
const COUNTDEF = v(13)

const VALUES_SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  h(3, 'Kickoff', MEET,
    `:attendees: [[id:${CAROL}][Carol Pires]]\n:finding: [[id:${FACT}][Tuned the kiln]]\n:held: [[id:${WHEN}][2026-11-20]]\n:count: [[id:${COUNT}][42]]\n`) +
  h(4, 'Tuned the kiln', FACT, ':KIND: value\n') +
  h(4, '2026-11-20', WHEN, ':KIND: value\n') +
  h(4, '42', COUNT, ':KIND: value\n') +
  h(3, 'Carol Pires', CAROL) +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'attendees', ATTENDEES, ':TYPE: free\n:VALUES: nodes\n:INVERSE: Meetings\n') +
  h(3, 'finding', FINDING, ':TYPE: free\n') +
  h(3, 'held', WHENDEF, ':TYPE: date\n') +
  h(3, 'count', COUNTDEF, ':TYPE: number\n')

describe('recentBlocks and field values', () => {
  it('lists a value typed in a field, with the node and field that hold it, Date and Number values too', () => {
    loadWorkspace(db, VALUES_SOURCE)
    const found = recentBlocks(ctx, 50)
    const ids = found.map((b) => b.block.id)
    expect(ids).toContain(FACT)
    expect(ids).toContain(WHEN)
    expect(ids).toContain(COUNT)
    const value = present(found.find((b) => b.block.id === FACT))
    expect(value.heldIn?.field).toBe('finding')
    expect(value.heldIn?.path.at(-1)?.blockId).toBe(MEET)
  })

  it('offers it in Connect…, as it offers the nodes with a row', async () => {
    loadWorkspace(db, VALUES_SOURCE)
    const ids = (await connectCandidates(ctx, CAROL, '', 12)).map((b) => b.block.id)
    expect(ids).toContain(MEET)
    expect(ids).toContain(FACT)
    expect(ids).toContain(WHEN)
    expect(ids).toContain(COUNT)
  })

  it('leaves out a value whose holder is in the Trash', () => {
    loadWorkspace(db, VALUES_SOURCE)
    db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, 0)').run(MEET)
    expect(recentBlocks(ctx, 50).map((b) => b.block.id)).not.toContain(FACT)
  })

  it('takes a row moved under it, as Move to… does for any node it lists', () => {
    loadWorkspace(db, VALUES_SOURCE)
    const row = db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(CAROL, HOME_BLOCK_ID) as string
    movePlacement(ctx, row, FACT, 'a0')
    expect(db.prepare('SELECT parent_id FROM placements WHERE id = ?').pluck().get(row)).toBe(FACT)
  })
})
