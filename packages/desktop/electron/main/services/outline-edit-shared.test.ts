// The row gestures at the key inside a node shared with people
// (docs/plans/shared-node.md, SN2 step 4): Enter, Tab, Shift+Tab, a drop and
// Backspace on an empty row land in the window as the main process then holds
// them, for someone who can edit the node, and the rows they make join it.
// Someone who can only view is refused each one whole. Examples are invented.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { joinFolder, splitText } from '@aleph/org'
import {
  applyOutlineOps,
  dropEdit,
  HOME_BLOCK_ID,
  hostTimeZone,
  indentEdit,
  listKey,
  outdentEdit,
  present,
  removeEdit,
  ROOT_BLOCK_ID,
  SHARED_VIEW_ONLY,
  splitEdit,
  type BlockWithPlacement,
  type KeyEdit,
} from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { getChildren } from './child-rows.js'
import type { Ctx } from './context.js'
import { applyOutlineEdit } from './outline-edit.js'
import { sharedNodeOf } from './shared-guard.js'
import { moveHomeToShared } from './shared-home.js'

const ZONE = hostTimeZone()
const STAMP = '[2026-12-30 Wed 10:00]'
const TRIP = '019b5a10-0000-7000-8000-00000000d001'
const FERRY = '019b5a10-0000-7000-8000-00000000d002'
const PACK = '019b5a10-0000-7000-8000-00000000d003'
const h = (lvl: number, title: string, id: string) => `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`
const SOURCE = h(1, 'Root', ROOT_BLOCK_ID) + h(2, 'Home', HOME_BLOCK_ID) + h(3, 'Trip plan', TRIP) + h(4, 'Book the ferry', FERRY) + h(4, 'Pack the maps', PACK)

let dir: string
let db: Database
let ctx: Ctx

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-outline-edit-shared-'))
  db = openDatabase(dir)
  ctx = { db, requestOrgSync: () => {} }
  loadWorkspace(db, joinFolder(splitText(SOURCE, ZONE)).text, { zone: ZONE })
  moveHomeToShared(ctx, TRIP)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** The lists under the node's rows, as the main process reads them. */
function lists(): Map<string, BlockWithPlacement[]> {
  const parents = db.prepare('SELECT DISTINCT parent_id FROM placements WHERE parent_id IS NOT NULL').pluck().all() as string[]
  return new Map(parents.filter((id) => id === TRIP || sharedNodeOf(db, id) === TRIP).map((id) => [listKey(id), getChildren(ctx, id)]))
}

/** What the window draws of a list, and what the read must agree with. */
const drawn = (rows: readonly BlockWithPlacement[] | undefined) =>
  (rows ?? []).map((r) => ({
    placement: r.placement.id,
    block: r.block.id,
    content: r.block.content,
    parent: r.placement.parentId,
    position: r.placement.position,
  }))

describe('a gesture at the key in a shared node', () => {
  it('lands for someone who can edit it as the main process holds it, and is refused whole to someone who can only view it', () => {
    let before = lists()
    let at = 1_800_000_000_000
    const row = (id: string, parent = TRIP) => present(present(before.get(listKey(parent))).find((r) => r.block.id === id))
    const list = (parent: string) => before.get(listKey(parent)) ?? []
    const made = () => ({ blockId: randomUUID(), placementId: randomUUID(), at: ++at })
    const edit = (key: KeyEdit | 'refused' | null): KeyEdit => {
      expect(key).not.toBeNull()
      expect(key).not.toBe('refused')
      return key as KeyEdit
    }
    /** The edit, landed as the window lands it and applied: every list it changed reads back as the window drew it. */
    const lands = (key: KeyEdit | 'refused' | null): string[] => {
      const { edit: sent, lists: read, rows } = edit(key)
      const held = new Map<string, readonly BlockWithPlacement[]>([...read, ...before])
      const window = applyOutlineOps(held, sent.ops, rows)
      applyOutlineEdit(ctx, sent)
      before = lists()
      for (const [k, rows_] of window) expect(drawn(before.get(k)), k).toEqual(drawn(rows_))
      return sent.ops.flatMap((op) => (op.kind === 'create' ? [op.blockId] : []))
    }

    // Enter in the middle of "Book the ferry": the tail is a new row of the node.
    const [tail] = lands(
      splitEdit({
        row: row(FERRY),
        list: list(TRIP),
        children: null,
        head: 'Book the',
        tail: 'ferry',
        before: 'Book the ferry',
        where: 'after',
        made: made(),
        task: null,
      }),
    )
    const TAIL = present(tail)
    expect(sharedNodeOf(db, TAIL)).toBe(TRIP)
    expect(getChildren(ctx, TRIP).map((r) => r.block.content)).toEqual(['Book the', 'ferry', 'Pack the maps'])

    // Tab puts it under "Book the"; Shift+Tab brings it back.
    lands(indentEdit(row(TAIL), row(FERRY), list(FERRY), undefined))
    expect(getChildren(ctx, FERRY).map((r) => r.block.id)).toEqual([TAIL])
    lands(outdentEdit(row(TAIL, FERRY), row(FERRY), list(TRIP), false, undefined))
    expect(getChildren(ctx, TRIP).map((r) => r.block.id)).toEqual([FERRY, TAIL, PACK])

    // A drop of "Pack the maps" under it.
    lands(dropEdit([row(PACK)], TAIL, row(TAIL), list(TAIL), null, undefined))
    expect(getChildren(ctx, TAIL).map((r) => r.block.id)).toEqual([PACK])

    // Enter at the end of "Book the" makes an empty row of the node, and Backspace on it takes it away.
    const [empty] = lands(
      splitEdit({
        row: row(FERRY),
        list: list(TRIP),
        children: null,
        head: 'Book the',
        tail: '',
        before: 'Book the',
        where: 'after',
        made: made(),
        task: null,
      }),
    )
    expect(sharedNodeOf(db, present(empty))).toBe(TRIP)
    lands(removeEdit(row(present(empty))))
    expect(getChildren(ctx, TRIP).map((r) => r.block.id)).toEqual([FERRY, TAIL])

    // Someone who can only view: each gesture is refused in their words, and nothing is written.
    db.prepare("UPDATE shared_nodes SET role = 'view' WHERE node_id = ?").run(TRIP)
    const refused = (key: KeyEdit | 'refused' | null) => {
      const shown = lists()
      expect(() => applyOutlineEdit(ctx, edit(key).edit)).toThrow(SHARED_VIEW_ONLY)
      expect(lists()).toEqual(shown)
    }
    refused(
      splitEdit({
        row: row(FERRY),
        list: list(TRIP),
        children: null,
        head: 'Book the',
        tail: '',
        before: 'Book the',
        where: 'after',
        made: made(),
        task: null,
      }),
    )
    refused(indentEdit(row(TAIL), row(FERRY), list(FERRY), undefined))
    refused(outdentEdit(row(PACK, TAIL), row(TAIL), list(TRIP), false, undefined))
    refused(dropEdit([row(PACK, TAIL)], FERRY, row(FERRY), list(FERRY), null, undefined))
    refused(removeEdit(row(PACK, TAIL)))
  })
})
