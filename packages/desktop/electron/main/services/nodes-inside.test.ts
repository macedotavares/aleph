// The nodes inside a shared one that don't go with it (`./nodes-inside.ts`, backlog #2410): the same answer before the
// node is shared, when the files say where each row lives, and after. Every node here is invented.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { joinFolder, splitText } from '@aleph/org'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID, TAGS_BLOCK_ID, hostTimeZone } from '@aleph/shared'
import { heading as h } from '../../../test-support/org-headings.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { getOrCreateDate } from './calendar-dates.js'
import type { Ctx } from './context.js'
import { nodesInside } from './nodes-inside.js'
import { createPlacement } from './placement-edits.js'
import { moveHomeToShared } from './shared-home.js'
import { trashBlock } from './trash.js'

const id = (n: number): string => `019b5a10-0000-7000-8000-00000000b00${String(n)}`
const [TRIP, FERRY, PACK, CAMPING, STOVE, TAGGED, IDEA] = [id(1), id(2), id(3), id(4), id(5), id(6), id(7)] as const

/** "Trip plan" holds two rows, a clone of "Camping list" from beside it and a row its tag files in the Library; "Pack" stands in it twice, which files it there too. */
const SOURCE =
  h(1, 'Root', ROOT_BLOCK_ID) +
  h(2, 'Home', HOME_BLOCK_ID) +
  h(3, 'Camping list', CAMPING) +
  h(4, 'The stove', STOVE) +
  h(3, 'Trip plan', TRIP) +
  h(4, 'Book the ferry', FERRY) +
  `***** [[id:${PACK}][Pack]]\n` +
  h(4, 'Pack', PACK) +
  `***** [[id:${CAMPING}][Camping list]]\n**** [[id:${CAMPING}][Camping list]]\n**** [[id:${TAGGED}][Ask about the cabin]]\n` +
  h(2, 'Library', LIBRARY_BLOCK_ID) +
  h(3, 'Ask about the cabin :idea:', TAGGED) +
  h(2, 'Tags', TAGS_BLOCK_ID) +
  h(3, 'idea', IDEA)

let dir: string
let db: Database
let ctx: Ctx

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-nodes-inside-'))
  db = openDatabase(dir)
  ctx = { db, requestOrgSync: () => {} }
  loadWorkspace(db, joinFolder(splitText(SOURCE, hostTimeZone())).text, { zone: hostTimeZone() })
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const inside = (node = TRIP): string[] => nodesInside(ctx, node).map((one) => one.content)

describe('the nodes inside a shared one that don’t go with it', () => {
  it('are a clone of a node from elsewhere and the rows the Library holds, each once, before the share and after', () => {
    expect(inside()).toEqual(['Pack', 'Camping list', 'Ask about the cabin'])
    moveHomeToShared(ctx, TRIP)
    expect(inside()).toEqual(['Pack', 'Camping list', 'Ask about the cabin'])
    expect(nodesInside(ctx, TRIP).map(({ sharedNode, shareable }) => ({ sharedNode, shareable }))).toEqual([
      { sharedNode: null, shareable: true },
      { sharedNode: null, shareable: true },
      { sharedNode: null, shareable: true },
    ])
  })

  it('say which shared node holds one, and a row of a shared node is asked nothing', () => {
    moveHomeToShared(ctx, TRIP)
    moveHomeToShared(ctx, CAMPING)
    expect(nodesInside(ctx, TRIP).map(({ id: node, sharedNode }) => [node, sharedNode])).toEqual([
      [PACK, null],
      [CAMPING, CAMPING],
      [TAGGED, null],
    ])
    expect(inside(FERRY)).toEqual([])
  })

  it('leave out a node in the Trash and a day, and say a tag can’t be shared on its own', () => {
    trashBlock(ctx, CAMPING)
    const day = getOrCreateDate(ctx, 2026, 10, 8).dayId
    createPlacement(ctx, day, TRIP, 'zy')
    createPlacement(ctx, IDEA, TRIP, 'zz')
    expect(nodesInside(ctx, TRIP).map(({ content, shareable }) => [content, shareable])).toEqual([
      ['Pack', true],
      ['Ask about the cabin', true],
      ['idea', false],
    ])
  })

  it('hold none for a node whose rows all live in it', () => {
    expect(inside(CAMPING)).toEqual([])
    moveHomeToShared(ctx, CAMPING)
    expect(inside(CAMPING)).toEqual([])
  })
})
