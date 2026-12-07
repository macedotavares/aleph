// Rules that lived in placements.ts until its split (docs/plans/split-placements.md), where a wrong answer makes
// no sound: which place of a node placed in several holds its body in the files (`pickCanonicalPlacement`, and
// `canonicalParents` for every node at once, in ancestor-paths.ts; a wrong order rewrites the files at every save,
// with nothing seen); a text's links reduced to their labels (`stripOrgLinks`, org-links.ts); the cycles a clone or
// a move would make (clones.ts, placement-edits.ts); a clone filed in the Library; and the row a parent lists for a
// node (`getChildUnder`, child-rows.ts) (MB8, docs/test-audit.md).

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { DAYS_BLOCK_ID, LIBRARY_BLOCK_ID, present, PROPERTIES_BLOCK_ID } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import type { Ctx } from './context.js'
import { stripOrgLinks } from './org-links.js'
import { convertToClone } from './clones.js'
import { movePlacement } from './placement-edits.js'
import { childPlaces, getChildren, getChildUnder, placementsUnder } from './child-rows.js'
import { canonicalParents, pickCanonicalPlacement } from './ancestor-paths.js'

let dir: string
let db: Database
let ctx: Ctx

function insertBlock(id: string, content: string): void {
  db.prepare(
    'INSERT INTO blocks (id, content, type, kind, created_at, updated_at) VALUES (?, ?, NULL, NULL, 0, 0)',
  ).run(id, content)
}

function insertPlacement(
  id: string,
  blockId: string,
  parentId: string | null,
  position: string,
  createdAt: number,
): void {
  db.prepare(
    'INSERT INTO placements (id, block_id, parent_id, position, created_at, is_reference) VALUES (?, ?, ?, ?, ?, 0)',
  ).run(id, blockId, parentId, position, createdAt)
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-placements-'))
  db = openDatabase(dir)
  ctx = { db, requestOrgSync: () => {} }
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('pickCanonicalPlacement', () => {
  it('returns null for a block with no placements', () => {
    insertBlock('b1', 'lonely')
    expect(pickCanonicalPlacement(ctx, 'b1')).toBeNull()
  })

  it('prefers the Library placement over an older one elsewhere', () => {
    insertBlock('home', 'somewhere else')
    insertBlock('b1', 'target')
    insertPlacement('p-home', 'home', LIBRARY_BLOCK_ID, 'a0', 1)
    // The non-Library placement is older and inserted first, so only the
    // `(parent_id = library) DESC` leg can put the Library one on top.
    insertPlacement('p-old', 'b1', 'home', 'a0', 10)
    insertPlacement('p-lib', 'b1', LIBRARY_BLOCK_ID, 'a1', 20)

    expect(pickCanonicalPlacement(ctx, 'b1')?.id).toBe('p-lib')
  })

  it('falls back to the oldest placement when none is under Library', () => {
    insertBlock('h1', 'first home')
    insertBlock('h2', 'second home')
    insertBlock('b1', 'target')
    insertPlacement('p-h1', 'h1', LIBRARY_BLOCK_ID, 'a0', 1)
    insertPlacement('p-h2', 'h2', LIBRARY_BLOCK_ID, 'a1', 1)
    // Inserted newest-first, so insertion order can't accidentally pass.
    insertPlacement('p-new', 'b1', 'h2', 'a0', 99)
    insertPlacement('p-old', 'b1', 'h1', 'a0', 5)

    expect(pickCanonicalPlacement(ctx, 'b1')?.id).toBe('p-old')
  })

  it('breaks a created_at tie by rowid — the first row inserted wins', () => {
    // Every placement written in one org load shares a timestamp, so this
    // tie is the common case, not an edge case. Lowest rowid keeps the
    // choice stable across saves; anything else reshuffles the org file.
    insertBlock('h1', 'first home')
    insertBlock('h2', 'second home')
    insertBlock('b1', 'target')
    insertPlacement('p-h1', 'h1', LIBRARY_BLOCK_ID, 'a0', 1)
    insertPlacement('p-h2', 'h2', LIBRARY_BLOCK_ID, 'a1', 1)
    insertPlacement('p-first', 'b1', 'h1', 'z9', 42)
    insertPlacement('p-second', 'b1', 'h2', 'a0', 42)

    expect(pickCanonicalPlacement(ctx, 'b1')?.id).toBe('p-first')
  })
})

describe('canonicalParents', () => {
  it('answers for every block what pickCanonicalPlacement answers for one', () => {
    for (const id of ['h1', 'h2', 'lib', 'old', 'tie']) insertBlock(id, id)
    insertPlacement('p-h1', 'h1', LIBRARY_BLOCK_ID, 'a0', 1)
    insertPlacement('p-h2', 'h2', LIBRARY_BLOCK_ID, 'a1', 1)
    // The Library wins over an older placement.
    insertPlacement('p-lib-old', 'lib', 'h1', 'a0', 10)
    insertPlacement('p-lib', 'lib', LIBRARY_BLOCK_ID, 'a2', 20)
    // The oldest wins, inserted newest first.
    insertPlacement('p-old-new', 'old', 'h2', 'a0', 99)
    insertPlacement('p-old', 'old', 'h1', 'a1', 5)
    // A tie goes to the first inserted.
    insertPlacement('p-tie-1', 'tie', 'h1', 'z9', 42)
    insertPlacement('p-tie-2', 'tie', 'h2', 'a0', 42)

    const bulk = canonicalParents(ctx)
    for (const id of ['h1', 'h2', 'lib', 'old', 'tie']) {
      expect(bulk.get(id), id).toBe(pickCanonicalPlacement(ctx, id)?.parentId)
    }
    expect(bulk.get('lib')).toBe(LIBRARY_BLOCK_ID)
    expect(bulk.get('old')).toBe('h1')
    expect(bulk.get('tie')).toBe('h1')
  })
})

describe('stripOrgLinks', () => {
  it('reduces a link to its label and leaves surrounding text alone', () => {
    expect(stripOrgLinks('see [[id:abc][Design Review]] today')).toBe('see Design Review today')
  })

  it('leaves link-free content untouched', () => {
    expect(stripOrgLinks('plain text')).toBe('plain text')
  })
})

// TASKS.md, found 2026-09-29 by the spec audit: an @-mention of an ancestor
// became a clone under its own descendant, where a move refuses the cycle.
// Refused, the row stays a block holding the link, as a date's does.
describe('convertToClone refuses a cycle', () => {
  function tree(): void {
    insertBlock('grand', 'Grandparent')
    insertPlacement('p-grand', 'grand', LIBRARY_BLOCK_ID, 'a0', 0)
    insertBlock('mid', 'Parent')
    insertPlacement('p-mid', 'mid', 'grand', 'a0', 1)
    insertBlock('row', '[[id:grand][Grandparent]]')
    insertPlacement('p-row', 'row', 'mid', 'a0', 2)
    insertBlock('direct', '[[id:mid][Parent]]')
    insertPlacement('p-direct', 'direct', 'mid', 'a1', 3)
  }
  const placementsOf = (id: string) =>
    db.prepare('SELECT parent_id FROM placements WHERE block_id = ? ORDER BY parent_id').pluck().all(id)

  it('a mention of an ancestor, deeper down', () => {
    tree()
    expect(() => convertToClone(ctx, 'p-row', 'grand')).toThrow(/inside itself/)
    expect(placementsOf('grand')).toEqual([LIBRARY_BLOCK_ID])
    expect(placementsOf('row')).toEqual(['mid'])
  })

  it('a mention of the parent it sits under', () => {
    tree()
    expect(() => convertToClone(ctx, 'p-direct', 'mid')).toThrow(/inside itself/)
    expect(placementsOf('mid')).toEqual(['grand'])
  })
})

describe('convertToClone and the Library', () => {
  // The container the user @-mentioned into: a plain block under Library.
  function container(): string {
    insertBlock('c-parent', 'somewhere')
    insertPlacement('p-cparent', 'c-parent', LIBRARY_BLOCK_ID, 'a0', 0)
    insertBlock('host', 'a host block')
    insertPlacement('p-host', 'host', 'c-parent', 'a0', 1)
    return 'p-host'
  }

  it('files an ordinary referenced block in the Library', () => {
    const host = container()
    // Under a parent of its own: a block the host's parent already holds
    // cannot be placed there a second time (see clone-same-parent.test.ts).
    insertBlock('elsewhere', 'another parent')
    insertPlacement('p-elsewhere', 'elsewhere', LIBRARY_BLOCK_ID, 'a1', 2)
    insertBlock('target', 'an ordinary block')
    insertPlacement('p-target', 'target', 'elsewhere', 'a0', 3)
    convertToClone(ctx, host, 'target')
    const parents = db
      .prepare('SELECT parent_id FROM placements WHERE block_id = ?')
      .all('target') as Array<{ parent_id: string | null }>
    expect(parents.map(r => r.parent_id)).toContain(LIBRARY_BLOCK_ID)
  })

  it('leaves a property definition out of it', () => {
    // Binding a property into a tag's `Fields` container comes through here.
    // That is how `difficulty` and `company` once became Library entries in
    // the real workspace.
    insertBlock('def', 'difficulty')
    insertPlacement('p-def', 'def', PROPERTIES_BLOCK_ID, 'a0', 2)
    db.prepare(
      'INSERT INTO property_definitions (id, type, multi, created_at, updated_at) ' +
        "VALUES (?, 'text', 0, 0, 0)",
    ).run('def')
    convertToClone(ctx, container(), 'def')
    const parents = db
      .prepare('SELECT parent_id FROM placements WHERE block_id = ?')
      .all('def') as Array<{ parent_id: string | null }>
    expect(parents.map(r => r.parent_id)).not.toContain(LIBRARY_BLOCK_ID)
    // The reference itself is still made — only the filing is skipped.
    expect(parents.map(r => r.parent_id)).toContain('c-parent')
  })
})

describe('movePlacement and cycles', () => {
  // A > B > C, and C cloned under D at the top.
  beforeEach(() => {
    for (const [id, text] of [['A', 'a'], ['B', 'b'], ['C', 'c'], ['D', 'd']]) insertBlock(present(id), present(text))
    insertPlacement('pA', 'A', LIBRARY_BLOCK_ID, 'a0', 1)
    insertPlacement('pB', 'B', 'A', 'a0', 2)
    insertPlacement('pC', 'C', 'B', 'a0', 3)
    insertPlacement('pD', 'D', LIBRARY_BLOCK_ID, 'a1', 4)
    insertPlacement('pC2', 'C', 'D', 'a0', 5)
  })

  it('refuses to put a block under itself', () => {
    expect(() => movePlacement(ctx, 'pA', 'A', 'a0')).toThrow(/inside itself/)
  })

  it('refuses to put a block under its own descendant', () => {
    expect(() => movePlacement(ctx, 'pA', 'C', 'a0')).toThrow(/inside itself/)
  })

  it('follows every placement of a clone on the way up', () => {
    // D sits above C's second placement, so D under C is a cycle too.
    expect(() => movePlacement(ctx, 'pD', 'C', 'a0')).toThrow(/inside itself/)
  })

  it('lets a block move anywhere else', () => {
    const moved = movePlacement(ctx, 'pB', 'D', 'a1')
    expect(moved.parentId).toBe('D')
  })
})

describe('getChildUnder', () => {
  it('reads the row getChildren lists for the block, and null where it has no place', () => {
    insertBlock('parent', 'Parent')
    insertBlock('a', 'A, mentioning [[id:b][B]]')
    insertBlock('b', 'B')
    insertBlock('elsewhere', 'Elsewhere')
    insertPlacement('pp', 'parent', null, 'a0', 0)
    insertPlacement('pa', 'a', 'parent', 'a0', 0)
    insertPlacement('pb', 'b', 'parent', 'a1', 0)
    insertPlacement('pe', 'elsewhere', null, 'a1', 0)
    // A second place for B: its counts and clone mark come with the row.
    insertPlacement('pb2', 'b', 'elsewhere', 'a0', 1)
    const listed = getChildren(ctx, 'parent')
    expect(getChildUnder(ctx, 'parent', 'b')).toEqual(listed.find((r) => r.block.id === 'b'))
    expect(getChildUnder(ctx, 'parent', 'a')).toEqual(listed.find((r) => r.block.id === 'a'))
    expect(getChildUnder(ctx, 'parent', 'elsewhere')).toBeNull()
  })
})

describe('placementsUnder', () => {
  it('keeps the placements under the page, through any place of a row, and drops the others', () => {
    for (const id of ['page', 'a', 'b', 'other', 'c']) insertBlock(id, id)
    insertPlacement('pPage', 'page', null, 'a0', 0)
    insertPlacement('pa', 'a', 'page', 'a0', 0)
    insertPlacement('pb', 'b', 'a', 'a0', 0)
    insertPlacement('pOther', 'other', null, 'a1', 0)
    // `c` is a child of `a` wherever `a` shows: its place under another row of the page counts too.
    insertPlacement('pc', 'c', 'a', 'a1', 0)
    insertPlacement('pc2', 'c', 'other', 'a0', 1)
    expect(placementsUnder(ctx, 'page', ['pPage', 'pa', 'pb', 'pOther', 'pc', 'pc2', 'missing'])).toEqual(['pa', 'pb', 'pc'])
    // The page's own placement is not under it.
    expect(placementsUnder(ctx, 'page', ['pPage'])).toEqual([])
    expect(placementsUnder(ctx, 'page', [])).toEqual([])
  })

  it('follows a row shown in two places: its children count under both pages', () => {
    for (const id of ['p1', 'p2', 'shared', 'child']) insertBlock(id, id)
    insertPlacement('pp1', 'p1', null, 'a0', 0)
    insertPlacement('pp2', 'p2', null, 'a1', 0)
    insertPlacement('ps1', 'shared', 'p1', 'a0', 0)
    insertPlacement('ps2', 'shared', 'p2', 'a0', 1)
    insertPlacement('pch', 'child', 'shared', 'a0', 0)
    expect(placementsUnder(ctx, 'p1', ['pch'])).toEqual(['pch'])
    expect(placementsUnder(ctx, 'p2', ['pch'])).toEqual(['pch'])
  })

  it("on the Calendar's page leaves the years, months and days out and takes the rows under a day", () => {
    for (const id of ['year', 'month', 'day', 'row', 'sub', 'stray']) insertBlock(id, id)
    insertPlacement('pYear', 'year', DAYS_BLOCK_ID, 'a0', 0)
    insertPlacement('pMonth', 'month', 'year', 'a0', 0)
    insertPlacement('pDay', 'day', 'month', 'a0', 0)
    insertPlacement('pRow', 'row', 'day', 'a0', 0)
    insertPlacement('pSub', 'sub', 'row', 'a0', 0)
    insertPlacement('pStray', 'stray', null, 'a0', 0)
    expect(placementsUnder(ctx, DAYS_BLOCK_ID, ['pYear', 'pMonth', 'pDay', 'pRow', 'pSub', 'pStray'])).toEqual(['pRow', 'pSub'])
  })
})

describe('childPlaces', () => {
  it('lists every live row under a parent in its order, whatever its view leaves out', () => {
    for (const id of ['parent', 'x', 'y', 'z', 'gone']) insertBlock(id, id)
    insertPlacement('pp', 'parent', null, 'a0', 0)
    insertPlacement('py', 'y', 'parent', 'a1', 0)
    insertPlacement('px', 'x', 'parent', 'a0', 0)
    insertPlacement('pz', 'z', 'parent', 'a2', 0)
    insertPlacement('pg', 'gone', 'parent', 'a3', 0)
    db.prepare('UPDATE blocks SET task_state = ? WHERE id = ?').run('done', 'y')
    db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, 0)').run('gone')
    expect(childPlaces(ctx, 'parent')).toEqual([
      { placementId: 'px', blockId: 'x', position: 'a0' },
      { placementId: 'py', blockId: 'y', position: 'a1' },
      { placementId: 'pz', blockId: 'z', position: 'a2' },
    ])
    expect(childPlaces(ctx, 'x')).toEqual([])
  })
})
