// A field's default and the system variables (FD4, docs/plans/fields.md;
// docs/plans/system-variables.md): a tag added to a block writes its fields'
// defaults where the block has no value, a Date's copying a variable;
// `:DEFAULT:` reads and writes back; a field set by a variable holds no
// value.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import type { Ctx } from './context.js'
import { getBlock } from './block-reads.js'
import { addTag } from './tag-edits.js'
import { setTaskState } from './block-edits.js'
import { getBlockProperties, removePropertyValue } from './block-properties.js'
import { getPropertyDefinition, updatePropertyDefinition } from './property-definitions.js'
import { getChildren } from './child-rows.js'
import { countFieldDefaultFill, fillFieldDefault } from './field-defaults.js'
import { trashBlock } from './trash.js'
import { writtenLabel } from './labels.js'
import { writtenValues } from '../../../test-support/org-text.js'

const STAMP = '[2026-10-09 Fri 09:00]'
const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `df000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const HOME = '00000000-0000-0000-0000-000000000008'
const ROW = id(1)
const OTHER = id(2)
const STAGE = id(10)
const TODO = id(11)
const DOING = id(12)
const WHEN = id(13)
const NOTE = id(14)
const MADE = id(15)
const AGE = id(17)
const AT = id(18)
const BORN = id(19)

const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  h(3, 'Write the report', ROW) +
  h(3, 'Already doing', OTHER, `:estado: [[id:${DOING}][doing]]\n`) +
  h(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  h(3, 'tarefa', id(20)) +
  h(4, 'Fields', id(21), ':KIND: fields\n') +
  `***** [[ref:${STAGE}][estado]]\n` +
  `***** [[ref:${WHEN}][quando]]\n` +
  `***** [[ref:${NOTE}][nota]]\n` +
  `***** [[ref:${MADE}][criado]]\n` +
  `***** [[ref:${AGE}][idade]]\n` +
  `***** [[ref:${AT}][hora]]\n` +
  `***** [[ref:${BORN}][nascido]]\n` +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'estado', STAGE, `:TYPE: free\n:MULTI: false\n:VALUES: fixed\n:DEFAULT: [[id:${TODO}][to do]]\n`) +
  h(4, 'Options', id(16), ':KIND: options\n') +
  h(5, 'to do', TODO) +
  h(5, 'doing', DOING) +
  h(3, 'quando', WHEN, ':TYPE: date\n:MULTI: false\n:DEFAULT: today\n') +
  h(3, 'nota', NOTE, ':TYPE: free\n:MULTI: false\n:DEFAULT: por ver\n') +
  h(3, 'criado', MADE, ':TYPE: date\n:MULTI: false\n:SET_BY: created\n') +
  h(3, 'idade', AGE, ':TYPE: number\n:MULTI: false\n:DEFAULT: 13\n') +
  h(3, 'hora', AT, ':TYPE: date\n:MULTI: false\n:DEFAULT: now\n') +
  h(3, 'nascido', BORN, ':TYPE: date\n:MULTI: false\n:DEFAULT: created\n')

function withWorkspace(fn: (ctx: Ctx) => void, source = SOURCE): void {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-field-defaults-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, source)
    fn({ db, requestOrgSync: () => {} } as Ctx)
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

/** A block's fields, each label as shown: one that follows its node is stored empty (EA15b part 2). */
const valuesOf = (ctx: Ctx, blockId: string) =>
  Object.fromEntries(getBlockProperties(ctx, blockId).map((f) => [f.key, f.values.map((v) => writtenLabel(ctx.db, v.id) ?? v.value)]))

const pad = (n: number) => String(n).padStart(2, '0')
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

describe("a field's default", () => {
  it('is read from :DEFAULT: and written back', () =>
    { withWorkspace((ctx) => {
      expect(getPropertyDefinition(ctx, WHEN).defaultValue).toBe('today')
      expect(getPropertyDefinition(ctx, STAGE).defaultValue).toBe(`[[id:${TODO}][to do]]`)
      const file = serializeWorkspace(ctx.db)
      expect(file).toContain(':DEFAULT: today\n')
      expect(file).toContain(`:DEFAULT: [[id:${TODO}][to do]]\n`)
      expect(file).toContain(':DEFAULT: por ver\n')
    }) })

  it('fills the fields a tag brings, when the block has no value', () =>
    { withWorkspace((ctx) => {
      const added = addTag(ctx, ROW, 'tarefa')
      expect(added.defaulted).toHaveLength(6)
      const values = valuesOf(ctx, ROW)
      expect(values['estado']).toEqual(['to do'])
      expect(values['quando']).toEqual([today()])
      expect(values['nota']).toEqual(['por ver'])
      expect(values['idade']).toEqual(['13'])
      // Now copies the moment, Block created the block's own.
      expect(values['hora']).toEqual([expect.stringMatching(new RegExp(`^${today()}T\\d{2}:\\d{2}$`))])
      expect(values['nascido']).toEqual(['2026-10-09T09:00'])
      // A field set by a variable holds no value: the block's time is read.
      expect(values['criado']).toEqual([])
      // Each a heading in the row's Properties outline (docs/plans/fields-as-rows.md).
      const written = writtenValues(serializeWorkspace(ctx.db), ROW)
      expect(written.find(v => v.property === 'quando')?.title).toMatch(/^<\d{4}-\d{2}-\d{2} \w{3}>$/)
      expect(written.some(v => v.property === 'criado')).toBe(false)
      expect(written.find(v => v.property === 'idade')?.title).toMatch(/^(13|\[\[id:[^\]]+\]\[13\]\])$/)
    }) })

  // docs/plans/one-field-type-for-writing.md, step 12: a typed default
  // would write text into a field that takes only nodes.
  it('is left unapplied while Values is Nodes, and applies again once it is Freeform', () =>
    { withWorkspace((ctx) => {
      updatePropertyDefinition(ctx, NOTE, { valuesMode: 'nodes' })
      addTag(ctx, ROW, 'tarefa')
      expect(valuesOf(ctx, ROW)['nota'] ?? []).toEqual([])
      updatePropertyDefinition(ctx, NOTE, { valuesMode: 'freeform' })
      addTag(ctx, OTHER, 'tarefa')
      expect(valuesOf(ctx, OTHER)['nota']).toEqual(['por ver'])
    }) })

  it("leaves a field the block already holds", () =>
    { withWorkspace((ctx) => {
      addTag(ctx, OTHER, 'tarefa')
      expect(valuesOf(ctx, OTHER)['estado']).toEqual(['doing'])
    }) })
})

describe('a field set by a system variable', () => {
  it('reads and writes :SET_BY:', () =>
    { withWorkspace((ctx) => {
      expect(getPropertyDefinition(ctx, MADE)).toMatchObject({ type: 'date', setBy: 'created' })
      const fields = getBlockProperties(ctx, ROW)
      expect(fields.find((f) => f.propertyId === MADE)).toBeUndefined()
      addTag(ctx, ROW, 'tarefa')
      expect(getBlockProperties(ctx, ROW).find((f) => f.propertyId === MADE)?.propertySetBy).toBe('created')
      const file = serializeWorkspace(ctx.db)
      expect(file).toContain(`:ID: ${MADE}\n`)
      expect(file).toMatch(/\* criado\n(?:.*\n)*?:TYPE: date\n:MULTI: false\n:SET_BY: created\n/)
    }) })

  it('reads :SET_BY: done, and the block carries when its task was ticked', () =>
    { withWorkspace((ctx) => {
      updatePropertyDefinition(ctx, WHEN, { setBy: 'done' })
      expect(serializeWorkspace(ctx.db)).toMatch(/\* quando\n(?:.*\n)*?:TYPE: date\n:MULTI: false\n:SET_BY: done\n/)
      withWorkspace((again) => {
        expect(getPropertyDefinition(again, WHEN)).toMatchObject({ setBy: 'done' })
      }, serializeWorkspace(ctx.db))
      expect(getBlock(ctx, ROW).closedAt).toBeUndefined()
      setTaskState(ctx, ROW, 'done')
      const closed = ctx.db.prepare('SELECT closed_at FROM blocks WHERE id = ?').pluck().get(ROW) as number
      expect(getBlock(ctx, ROW).closedAt).toBe(closed)
      expect(getChildren(ctx, HOME).find((c) => c.block.id === ROW)?.block.closedAt).toBe(closed)
      setTaskState(ctx, ROW, 'todo')
      expect(getBlock(ctx, ROW).closedAt).toBeUndefined()
    }) })

  // Filed 2026-10-19: #tarefa's criada and concluída wrote :MULTI: true and
  // showed one value, Set by hiding the Multi they had before.
  it('turns Multi off, so the file says the field holds one value', () =>
    { withWorkspace((ctx) => {
      updatePropertyDefinition(ctx, WHEN, { multi: true })
      expect(updatePropertyDefinition(ctx, WHEN, { setBy: 'created' })).toMatchObject({ setBy: 'created', multi: false })
      expect(serializeWorkspace(ctx.db)).toMatch(/\* quando\n(?:.*\n)*?:TYPE: date\n:MULTI: false\n:SET_BY: created\n/)
      // Multi is hidden while a variable sets the field: a patch can't turn it on.
      expect(updatePropertyDefinition(ctx, WHEN, { multi: true })).toMatchObject({ multi: false })
      // Back to You, it starts single.
      expect(updatePropertyDefinition(ctx, WHEN, { setBy: null })).toMatchObject({ setBy: null, multi: false })
    }) })

  it('takes no default, and goes with a type it cannot fill', () =>
    { withWorkspace((ctx) => {
      updatePropertyDefinition(ctx, WHEN, { setBy: 'edited' })
      addTag(ctx, ROW, 'tarefa')
      expect(valuesOf(ctx, ROW)['quando']).toEqual([])
      expect(updatePropertyDefinition(ctx, WHEN, { type: 'free' })).toMatchObject({ setBy: null })
      expect(updatePropertyDefinition(ctx, WHEN, { type: 'date' })).toMatchObject({ setBy: null })
    }) })
})

// Your answer, 2026-10-13: setting a default offers to fill the empty fields
// of the blocks already tagged, one undo step; Today and Now offer none, and
// Block created fills each block's own date.
describe('a default filled into the blocks already tagged', () => {
  const SUB = id(30)
  const LATER = id(31)
  const GONE = id(32)
  // Both rows tagged at load, which writes no default; a #subtarefa, which
  // extends #tarefa, and a tagged row in the trash.
  const TAGGED = SOURCE
    .replace('*** Write the report\n', '*** Write the report  :tarefa:\n')
    .replace('*** Already doing\n', '*** Already doing  :tarefa:\n')
    .replace('** Tags\n', `*** Later  :subtarefa:\n:PROPERTIES:\n:ID: ${LATER}\n:CREATED: ${STAMP}\n:END:\n*** Gone  :tarefa:\n:PROPERTIES:\n:ID: ${GONE}\n:CREATED: ${STAMP}\n:END:\n** Tags\n`)
    .replace('** Properties\n', `*** subtarefa\n:PROPERTIES:\n:ID: ${SUB}\n:CREATED: ${STAMP}\n:EXTENDS: tarefa\n:END:\n** Properties\n`)

  it('counts the empty fields, a tag extending the field\'s tag included, and none in the trash', () =>
    { withWorkspace((ctx) => {
      trashBlock(ctx, GONE)
      expect(countFieldDefaultFill(ctx, AGE)).toBe(3)
      // "Already doing" holds a stage.
      expect(countFieldDefaultFill(ctx, STAGE)).toBe(2)
      expect(countFieldDefaultFill(ctx, BORN)).toBe(3)
    }, TAGGED) })

  it('offers nothing for Today, Now, a field set by a variable, or no default', () =>
    { withWorkspace((ctx) => {
      expect(countFieldDefaultFill(ctx, WHEN)).toBe(0)
      expect(countFieldDefaultFill(ctx, AT)).toBe(0)
      expect(countFieldDefaultFill(ctx, MADE)).toBe(0)
      updatePropertyDefinition(ctx, AGE, { defaultValue: null })
      expect(countFieldDefaultFill(ctx, AGE)).toBe(0)
    }, TAGGED) })

  it('fills them, which the file keeps, and the values written are what an undo takes', () =>
    { withWorkspace((ctx) => {
      trashBlock(ctx, GONE)
      const written = fillFieldDefault(ctx, AGE)
      expect(written).toHaveLength(3)
      for (const row of [ROW, OTHER, LATER]) expect(valuesOf(ctx, row)['idade']).toEqual(['13'])
      expect(countFieldDefaultFill(ctx, AGE)).toBe(0)
      const file = serializeWorkspace(ctx.db)
      for (const row of [ROW, OTHER, LATER]) expect(writtenValues(file, row).filter(v => v.property === 'idade').map(v => v.title)).toEqual(['13'])
      for (const v of written) removePropertyValue(ctx, v)
      expect(countFieldDefaultFill(ctx, AGE)).toBe(3)
      // An option by its link; each block's own date for Block created.
      fillFieldDefault(ctx, STAGE)
      expect(valuesOf(ctx, ROW)['estado']).toEqual(['to do'])
      expect(valuesOf(ctx, OTHER)['estado']).toEqual(['doing'])
      fillFieldDefault(ctx, BORN)
      expect(valuesOf(ctx, ROW)['nascido']).toEqual(['2026-10-09T09:00'])
    }, TAGGED) })
})
