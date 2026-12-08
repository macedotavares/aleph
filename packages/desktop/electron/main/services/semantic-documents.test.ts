// What semantic search indexes (docs/plans/s1-semantic-evaluation.md): one
// document per block written in full, its text under each variant, and the
// rules that would leave it out. The documents by id, which the index reads
// (EA9, docs/plans/ea9-semantic-index-by-change.md), are held to the whole
// read through the writer's cases and its random walk.
//
// The documents by id (`semanticDocuments`) and the whole read
// (`listSemanticDocuments`) build each document with the same code
// (`documentOf`, `chainOf`, `pathLabel`, `tagsBy`, `fieldsBy`), and a
// document's text is `documentText` on both, so a change there, made alike
// on both sides, passes the walk by id (test audit MB6). Each reads the rows,
// their tags, fields and parents apart, with queries of its own, which the
// walk by id holds. The seven cases of "semantic documents" hold what a document
// gives with their answers written out (its heading, note, tags, fields,
// path, rows, variants and the rules that leave it out), and "is the version
// the store was made under" pins the digest of every document the indexer
// embeds. With `documentText`'s path separator changed (Table 2.1, row 26 of
// docs/test-audit.md), the writer's cases, the walk and the walk by id
// passed, and "carry the parent and grandparent", the pinned digest and
// three cases of indexer.test.ts failed (ME5). With the whole read's tags in
// another order (row 25), the walk by id failed: the tags are read apart.

import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { NOTE_TAG, SOURCE as WRITER_SOURCE, STATUS, seeded, walkOps } from '../../../test-support/writer-workspace.js'
import { SCENARIOS } from '../../../test-support/scenarios.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { OrgWriter } from '../org-sync/org-writer.js'
import { renameTag } from './tag-edits.js'
import { updatePropertyDefinition } from './property-definitions.js'
import type { Ctx } from './context.js'
import { DOCUMENTS_VERSION, documentText, listSemanticDocuments, semanticDocuments, type SemanticDocument } from './semantic-documents.js'
import { setTagExtends } from './tag-extends.js'
import { restoreBlock, trashBlock } from './trash.js'
import { TrashHeldWatch } from './trash-held.js'
import { present } from '@aleph/shared'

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
  `*** autor\n${drawer(id(12), ':TYPE: free\n')}`

/** A workspace loaded from `source` in a folder of its own, for `job`. */
function withWorkspace<T>(source: string, job: (db: Database) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-semantic-docs-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, source)
      return job(db)
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function docs(change: (ctx: Ctx) => void = () => {}): Map<string, SemanticDocument> {
  return withWorkspace(SOURCE, (db) => {
    const ctx: Ctx = { db, requestOrgSync: () => {} }
    change(ctx)
    return new Map(listSemanticDocuments(ctx, { rows: true }).map((d) => [d.blockId, d]))
  })
}

const byBlock = (list: SemanticDocument[]) => new Map(list.map((d) => [d.blockId, d]))

/**
 * What the documents by id say that the whole read doesn't, for every block
 * and for a few picked by `random`; empty when they agree.
 */
function differences(ctx: Ctx, label: string, random: () => number): string {
  const whole = byBlock(listSemanticDocuments(ctx))
  const ids = ctx.db.prepare('SELECT id FROM blocks ORDER BY rowid').pluck().all() as string[]
  const out: string[] = []
  for (const [what, asked] of [
    ['every block', ids],
    ['a few', ids.filter(() => random() < 0.1)],
  ] as const) {
    const read = byBlock(semanticDocuments(ctx, asked))
    for (const id of asked) {
      const a = JSON.stringify(read.get(id) ?? null)
      const b = JSON.stringify(whole.get(id) ?? null)
      if (a !== b) out.push(`${label}, ${what}: ${id}\n  by id: ${a}\n  whole: ${b}`)
    }
  }
  return out.join('\n')
}

describe('semantic documents', () => {
  const all = docs()
  const doc = (n: number) => present(all.get(id(n)))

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
    const trashed = docs((ctx) => { trashBlock(ctx, id(1)) })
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
    expect(present(all.get('00000000-0000-0000-0000-000000000002')).excludedBy).toContain('anchor')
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

describe('what a document says', () => {
  // The vectors in a store were made from these texts: the documents the
  // indexer embeds, those with no exclusion, as it reads them. A change to
  // them leaves every stored vector made from the old text: bump
  // DOCUMENTS_VERSION, and the next launch checks them all (EA9, §2). Then
  // pin the new digest here with the version. A document with an exclusion
  // is embedded by no store, so the digest leaves it out, and a change to it
  // asks for nothing. Until 2026-12-03 the digest held those too, and one
  // was re-pinned with no bump on 2026-12-02 (MB17, docs/test-audit.md).
  const PINNED = { version: 2, digest: 'f443462c9200e82db5cc8632cec011d65e4f11daa106094a8df3bf9c443e2e86' }
  it('is the version the store was made under', () => {
    const texts = [...docs().values()]
      .filter((d) => d.excludedBy.length === 0)
      .sort((a, b) => (a.blockId < b.blockId ? -1 : 1))
      .map((d) => `${d.blockId}\n${documentText(d, 'full')}`)
    const digest = createHash('sha256').update(texts.join('\n\n')).digest('hex')
    expect({ version: DOCUMENTS_VERSION, digest }).toEqual(PINNED)
  })
})

describe('semantic documents by id', () => {
  it('equal the whole read on the fixture, for every block and for a few', () => {
    withWorkspace(SOURCE, (db) => {
      const ctx: Ctx = { db, requestOrgSync: () => {} }
      expect(differences(ctx, 'loaded', seeded(1))).toBe('')
      trashBlock(ctx, id(1))
      expect(differences(ctx, 'trashed', seeded(2))).toBe('')
      expect(semanticDocuments(ctx, [id(1), id(3), 'no-such-block'])).toEqual([])
    })
  })

  /** The index as a session holds it: the writer's triggers and the trash's watch. */
  const session = (db: Database): Ctx => {
    const writer = new OrgWriter(db)
    writer.install()
    writer.render()
    const trashHeld = new TrashHeldWatch(db)
    trashHeld.install()
    return { db, requestOrgSync: () => { trashHeld.settle() } }
  }

  for (const [name, run] of SCENARIOS) {
    it(`equal the whole read through the writes: ${name}`, () => {
      withWorkspace(WRITER_SOURCE, (db) => {
        const ctx = session(db)
        const random = seeded(3)
        run(ctx, (label) => { expect(differences(ctx, label, random)).toBe('') })
        expect(differences(ctx, 'at the end', random)).toBe('')
      })
    })
  }

  const STEPS = Number(process.env['ALEPH_WALK_STEPS'] ?? 300)
  it(`equal the whole read along a random walk of ${STEPS} steps`, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-semantic-docs-'))
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, WRITER_SOURCE)
      const ctx = session(db)
      const random = seeded(Number(process.env['ALEPH_WALK_SEED'] ?? 0xea9))
      const { ops, at, pick } = walkOps(ctx, random)
      const live = () =>
        db
          .prepare("SELECT id FROM blocks WHERE id NOT IN (SELECT block_id FROM trash) AND id NOT LIKE '00000000-0000-0000-0000-%' ORDER BY rowid")
          .pluck()
          .all() as string[]
      ops.push(
        () => { trashBlock(ctx, pick(live())) },
        () => setTagExtends(ctx, NOTE_TAG, random() < 0.5 ? [] : ['task']),
        () => { renameTag(ctx, pick(['idea', 'thought']), pick(['idea', 'thought'])) },
        () => updatePropertyDefinition(ctx, STATUS, { name: pick(['status', 'state']) }),
      )
      for (at.n = 0; at.n < STEPS; at.n++) {
        if (at.n % 100 === 0) await new Promise((resolve) => setImmediate(resolve))
        try {
          pick(ops)()
        } catch {
          // A refused operation changes nothing, or rolls back what it began.
        }
        const diff = differences(ctx, `step ${at.n}`, random)
        if (diff !== '') expect(diff).toBe('')
      }
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  }, 300_000)
})
