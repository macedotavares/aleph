// A field's default and the system variables (FD4, docs/plans/fields.md;
// docs/plans/system-variables.md): a tag added to a block writes its fields'
// defaults where the block has no value, a Date's copying a variable;
// `:DEFAULT:` reads and writes back; a field set by a variable holds no
// value, and a file that typed it `created` loads as a Date set by it.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import type { Ctx } from './context.js'
import { addTag, getBlockProperties, getPropertyDefinition, updatePropertyDefinition } from './blocks.js'

const STAMP = '[2026-10-09 Fri 09:00]'
const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `df000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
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
  h(3, 'estado', STAGE, `:TYPE: text\n:MULTI: false\n:VALUES: fixed\n:DEFAULT: [[id:${TODO}][to do]]\n`) +
  h(4, 'Options', id(16), ':KIND: options\n') +
  h(5, 'to do', TODO) +
  h(5, 'doing', DOING) +
  h(3, 'quando', WHEN, ':TYPE: date\n:MULTI: false\n:DEFAULT: today\n') +
  h(3, 'nota', NOTE, ':TYPE: text\n:MULTI: false\n:DEFAULT: por ver\n') +
  h(3, 'criado', MADE, ':TYPE: created\n:MULTI: false\n') +
  h(3, 'idade', AGE, ':TYPE: number\n:MULTI: false\n:DEFAULT: 13\n') +
  h(3, 'hora', AT, ':TYPE: date\n:MULTI: false\n:DEFAULT: now\n') +
  h(3, 'nascido', BORN, ':TYPE: date\n:MULTI: false\n:DEFAULT: created\n')

function withWorkspace(fn: (ctx: Ctx) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-field-defaults-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, SOURCE)
    fn({ db, requestOrgSync: () => {} } as Ctx)
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

const valuesOf = (ctx: Ctx, blockId: string) =>
  Object.fromEntries(getBlockProperties(ctx, blockId).map((f) => [f.key, f.values.map((v) => v.value)]))

const pad = (n: number) => String(n).padStart(2, '0')
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

describe("a field's default", () => {
  it('is read from :DEFAULT: and written back', () =>
    withWorkspace((ctx) => {
      expect(getPropertyDefinition(ctx, WHEN).defaultValue).toBe('today')
      expect(getPropertyDefinition(ctx, STAGE).defaultValue).toBe(`[[id:${TODO}][to do]]`)
      const file = serializeWorkspace(ctx.db)
      expect(file).toContain(':DEFAULT: today\n')
      expect(file).toContain(`:DEFAULT: [[id:${TODO}][to do]]\n`)
      expect(file).toContain(':DEFAULT: por ver\n')
    }))

  it('fills the fields a tag brings, when the block has no value', () =>
    withWorkspace((ctx) => {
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
      const file = serializeWorkspace(ctx.db)
      expect(file).toMatch(/:quando: <\d{4}-\d{2}-\d{2} \w{3}>/)
      expect(file).not.toMatch(/:criado:/)
      expect(file).toMatch(/:idade: (13|\[\[id:[^\]]+\]\[13\]\])\n/)
    }))

  it("leaves a field the block already holds", () =>
    withWorkspace((ctx) => {
      addTag(ctx, OTHER, 'tarefa')
      expect(valuesOf(ctx, OTHER)['estado']).toEqual(['doing'])
    }))
})

describe('a field set by a system variable', () => {
  it('loads from :TYPE: created as a Date set by it, and saves as :SET_BY:', () =>
    withWorkspace((ctx) => {
      expect(getPropertyDefinition(ctx, MADE)).toMatchObject({ type: 'date', setBy: 'created' })
      const fields = getBlockProperties(ctx, ROW)
      expect(fields.find((f) => f.propertyId === MADE)).toBeUndefined()
      addTag(ctx, ROW, 'tarefa')
      expect(getBlockProperties(ctx, ROW).find((f) => f.propertyId === MADE)?.propertySetBy).toBe('created')
      const file = serializeWorkspace(ctx.db)
      expect(file).toContain(`:ID: ${MADE}\n`)
      expect(file).toMatch(/\* criado\n(?:.*\n)*?:TYPE: date\n:MULTI: false\n:SET_BY: created\n/)
      expect(file).not.toMatch(/:TYPE: created/)
    }))

  it('takes no default, and goes with a type it cannot fill', () =>
    withWorkspace((ctx) => {
      updatePropertyDefinition(ctx, WHEN, { setBy: 'edited' })
      addTag(ctx, ROW, 'tarefa')
      expect(valuesOf(ctx, ROW)['quando']).toEqual([])
      expect(updatePropertyDefinition(ctx, WHEN, { type: 'text' })).toMatchObject({ setBy: null })
      expect(updatePropertyDefinition(ctx, WHEN, { type: 'date' })).toMatchObject({ setBy: null })
    }))
})
