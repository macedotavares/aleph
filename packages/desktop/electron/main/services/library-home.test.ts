// The Library is a node's home (docs/plans/library-home-clones.md).
//
// D1: once a node is filed, its full heading is written in the Library and
// its other places are link lines, and a second save changes nothing. D2:
// a link line keeps its scheme, so the node's own row and an @-mention clone
// come back from a reload as what they were. D3: the Library entry stays out
// of reference counts, "Cloned in" and "Mentioned in".

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { getReferenceCount } from './blocks.js'
import type { Ctx } from './context.js'
import { getBlockReferences, getChildren } from './placements.js'

const STAMP = '[2026-09-27 Sun 09:00]'
const ROOT = '00000000-0000-0000-0000-000000000001'
const LIBRARY = '00000000-0000-0000-0000-000000000002'
const CALENDAR = '00000000-0000-0000-0000-000000000003'
const HOME = '00000000-0000-0000-0000-000000000008'
const ALICE = 'lh000000-0000-4000-a000-000000000001'
const CAROL = 'lh000000-0000-4000-a000-000000000002'
const BOB = 'lh000000-0000-4000-a000-000000000003'
const ERIKA = 'lh000000-0000-4000-a000-000000000004'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

// Written before the Library was a home: every tagged node in full where the
// user wrote it, none of them in the Library yet. Alice is in Home with a
// child of her own, and @-mentioned in a meeting; Bob, tagged too, mentions
// her; Carol is in Home only; Erika sits under a day, after the Library in
// the file (the `elsa marchesi` shape).
const SOURCE = `* Root
${drawer(ROOT)}** Home
${drawer(HOME)}*** Alice  :person:
${drawer(ALICE)}**** her own child
*** Meeting
**** [[ref:${ALICE}][Alice]]
*** Carol  :person:
${drawer(CAROL)}*** Bob knows [[id:${ALICE}][Alice]]  :person:
${drawer(BOB)}** Library
${drawer(LIBRARY)}** Calendar
${drawer(CALENDAR)}*** 2026
**** September
***** 27
****** Erika  :person:
${drawer(ERIKA)}******* what she said
`

function withCtx<T>(fn: (ctx: Ctx) => T, source = SOURCE): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-library-home-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, source)
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const idOf = (ctx: Ctx, content: string) =>
  ctx.db.prepare('SELECT id FROM blocks WHERE content = ?').pluck().get(content) as string

const isReferenceUnder = (ctx: Ctx, blockId: string, parentId: string) =>
  ctx.db
    .prepare('SELECT is_reference FROM placements WHERE block_id = ? AND parent_id = ?')
    .pluck()
    .get(blockId, parentId) as number

describe('the writer', () => {
  const first = withCtx(ctx => serializeWorkspace(ctx.db))

  it("writes a filed node's full heading in the Library, and link lines elsewhere", () => {
    const library = first.slice(first.indexOf('** Library'), first.indexOf('** Calendar'))
    expect(library).toContain(`*** Alice  :person:\n${drawer(ALICE)}**** her own child\n`)
    expect(library).toContain(`*** Erika  :person:\n${drawer(ERIKA)}**** what she said\n`)
    expect(first).toContain(`** Home\n${drawer(HOME)}*** [[id:${ALICE}][Alice]]\n*** Meeting\n`)
    expect(first).toContain(`***** 27\n****** [[id:${ERIKA}][Erika]]\n`)
  })

  it('writes the same file on the next save', () => {
    const second = withCtx(ctx => serializeWorkspace(ctx.db), first)
    expect(second).toBe(first)
  })

  it("keeps each link line's scheme, so a reload tells the node's own row from a clone", () => {
    withCtx(ctx => {
      expect(first).toContain(`**** [[ref:${ALICE}][Alice]]\n`)
      expect(isReferenceUnder(ctx, ALICE, HOME)).toBe(0)
      expect(isReferenceUnder(ctx, ALICE, idOf(ctx, 'Meeting'))).toBe(1)
      expect(getChildren(ctx, ALICE).map(c => c.block.content)).toEqual(['her own child'])
    }, first)
  })
})

describe('the Library entry in counts and lists', () => {
  it("leaves a node's reference count", () => {
    withCtx(ctx => {
      // Carol: Home, and her Library entry.
      expect(getReferenceCount(ctx, CAROL)).toBe(1)
      expect(getChildren(ctx, HOME).find(c => c.block.id === CAROL)?.referenceCount).toBe(1)
      expect(getChildren(ctx, LIBRARY).find(c => c.block.id === CAROL)?.referenceCount).toBe(1)
      // Alice: Home, the meeting, and Bob's mention.
      expect(getReferenceCount(ctx, ALICE)).toBe(3)
      expect(getChildren(ctx, HOME).find(c => c.block.id === ALICE)?.referenceCount).toBe(3)
    })
  })

  it('leaves "Cloned in"', () => {
    withCtx(ctx => {
      const refs = getBlockReferences(ctx, ALICE, 50, 0, 50, 0, 50, 0, null)
      const parents = refs.clonedIn.map(e => e.parentBlock.id)
      expect(parents).toContain(idOf(ctx, 'Meeting'))
      expect(parents).not.toContain(LIBRARY)
    })
  })

  it('leaves "Mentioned in": a filed block that mentions the node is listed once', () => {
    withCtx(ctx => {
      const refs = getBlockReferences(ctx, ALICE, 50, 0, 50, 0, 50, 0, null)
      expect(refs.mentionedIn.map(e => [e.block.id, e.placement.parentId])).toEqual([[BOB, HOME]])
    })
  })
})
