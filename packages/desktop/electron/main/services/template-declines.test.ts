// A Template row you take out of a node stays out of it
// (docs/plans/template-rows-you-delete.md): a delete or a move out records
// it in the node's drawer, `:TEMPLATE_DELETED:`, and the copying of the
// tag's Template, at every full load, leaves it out. Undo, Restore and a
// move back take the record away; a tag put on afresh gives the rows back,
// and its undo keeps them out again.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { loadBroadcast } from '../org-sync/load-files.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { addTag, removeTag } from './tag-edits.js'
import { updateBlock } from './block-edits.js'
import type { Ctx } from './context.js'
import { deleteRendering } from './delete-rendering.js'
import { movePlacement } from './placement-edits.js'
import { positionAfterLast } from './positions.js'
import { restoreTemplateDeclines } from './template-declines.js'
import { takeAwayMade } from './take-away.js'
import { restoreBlock, trashBlock } from './trash.js'
import { present } from '@aleph/shared'

const WEBSITE = 'dd000000-0000-4000-a000-000000000001'
const PLAIN = 'dd000000-0000-4000-a000-000000000002'
const TAREFAS = 'dd000000-0000-4000-a000-000000000012'
const NOTES = 'dd000000-0000-4000-a000-000000000013'
const FIRST = 'dd000000-0000-4000-a000-000000000014'

const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-11-18 Wed 23:00]\n${extra}:END:\n`
const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Home\n${drawer('00000000-0000-0000-0000-000000000008')}` +
  `*** Website  :proj:\n${drawer(WEBSITE)}` +
  `*** Plain\n${drawer(PLAIN)}` +
  `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}` +
  `*** proj\n${drawer('dd000000-0000-4000-a000-000000000010')}` +
  `**** Template\n${drawer('dd000000-0000-4000-a000-000000000011', ':KIND: template\n')}` +
  `***** Tarefas\n${drawer(TAREFAS)}` +
  `****** First task\n${drawer(FIRST)}` +
  `***** Notes\n${drawer(NOTES)}`

let dir: string
let db: Database

/** A full load of `text`, as an open or File › Rebuild Index makes one: the Templates broadcast. */
function load(text: string): void {
  db?.close()
  if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  dir = mkdtempSync(join(tmpdir(), 'aleph-declines-'))
  db = openDatabase(dir)
  loadWorkspace(db, text, { syncTagTemplate: loadBroadcast })
}

beforeEach(() => { load(SOURCE) })

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const ctx = (): Ctx => ({ db, requestOrgSync: () => {} })

/** The copies under `parent`, by the Template row each copies, live ones. */
function copiesUnder(parent: string): Map<string, { id: string; placement: string }> {
  const rows = db
    .prepare(
      'SELECT b.id, b.template_source_id AS source, p.id AS placement FROM placements p JOIN blocks b ON b.id = p.block_id ' +
        'WHERE p.parent_id = ? AND b.template_source_id IS NOT NULL AND b.id NOT IN (SELECT block_id FROM trash)',
    )
    .all(parent) as Array<{ id: string; source: string; placement: string }>
  return new Map(rows.map(r => [r.source, { id: r.id, placement: r.placement }]))
}

const declines = (block: string) =>
  db.prepare('SELECT source_id FROM block_template_declines WHERE block_id = ? ORDER BY created_at, rowid').pluck().all(block) as string[]

function drawerOf(id: string): string {
  const text = serializeWorkspace(db)
  const at = text.indexOf(`:ID: ${id}`)
  return text.slice(at, text.indexOf(':END:', at))
}

/** What a full load of the saved file gives: the rows the node holds after it. */
function afterReload(): void {
  load(serializeWorkspace(db))
}

describe('a Template row taken out of a node', () => {
  it('stays out after a full load once you delete it, the other rows staying', () => {
    const tarefas = present(copiesUnder(WEBSITE).get(TAREFAS))
    expect(copiesUnder(WEBSITE).has(NOTES)).toBe(true)
    deleteRendering(ctx(), tarefas.placement)
    expect(declines(WEBSITE)).toEqual([TAREFAS])
    expect(drawerOf(WEBSITE)).toContain(`:TEMPLATE_DELETED: [[id:${TAREFAS}][Tarefas]]`)

    afterReload()
    expect([...copiesUnder(WEBSITE).keys()]).toEqual([NOTES])
    expect(declines(WEBSITE)).toEqual([TAREFAS])
  })

  it('comes back with the restore, and the record goes', () => {
    const tarefas = present(copiesUnder(WEBSITE).get(TAREFAS))
    deleteRendering(ctx(), tarefas.placement)
    restoreBlock(ctx(), tarefas.id)
    expect(declines(WEBSITE)).toEqual([])
    expect(drawerOf(WEBSITE)).not.toContain(':TEMPLATE_DELETED:')
    afterReload()
    expect(copiesUnder(WEBSITE).has(TAREFAS)).toBe(true)
  })

  it('stays out at any depth: a row under a copy, taken out alone', () => {
    const tarefas = present(copiesUnder(WEBSITE).get(TAREFAS))
    const first = present(copiesUnder(tarefas.id).get(FIRST))
    deleteRendering(ctx(), first.placement)
    expect(declines(WEBSITE)).toEqual([FIRST])
    afterReload()
    const again = present(copiesUnder(WEBSITE).get(TAREFAS))
    expect(copiesUnder(again.id).size).toBe(0)
  })

  it('stays out once moved out of the node, and comes back with the move back', () => {
    const tarefas = present(copiesUnder(WEBSITE).get(TAREFAS))
    movePlacement(ctx(), tarefas.placement, PLAIN, positionAfterLast(db, PLAIN))
    expect(declines(WEBSITE)).toEqual([TAREFAS])
    afterReload()
    expect(copiesUnder(WEBSITE).has(TAREFAS)).toBe(false)
    expect(copiesUnder(PLAIN).has(TAREFAS)).toBe(true)

    const moved = present(copiesUnder(PLAIN).get(TAREFAS))
    movePlacement(ctx(), moved.placement, WEBSITE, positionAfterLast(db, WEBSITE))
    expect(declines(WEBSITE)).toEqual([])
  })

  it('is named by the row’s text as it is now', () => {
    deleteRendering(ctx(), present(copiesUnder(WEBSITE).get(TAREFAS)).placement)
    updateBlock(ctx(), TAREFAS, 'Tasks', null)
    expect(drawerOf(WEBSITE)).toContain(`:TEMPLATE_DELETED: [[id:${TAREFAS}][Tasks]]`)
  })

  it('comes back with the tag taken off and put on again, and the undo of that keeps it out', () => {
    deleteRendering(ctx(), present(copiesUnder(WEBSITE).get(TAREFAS)).placement)
    removeTag(ctx(), WEBSITE, 'proj')
    expect(declines(WEBSITE)).toEqual([TAREFAS])

    const added = addTag(ctx(), WEBSITE, 'proj')
    expect(added.undeclined).toEqual([TAREFAS])
    expect(declines(WEBSITE)).toEqual([])
    const back = present(copiesUnder(WEBSITE).get(TAREFAS))
    expect(added.seeded).toContain(back.id)

    // Undone as the history undoes it (`history-store.ts`, removeTag's undo):
    // what the tag seeded taken away, and the record back. The row stays out.
    for (const id of added.seeded) takeAwayMade(ctx(), id)
    restoreTemplateDeclines(ctx(), WEBSITE, present(added.undeclined))
    expect(declines(WEBSITE)).toEqual([TAREFAS])
    expect([...copiesUnder(WEBSITE).keys()]).toEqual([NOTES])
    afterReload()
    expect([...copiesUnder(WEBSITE).keys()]).toEqual([NOTES])
  })

  it('records nothing when the row goes from the Template itself', () => {
    trashBlock(ctx(), TAREFAS)
    expect(declines(WEBSITE)).toEqual([])
    expect(copiesUnder(WEBSITE).has(TAREFAS)).toBe(false)
  })

  it('records nothing for a row that is no copy', () => {
    const own = db.prepare("INSERT INTO blocks (id, content, created_at, updated_at) VALUES ('dd000000-0000-4000-a000-000000000099', 'Mine', 0, 0)").run()
    expect(own.changes).toBe(1)
    db.prepare("INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES ('dd000000-0000-4000-a000-0000000000a9', 'dd000000-0000-4000-a000-000000000099', ?, 'z', 0)").run(WEBSITE)
    deleteRendering(ctx(), 'dd000000-0000-4000-a000-0000000000a9')
    expect(declines(WEBSITE)).toEqual([])
  })
})
