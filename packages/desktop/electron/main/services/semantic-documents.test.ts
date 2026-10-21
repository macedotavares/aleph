// What semantic search indexes (docs/plans/s1-semantic-evaluation.md): one
// document per block written in full, its text under each variant, and the
// rules that would leave it out.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { documentText, listSemanticDocuments, type SemanticDocument } from './semantic-documents.js'
import { restoreBlock, trashBlock } from './trash.js'

const STAMP = '[2026-09-29 Tue 10:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `aa000000-0000-4000-a000-${String(n).padStart(12, '0')}`

const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Library\n${drawer('00000000-0000-0000-0000-000000000002')}` +
  `*** Risotto de cogumelos  :receita:\n${drawer(id(1), `:autor: [[id:${id(9)}][Mãe]]\n`)}Para os dias de chuva.\n` +
  `**** Ingredientes\n${drawer(id(2))}` +
  `***** 300 g de arroz carnaroli\n${drawer(id(3))}` +
  `*** Mãe\n${drawer(id(9))}` +
  `*** Tio Zé  :pessoa:\n${drawer(id(13))}` +
  `**** A quinta fica em Ferreira do Zêzere\n${drawer(id(14))}` +
  `*** ...\n${drawer(id(4))}` +
  `** Calendar\n${drawer('00000000-0000-0000-0000-000000000003')}` +
  `*** 2026\n${drawer(id(5))}` +
  `**** 2026-09 September\n${drawer(id(6))}` +
  `***** 2026-09-25 Friday\n${drawer(id(7))}` +
  `****** Levantar a encomenda nos CTT\n${drawer(id(8))}` +
  `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}` +
  `*** receita\n${drawer(id(10))}` +
  `**** Fields\n${drawer(id(11), ':KIND: fields\n')}` +
  `***** [[ref:${id(12)}][autor]]\n` +
  `** Properties\n${drawer('00000000-0000-0000-0000-000000000005')}` +
  `*** autor\n${drawer(id(12), ':TYPE: text\n')}`

function docs(change: (ctx: Ctx) => void = () => {}): Map<string, SemanticDocument> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-semantic-docs-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, SOURCE)
      const ctx: Ctx = { db, requestOrgSync: () => {} }
      change(ctx)
      return new Map(listSemanticDocuments(ctx, { rows: true }).map((d) => [d.blockId, d]))
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('semantic documents', () => {
  const all = docs()
  const doc = (n: number) => all.get(id(n))!

  it('read a block, its tags and field values', () => {
    const risotto = doc(1)
    expect(risotto.heading).toBe('Risotto de cogumelos')
    expect(risotto.note).toBe('Para os dias de chuva.')
    expect(risotto.tags).toEqual(['receita'])
    expect(risotto.fields).toEqual([{ key: 'autor', values: ['Mãe'] }])
    expect(risotto.excludedBy).toEqual([])
  })

  it('carry the parent and grandparent, without the anchors', () => {
    expect(doc(3).path).toEqual(['Ingredientes', 'Risotto de cogumelos'])
    expect(doc(1).path).toEqual([])
    expect(documentText(doc(3), 'path')).toBe('Risotto de cogumelos › Ingredientes\n300 g de arroz carnaroli')
  })

  it('name a day in the path, and keep what is filed under it', () => {
    expect(doc(8).path).toEqual(['Friday, 25 September'])
    expect(doc(8).excludedBy).toEqual([])
  })

  it('write each variant', () => {
    expect(documentText(doc(1), 'text')).toBe('Risotto de cogumelos\nPara os dias de chuva.')
    expect(documentText(doc(1), 'fields')).toBe('Risotto de cogumelos\nPara os dias de chuva.\n#receita\nautor: Mãe')
    expect(documentText(doc(3), 'full')).toBe(documentText(doc(3), 'path'))
  })

  it('leave out the rows of a block in the Trash, which go with it, until it is restored', () => {
    // The Trash names the trashed block alone (your Inbox, 2026-10-20).
    const trashed = docs((ctx) => trashBlock(ctx, id(1)))
    for (const n of [1, 2, 3]) expect(trashed.has(id(n))).toBe(false)
    expect(trashed.has(id(9))).toBe(true)
    const restored = docs((ctx) => {
      trashBlock(ctx, id(1))
      restoreBlock(ctx, id(1))
    })
    for (const n of [1, 2, 3]) expect(restored.has(id(n))).toBe(true)
  })

  it('hold the rows under a block, in outline order', () => {
    expect(doc(1).rows).toEqual(['Ingredientes', '300 g de arroz carnaroli'])
    expect(documentText(doc(1), 'subtree')).toBe(
      'Risotto de cogumelos\nPara os dias de chuva.\nIngredientes\n300 g de arroz carnaroli',
    )
    expect(doc(3).rows).toEqual([])
  })

  it('mark what each rule would leave out', () => {
    expect(all.get('00000000-0000-0000-0000-000000000002')!.excludedBy).toContain('anchor')
    expect(doc(5).excludedBy).toContain('calendar')
    expect(doc(7).excludedBy).toContain('calendar')
    expect(doc(11).excludedBy).toEqual(expect.arrayContaining(['container', 'schema']))
    expect(doc(10).excludedBy).toContain('schema')
    expect(doc(4).excludedBy).toContain('no-letters')
    expect(doc(2).excludedBy).toEqual(['bare-container'])
    // Two words with a row under it, but tagged: a node.
    expect(doc(13).excludedBy).toEqual([])
  })
})
