// A field's default and the system fields (FD4, docs/plans/fields.md): a
// tag added to a block writes its fields' defaults where the block has no
// value; `:DEFAULT:` reads and writes back; a system field holds no value.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import type { Ctx } from './context.js'
import { addTag, getBlockProperties, getPropertyDefinition } from './blocks.js'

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
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'estado', STAGE, `:TYPE: text\n:MULTI: false\n:VALUES: fixed\n:DEFAULT: [[id:${TODO}][to do]]\n`) +
  h(4, 'Options', id(16), ':KIND: options\n') +
  h(5, 'to do', TODO) +
  h(5, 'doing', DOING) +
  h(3, 'quando', WHEN, ':TYPE: date\n:MULTI: false\n:DEFAULT: today\n') +
  h(3, 'nota', NOTE, ':TYPE: text\n:MULTI: false\n:DEFAULT: por ver\n') +
  h(3, 'criado', MADE, ':TYPE: created\n:MULTI: false\n') +
  h(3, 'idade', AGE, ':TYPE: number\n:MULTI: false\n:DEFAULT: 13\n')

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
      expect(added.defaulted).toHaveLength(4)
      const values = valuesOf(ctx, ROW)
      expect(values['estado']).toEqual(['to do'])
      expect(values['quando']).toEqual([today()])
      expect(values['nota']).toEqual(['por ver'])
      expect(values['idade']).toEqual(['13'])
      // A system field holds no value: the block's time is read.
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
