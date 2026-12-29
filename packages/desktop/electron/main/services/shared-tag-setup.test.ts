// A tag's setup leaves a shared node's rows alone (docs/plans/network.md,
// rule 35; backlog #2202): the node's rows are the same for everyone in it,
// so a change to one person's tag reaches that person's own rows and no row
// of a node they share. Each case changes the setup of a tag that a shared
// node and a node of the person's own both carry.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { joinFolder, splitText } from '@aleph/org'
import { CODE_KIND, HOME_BLOCK_ID, ROOT_BLOCK_ID, TEMPLATE_KIND, generateKeyBetween, hostTimeZone, present } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadFiles } from '../org-sync/load-files.js'
import { renderFolder } from '../org-sync/sync.js'
import { createBlock, updateBlock } from './block-edits.js'
import { setCodeHeader } from './code-blocks.js'
import type { Ctx } from './context.js'
import { countFieldDefaultFill, fillFieldDefault } from './field-defaults.js'
import { createPropertyDefinition, updatePropertyDefinition } from './property-definitions.js'
import { setBlockKind } from './search.js'
import { moveHomeToShared } from './shared-home.js'
import { sharedNodeOf } from './shared-guard.js'
import { ensureTagContainer, findOrCreateTagBlock } from './tag-blocks.js'
import { addTag, deleteTag, putTagBackOnBlocks } from './tag-edits.js'
import { setTagExtends } from './tag-extends.js'
import { addTagProperty } from './tag-schema.js'
import { setTagTask } from './tag-tasks.js'
import { trashBlock } from './trash.js'

const ZONE = hostTimeZone()
const STAMP = '[2026-09-30 Wed 12:00]'
const TRIP = '019b5a10-0000-7000-8000-00000000a001'
const FERRY = '019b5a10-0000-7000-8000-00000000a002'
const HILLS = '019b5a10-0000-7000-8000-00000000a005'

const h = (lvl: number, title: string, id: string) => `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`
const SOURCE = h(1, 'Root', ROOT_BLOCK_ID) + h(2, 'Home', HOME_BLOCK_ID) + h(3, 'Trip plan', TRIP) + h(4, 'Book the ferry', FERRY) + h(3, 'Hills', HILLS)

let dir: string
let db: Database
let ctx: Ctx
let tagId: string
let template: string

/** The rows under a node, in order. */
const rows = (id: string): string[] =>
  db
    .prepare(
      'SELECT b.content FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position',
    )
    .pluck()
    .all(id) as string[]
const addRow = (content: string, parent: string): string => createBlock(ctx, content, null, parent, generateKeyBetween(null, null)).block.id
const copyOf = (source: string, parent: string): { content: string; kind: string | null; header: string | null } =>
  present(
    db
      .prepare(
        'SELECT b.content, b.kind, b.code_header AS header FROM blocks b JOIN placements p ON p.block_id = b.id WHERE b.template_source_id = ? AND p.parent_id = ?',
      )
      .get(source, parent) as { content: string; kind: string | null; header: string | null } | undefined,
  )
const taskOf = (id: string): unknown => db.prepare('SELECT task_state FROM blocks WHERE id = ?').pluck().get(id)
const tagsOf = (id: string): unknown[] => db.prepare('SELECT tag FROM block_tags WHERE block_id = ?').pluck().all(id)

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-shared-tag-'))
  db = openDatabase(dir)
  ctx = { db, requestOrgSync: () => {} }
  loadFiles(db, joinFolder(splitText(SOURCE, ZONE)).text, { zone: ZONE })
  tagId = findOrCreateTagBlock(ctx, 'trip', 1)
  template = ensureTagContainer(ctx, tagId, TEMPLATE_KIND, 1)
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** Both nodes tagged, and the first then shared: with what the Template held copied into it already. */
const tagBothAndShare = (): void => {
  for (const id of [TRIP, HILLS]) addTag(ctx, id, 'trip')
  moveHomeToShared(ctx, TRIP)
  expect(sharedNodeOf(db, TRIP)).toBe(TRIP)
}

describe('a tag that a shared node and a node of your own both carry', () => {
  it('gives a new Template row to your own node alone, now and after a load of the files', () => {
    tagBothAndShare()
    addRow('Pack the stove', template)
    expect(rows(HILLS)).toEqual(['Pack the stove'])
    expect(rows(TRIP)).toEqual(['Book the ferry'])

    const again = openDatabase(join(dir, 'again'))
    loadFiles(again, joinFolder(renderFolder(db).files).text, { zone: ZONE })
    db.close()
    db = again
    expect(sharedNodeOf(db, TRIP)).toBe(TRIP)
    expect(rows(HILLS)).toEqual(['Pack the stove'])
    expect(rows(TRIP)).toEqual(['Book the ferry'])
  })

  it('leaves the rows its Template gave the node before it was shared, when they change or go', () => {
    const stove = addRow('Pack the stove', template)
    const tents = addRow('Air the tents', template)
    tagBothAndShare()
    updateBlock(ctx, stove, 'Pack the small stove', null)
    trashBlock(ctx, tents)
    expect(rows(HILLS)).toEqual(['Pack the small stove'])
    expect([...rows(TRIP)].sort()).toEqual(['Air the tents', 'Book the ferry', 'Pack the stove'])
  })

  it('leaves the kind of such a row, and a code block’s language', () => {
    const list = addRow('ls -a', template)
    tagBothAndShare()
    setBlockKind(ctx, list, CODE_KIND)
    setCodeHeader(ctx, list, 'sh')
    expect(copyOf(list, HILLS)).toEqual({ content: 'ls -a', kind: CODE_KIND, header: 'sh' })
    expect(copyOf(list, TRIP)).toEqual({ content: 'ls -a', kind: null, header: null })
  })

  it('fills a new default into your own node, and counts that one alone', () => {
    const cost = createPropertyDefinition(ctx, 'Cost', 'number', false)
    addTagProperty(ctx, 'trip', cost.id)
    tagBothAndShare()
    updatePropertyDefinition(ctx, cost.id, { defaultValue: '100' })
    expect(countFieldDefaultFill(ctx, cost.id)).toBe(1)
    expect(fillFieldDefault(ctx, cost.id)).toHaveLength(1)
    expect(db.prepare('SELECT block_id FROM block_properties WHERE id IN (SELECT property_id FROM block_property_values)').pluck().all()).toEqual([HILLS])
  })

  it('gives your own node its checkbox, and takes it, alone', () => {
    tagBothAndShare()
    setTagTask(ctx, tagId, { mode: 'on', fieldId: null, doneId: null, todoId: null })
    expect([taskOf(HILLS), taskOf(TRIP)]).toEqual(['todo', null])
    setTagTask(ctx, tagId, null)
    expect([taskOf(HILLS), taskOf(TRIP)]).toEqual([null, null])
  })

  it('gives your own node alone the Template of a tag it comes to extend', () => {
    tagBothAndShare()
    const outing = findOrCreateTagBlock(ctx, 'outing', 1)
    addRow('Check the weather', ensureTagContainer(ctx, outing, TEMPLATE_KIND, 1))
    setTagExtends(ctx, tagId, ['outing'])
    expect(rows(HILLS)).toEqual(['Check the weather'])
    expect(rows(TRIP)).toEqual(['Book the ferry'])
  })

  it('is back on both when its delete is undone, with no row or box more', () => {
    addRow('Pack the stove', template)
    tagBothAndShare()
    const before = [rows(TRIP), rows(HILLS)]
    const { carriers } = deleteTag(ctx, 'trip')
    expect([tagsOf(TRIP), tagsOf(HILLS)]).toEqual([[], []])
    db.prepare('DELETE FROM trash WHERE block_id = ?').run(tagId)
    putTagBackOnBlocks(
      ctx,
      'trip',
      carriers.map((blockId) => ({ blockId })),
    )
    expect([tagsOf(TRIP), tagsOf(HILLS)]).toEqual([['trip'], ['trip']])
    expect([rows(TRIP), rows(HILLS)]).toEqual(before)
  })
})
