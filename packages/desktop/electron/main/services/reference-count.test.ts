// A reference count counts what References lists (TASKS.md, filed
// 2026-09-29): search nodes on Home read "1" each and opened onto an empty
// References panel, since all four were pinned and the count took a pin for
// a place. A pin, like a Library entry, is a placement the list never shows.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HOME_BLOCK_ID } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { getReferenceCount } from './blocks.js'
import type { Ctx } from './context.js'
import { getChildren } from './placements.js'
import { trashBlock } from './trash.js'

const STAMP = '[2026-09-29 Tue 10:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

const PINNED = 'aa000000-0000-4000-a000-000000000001'
const TWICE = 'aa000000-0000-4000-a000-000000000002'
const MEETING = 'aa000000-0000-4000-a000-000000000003'

const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Home\n${drawer(HOME_BLOCK_ID)}` +
  `*** Pessoas\n${drawer(PINNED, ':KIND: search\n')}` +
  `*** Leads\n${drawer(TWICE)}` +
  `*** Meeting\n${drawer(MEETING)}` +
  `**** [[ref:${TWICE}][Leads]]\n` +
  `** Favorites\n${drawer('00000000-0000-0000-0000-000000000006')}` +
  `*** [[id:${PINNED}][Pessoas]]\n` +
  `*** [[id:${TWICE}][Leads]]\n`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-refcount-'))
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

describe('a pin is no reference', () => {
  it('a pinned node in one place counts that place alone, live and in its row', () => {
    withCtx((ctx) => {
      expect(getReferenceCount(ctx, PINNED)).toBe(1)
      const row = getChildren(ctx, HOME_BLOCK_ID).find(r => r.block.id === PINNED)
      expect(row?.referenceCount).toBe(1)
    })
  })

  it('a pinned node in two places counts the two', () => {
    withCtx((ctx) => {
      expect(getReferenceCount(ctx, TWICE)).toBe(2)
      const row = getChildren(ctx, HOME_BLOCK_ID).find(r => r.block.id === TWICE)
      expect(row?.referenceCount).toBe(2)
    })
  })
})

// A tag's References lists the blocks that carry it ("Tagged with this"),
// so its count takes them in, and the tag's row in the Schema's Tags outline
// shows how many there are (TASKS.md, filed 2026-09-30).
describe('a tag counts the blocks that carry it', () => {
  const TAGS = '00000000-0000-0000-0000-000000000004'
  const PERSON = 'bb000000-0000-4000-a000-000000000001'
  const ANA = 'bb000000-0000-4000-a000-000000000002'
  const RUI = 'bb000000-0000-4000-a000-000000000003'
  const TAGGED =
    `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
    `** Home\n${drawer(HOME_BLOCK_ID)}` +
    `*** Ana  :person:\n${drawer(ANA)}` +
    `*** Rui  :person:\n${drawer(RUI)}` +
    `** Tags\n${drawer(TAGS)}` +
    `*** person\n${drawer(PERSON)}`

  function withTagged<T>(fn: (ctx: Ctx) => T): T {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-tagcount-'))
    try {
      const db = openDatabase(dir)
      try {
        loadWorkspace(db, TAGGED)
        return fn({ db, requestOrgSync: () => {} })
      } finally {
        db.close()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }

  it('its own place and each live carrier, live and in its row under Tags', () => {
    withTagged((ctx) => {
      expect(getReferenceCount(ctx, PERSON)).toBe(3)
      expect(getChildren(ctx, TAGS).find(r => r.block.id === PERSON)?.referenceCount).toBe(3)
      trashBlock(ctx, RUI)
      expect(getReferenceCount(ctx, PERSON)).toBe(2)
      expect(getChildren(ctx, TAGS).find(r => r.block.id === PERSON)?.referenceCount).toBe(2)
    })
  })
})
