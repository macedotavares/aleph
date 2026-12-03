// A tag's default tag for children (TASKS.md, Properties & tags, 2026-10-18):
// a row made, pasted or captured under a block carrying the tag takes it;
// a row moved there doesn't, and the rows already there keep their tags.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generateKeyBetween } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { HANDLERS } from '../ipc/registry.js'
import type { Ctx } from './context.js'
import { getBlockTags, getOrCreateTagBlock } from './blocks.js'
import { pasteRows } from './paste-rows.js'
import { getChildren, movePlacement } from './placements.js'
import { getTagChildTag, setTagChildTag } from './tag-children.js'

const STAMP = '[2026-10-18 Sun 10:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const HOME = '00000000-0000-0000-0000-000000000008'
const TAGS = '00000000-0000-0000-0000-000000000004'
const PROJECT_TAG = 'tc000000-0000-4000-a000-0000000000t1'
const LAUNCH = 'tc000000-0000-4000-a000-000000000001'
const LOOSE = 'tc000000-0000-4000-a000-000000000002'
const OLD_ROW = 'tc000000-0000-4000-a000-000000000003'

const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Home\n${drawer(HOME)}` +
  `*** Launch :project:\n${drawer(LAUNCH)}**** already here\n${drawer(OLD_ROW)}` +
  `*** a loose row\n${drawer(LOOSE)}` +
  `** Tags\n${drawer(TAGS)}*** project\n${drawer(PROJECT_TAG, ':CHILDREN: task\n')}`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-tag-children-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, SOURCE)
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const tagsOf = (ctx: Ctx, id: string) => getBlockTags(ctx, id).map((t) => t.tag)
const lastUnder = (ctx: Ctx, id: string) => getChildren(ctx, id).at(-1)!

describe('a tag’s default tag for children', () => {
  it('loads from :CHILDREN:, its tag made when none has the name, and writes back after the extends', () => {
    withCtx((ctx) => {
      expect(getTagChildTag(ctx, PROJECT_TAG)?.name).toBe('task')
      expect(serializeWorkspace(ctx.db)).toMatch(/\*\*\* project\n:PROPERTIES:\n:ID: [^\n]+\n(?::[A-Z]+: [^\n]+\n)*:CHILDREN: task\n:END:\n/u)
      setTagChildTag(ctx, PROJECT_TAG, null)
      expect(serializeWorkspace(ctx.db)).not.toContain(':CHILDREN:')
    })
  })

  it('goes on a row made under a tagged block, not on the rows already there, nor on rows further down', () => {
    withCtx((ctx) => {
      const made = HANDLERS['create_block']!(ctx, { content: 'a step', blockType: null, parentId: LAUNCH, position: generateKeyBetween(lastUnder(ctx, LAUNCH).placement.position, null) }) as { block: { id: string }; tags?: string[] }
      expect(tagsOf(ctx, made.block.id)).toEqual(['task'])
      expect(made.tags).toEqual(['task'])
      expect(tagsOf(ctx, OLD_ROW)).toEqual([])
      const deeper = HANDLERS['create_block']!(ctx, { content: 'under the step', blockType: null, parentId: made.block.id, position: generateKeyBetween(null, null) }) as { block: { id: string } }
      expect(tagsOf(ctx, deeper.block.id)).toEqual([])
      // Elsewhere, nothing.
      const plain = HANDLERS['create_block']!(ctx, { content: 'elsewhere', blockType: null, parentId: HOME, position: generateKeyBetween(lastUnder(ctx, HOME).placement.position, null) }) as { block: { id: string } }
      expect(tagsOf(ctx, plain.block.id)).toEqual([])
    })
  })

  it('goes on rows pasted under it, and not on a row moved there', () => {
    withCtx((ctx) => {
      const last = lastUnder(ctx, LAUNCH)
      const pasted = pasteRows(ctx, { target: { kind: 'after', placementId: last.placement.id }, payload: null, text: 'first\nsecond' })
      for (const row of pasted.rows) expect(tagsOf(ctx, row.blockId)).toEqual(['task'])
      const loose = getChildren(ctx, HOME).find((c) => c.block.id === LOOSE)!
      movePlacement(ctx, loose.placement.id, LAUNCH, generateKeyBetween(lastUnder(ctx, LAUNCH).placement.position, null))
      expect(tagsOf(ctx, LOOSE)).toEqual([])
    })
  })

  it('is set and cleared by the tag’s own choice, a tag made for it on the way', () => {
    withCtx((ctx) => {
      const meeting = getOrCreateTagBlock(ctx, 'meeting')
      setTagChildTag(ctx, PROJECT_TAG, meeting)
      expect(getTagChildTag(ctx, PROJECT_TAG)?.name).toBe('meeting')
      expect(() => setTagChildTag(ctx, LOOSE, meeting)).toThrow(`NotFound: ${LOOSE}`)
    })
  })
})
