// A field filled from the row above (docs/plans/field-from-parent.md): a
// tag's field switched on takes, empty, the value of the row it stands
// under, or that row itself when it is a value the field takes; once,
// before the defaults, never over a value or into a field taken off.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import type { Ctx } from './context.js'
import { addTag, createBlock, getBlockProperties, getPropertyDefinition, hideBlockField, updatePropertyDefinition } from './blocks.js'

const STAMP = '[2026-11-14 Sat 09:00]'
const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `fp000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const MEETING = id(1)
const BRIEF = id(2)
const CARD = id(3)
const CC = id(4)
const OLD = id(5)
const UNDER_CC = id(6)
const PROJECTO = id(10)
const WHO = id(11)

// A meeting whose projecto is CardAvantaj, a row under it; Command Center,
// which an old task names as its projecto, a row under it; projecto filled
// from the row above, participantes not.
const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  h(3, 'Nexent weekly alignment  :reuniao:', MEETING, `:projecto: [[id:${CARD}][CardAvantaj]]\n:participantes: Ana\n`) +
  h(4, 'write the brief', BRIEF) +
  h(3, 'CardAvantaj', CARD) +
  h(3, 'Command Center', CC) +
  h(4, 'plan the launch', UNDER_CC) +
  h(3, 'An old task  :tarefa:', OLD, `:projecto: [[id:${CC}][Command Center]]\n`) +
  h(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  h(3, 'tarefa', id(20)) +
  h(4, 'Fields', id(21), ':KIND: fields\n') +
  `***** [[ref:${PROJECTO}][projecto]]\n` +
  `***** [[ref:${WHO}][participantes]]\n` +
  h(3, 'reuniao', id(22)) +
  h(4, 'Fields', id(23), ':KIND: fields\n') +
  `***** [[ref:${PROJECTO}][projecto]]\n` +
  `***** [[ref:${WHO}][participantes]]\n` +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'projecto', PROJECTO, ':TYPE: text\n:MULTI: false\n:FROM_PARENT: t\n') +
  h(3, 'participantes', WHO, ':TYPE: text\n')

let dir: string
let db: Database
const ctx = (): Ctx => ({ db, requestOrgSync: () => {} })

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-field-from-parent-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const valuesOf = (blockId: string, propertyId: string) =>
  (getBlockProperties(ctx(), blockId).find((p) => p.propertyId === propertyId)?.values ?? []).map((v) => [v.value, v.refBlockId])

describe('a field filled from the row above', () => {
  it('reads its switch from the definition’s drawer, and writes it back', () => {
    expect(getPropertyDefinition(ctx(), PROJECTO).fromParent).toBe(true)
    expect(getPropertyDefinition(ctx(), WHO).fromParent).toBe(false)
    const text = serializeWorkspace(db)
    expect(text).toContain(':MULTI: false\n:FROM_PARENT: t\n')
    expect(text.match(/:FROM_PARENT:/g)).toHaveLength(1)
  })

  it('takes the parent’s value when a tag brings the field, and the undo’s receipt names it', () => {
    const added = addTag(ctx(), BRIEF, 'tarefa')
    expect(valuesOf(BRIEF, PROJECTO)).toEqual([['CardAvantaj', CARD]])
    // participantes is off: nothing from the meeting.
    expect(valuesOf(BRIEF, WHO)).toEqual([])
    expect(added.defaulted).toHaveLength(1)
  })

  it('takes the parent itself when it is a value the field takes', () => {
    addTag(ctx(), UNDER_CC, 'tarefa')
    expect(valuesOf(UNDER_CC, PROJECTO)).toEqual([['Command Center', CC]])
  })

  it('takes nothing from a parent that neither holds the field nor is one of its values', () => {
    // The brief holds no projecto, and no projecto names it.
    const row = createBlock(ctx(), 'a loose task', null, BRIEF, 'a0')
    addTag(ctx(), row.block.id, 'tarefa')
    expect(valuesOf(row.block.id, PROJECTO)).toEqual([])
  })

  it('never writes over a value, nor into a field taken off', () => {
    addTag(ctx(), OLD, 'reuniao')
    expect(valuesOf(OLD, PROJECTO)).toEqual([['Command Center', CC]])
    // Filled by one tag, the field taken off; a second tag bringing it fills nothing.
    addTag(ctx(), BRIEF, 'tarefa')
    hideBlockField(ctx(), BRIEF, PROJECTO)
    expect(valuesOf(BRIEF, PROJECTO)).toEqual([])
    addTag(ctx(), BRIEF, 'reuniao')
    expect(valuesOf(BRIEF, PROJECTO)).toEqual([])
  })

  it('fills once: the parent’s later value stays the parent’s', () => {
    addTag(ctx(), BRIEF, 'tarefa')
    db.prepare(
      'UPDATE block_property_values SET ref_block_id = ?, value = ? WHERE property_id IN (SELECT id FROM block_properties WHERE block_id = ? AND property_id = ?)',
    ).run(CC, 'Command Center', MEETING, PROJECTO)
    expect(valuesOf(BRIEF, PROJECTO)).toEqual([['CardAvantaj', CARD]])
  })

  it('does nothing with the switch off', () => {
    updatePropertyDefinition(ctx(), PROJECTO, { fromParent: false })
    addTag(ctx(), BRIEF, 'tarefa')
    expect(valuesOf(BRIEF, PROJECTO)).toEqual([])
    expect(serializeWorkspace(db)).not.toContain(':FROM_PARENT:')
  })
})
