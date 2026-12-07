// A list longer than a statement takes parameters (E18,
// docs/efficiency-audit.md; EA10, docs/plans/ea10-long-lists-by-window.md, §1).
// SQLite takes 32,766 parameters, and three statements that finish a list's
// rows passed one per row, so a list of 33,000 rows threw "too many SQL
// variables" and its page didn't open. A tag's delete passed its carriers
// the same way.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { generateKeyBetween, present, TAGS_BLOCK_ID } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import type { Ctx } from './context.js'
import { deleteTag } from './tag-edits.js'
import { getChildren } from './child-rows.js'

/** Past SQLite's 32,766 parameters. */
const ROWS = 33_000

/** A tag's delete files each of its 33,000 carriers again: seconds, more beside the rest of the suite. */
const SLOW = 60_000

let db: Database
let dir: string
let ctx: Ctx

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-long-lists-'))
  db = openDatabase(dir)
  ctx = { db, requestOrgSync: () => {} }
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** `n` rows under a new node, each optionally tagged; the node's id. */
function longList(n: number, tag: string | null = null): string {
  const parent = 'long-list-parent'
  const block = db.prepare('INSERT INTO blocks (id, content, created_at, updated_at) VALUES (?, ?, 0, 0)')
  const place = db.prepare('INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, 0)')
  const tagged = db.prepare('INSERT INTO block_tags (block_id, tag, created_at) VALUES (?, ?, 0)')
  db.transaction(() => {
    block.run(parent, 'a long list')
    place.run(`${parent}-p`, parent, null, 'a0')
    if (tag !== null) {
      block.run(`tag-${tag}`, tag)
      place.run(`tag-${tag}-p`, `tag-${tag}`, TAGS_BLOCK_ID, 'a0')
    }
    let position: string | null = null
    for (let i = 0; i < n; i++) {
      position = generateKeyBetween(position, null)
      const id = `row-${i}`
      block.run(id, `row ${i}`)
      place.run(`${id}-p`, id, parent, position)
      if (tag !== null) tagged.run(id, tag)
    }
  })()
  return parent
}

describe('a list past 32,766 rows', () => {
  it('opens, each row with its counts and its clone mark', () => {
    const parent = longList(ROWS)
    const rows = getChildren(ctx, parent)
    expect(rows).toHaveLength(ROWS)
    expect(present(rows[ROWS - 1]).block.content).toBe(`row ${ROWS - 1}`)
    expect(rows.every((row) => row.isClone === false)).toBe(true)
  }, SLOW)

  it('lets a tag on that many rows be deleted', () => {
    longList(ROWS, 'many')
    const deleted = deleteTag(ctx, 'many')
    expect(deleted.carriers).toHaveLength(ROWS)
    expect(db.prepare("SELECT COUNT(*) FROM block_tags WHERE tag = 'many'").pluck().get()).toBe(0)
  }, SLOW)
})
