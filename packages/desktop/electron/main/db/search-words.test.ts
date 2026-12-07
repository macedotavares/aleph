// The one full-text index held to the search rule (S5,
// docs/plans/s5-one-search.md, Tests): a walk of writes through Aleph's own
// services and its bulk path, and after each write the rows the table finds
// for each query, in each place's columns, equal the rows the rule picks,
// read in code from every row.
import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { matchesWords, searchWords, typedWords } from '@aleph/shared'
import { present } from '../../../test-support/present.js'
import { openDatabase } from './index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from '../services/context.js'
import { createBlock, setBlockNote, updateBlock } from '../services/block-edits.js'
import { setOtherNames } from '../services/other-names.js'
import { restoreBlock, trashBlock } from '../services/trash.js'
import { deleteForGood, emptyTrash } from '../services/trash-view.js'
import { insertBlocksIndexedInBulk } from '../services/full-text.js'
import { matchQuery, type SearchScope } from '../services/search-match.js'
import { searchNames, searchNote, searchText } from './search-words.js'

const STAMP = '[2026-10-27 Tue 09:00]'
const h = (lvl: number, title: string, id: string, extra = '') => `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const MARTA = 'sw000000-0000-4000-a000-000000000001'
const ORG =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  h(3, 'Marta Miranda', MARTA, ':ALIASES: "Sofi"\n') +
  h(3, `pedido da [[id:${MARTA}][Marta Miranda]]`, 'sw000000-0000-4000-a000-000000000002') +
  h(3, 'Reuniões de equipa', 'sw000000-0000-4000-a000-000000000003') +
  'A note about the *Projecto* Lusomar\n'

const TEXTS = [
  'pedido da Marta',
  `falar com [[id:${MARTA}][Marta Miranda]] amanhã`,
  'Reunião de equipa',
  'reuniões semanais',
  'Projecto Lusomar',
  'o projeto novo',
  'createPlacement and block_tags',
  '*Ação* rápida =code= ~x~',
  'Café com a Ana Costa',
  '[[https://example.com/page][a web page]] to read',
  '東京タワー',
  '',
]
const NOTES = ['', '', 'a marta diz que sim', 'notas da reunião', 'projecto antigo', 'id 1234']
const NAMES = [[], ['Sofi'], ['Lusomar SA', 'Luso'], ['Reunião geral']]
const QUERIES = [
  'pedido da marta',
  'marta',
  'sof',
  'reuniao',
  'reunioes',
  'projeto',
  'projecto',
  'da',
  'p',
  'lusom',
  'createpl',
  'tags block',
  'cafe ana',
  'acao',
  'page',
  'example',
  'id',
  'luso sa',
  '東京',
  'zz',
]
const SCOPES: SearchScope[] = ['text names', 'text names note']

const mulberry = (a: number) => () => {
  a = (a + 0x6d2b79f5) | 0
  let t = Math.imul(a ^ (a >>> 15), 1 | a)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** The rows the rule picks, read in code from every row's text, names and note. */
function byRule(ctx: Ctx, query: string, scope: SearchScope): number[] {
  const typed = typedWords(query)
  const rows = ctx.db.prepare('SELECT rowid, content, kind, aliases, note FROM blocks ORDER BY rowid').all() as Array<{
    rowid: number
    content: string
    kind: string | null
    aliases: string | null
    note: string
  }>
  return rows
    .filter((r) => {
      const words = [searchText(r.content, r.kind), searchNames(r.aliases), ...(scope.includes('note') ? [searchNote(r.note)] : [])]
        .join(' ')
        .split(' ')
        .filter((w) => w !== '')
      return matchesWords(words, typed)
    })
    .map((r) => r.rowid)
}

function byIndex(ctx: Ctx, query: string, scope: SearchScope): number[] {
  const match = matchQuery(typedWords(query), scope)
  if (match === null) return []
  return ctx.db.prepare('SELECT rowid FROM search_words WHERE search_words MATCH ? ORDER BY rowid').pluck().all(match) as number[]
}

function expectAgree(ctx: Ctx, step: string): void {
  for (const scope of SCOPES) for (const q of QUERIES) expect(byIndex(ctx, q, scope), `${step}: "${q}" in ${scope}`).toEqual(byRule(ctx, q, scope))
}

function withCtx(fn: (ctx: Ctx) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-search-words-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, ORG)
      fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('the one full-text index', () => {
  it('holds every row as the rule cuts it after a load', () =>
    withCtx((ctx) => {
      expectAgree(ctx, 'the load')
      // A link's address is no word of the row, and its label is.
      expect(byIndex(ctx, 'pedido da marta', 'text names')).toHaveLength(1)
      expect(byIndex(ctx, 'sw000000', 'text names note')).toEqual([])
    }))

  // The walk compares the table with the rule read in code, and both cut words and
  // read a word's other forms through the same functions, so a change to how words
  // are cut would move them together. These answers are written by hand: each query's
  // rows by their text, in the fixture the load builds (S12).
  it('finds, after a load, the rows a list written by hand names', () => {
    withCtx((ctx) => {
      const MARTA_ROW = 'Marta Miranda'
      const REQUEST = `pedido da [[id:${MARTA}][Marta Miranda]]`
      const MEETING = 'Reuniões de equipa'
      const contents = (query: string, scope: SearchScope) =>
        byIndex(ctx, query, scope)
          .map((rowid) => ctx.db.prepare('SELECT content FROM blocks WHERE rowid = ?').pluck().get(rowid) as string)
          .sort()
      const names: SearchScope = 'text names'
      const withNote: SearchScope = 'text names note'
      // A word, whole or begun, and every row holding it, a link by its label.
      expect(contents('marta', names)).toEqual([REQUEST, MARTA_ROW].sort())
      expect(contents('sof', names)).toEqual([REQUEST, MARTA_ROW].sort())
      expect(contents('pedido da marta', names)).toEqual([REQUEST])
      // Another name of a row is a name it answers to.
      expect(contents('sofi', names)).toEqual([REQUEST, MARTA_ROW].sort())
      // Accents and case are folded, and a plural answers to its singular.
      expect(contents('reuniao', names)).toEqual([MEETING])
      expect(contents('REUNIOES', names)).toEqual([MEETING])
      expect(contents('reunião de equipa', names)).toEqual([MEETING])
      // The note counts in its scope alone, and so does its respelled word.
      expect(contents('lusomar', names)).toEqual([])
      expect(contents('lusomar', withNote)).toEqual([MEETING])
      expect(contents('projeto', withNote)).toEqual([MEETING])
      expect(contents('projeto', names)).toEqual([])
      // A link's address is no word of its row.
      expect(contents('sw000000', withNote)).toEqual([])
      // Nothing answers to a word no row holds.
      expect(contents('zz', withNote)).toEqual([])
    })
  })

  it('follows every write, by its triggers and its bulk path', () =>
    withCtx((ctx) => {
      const rand = mulberry(20261027)
      const pick = <T>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)]!
      const made: string[] = []
      for (let step = 0; step < 60; step++) {
        const roll = rand()
        if (roll < 0.3 || made.length === 0) {
          made.push(createBlock(ctx, pick(TEXTS), null, '00000000-0000-0000-0000-000000000008', `a${String(step).padStart(3, '0')}`).block.id)
        } else if (roll < 0.5) {
          updateBlock(ctx, pick(made), pick(TEXTS), null)
        } else if (roll < 0.65) {
          setBlockNote(ctx, pick(made), pick(NOTES))
        } else if (roll < 0.8) {
          const id = pick(made)
          try {
            setOtherNames(ctx, id, pick(NAMES), [])
          } catch {
            // A row that takes no other names (an empty one) keeps none.
          }
        } else if (roll < 0.9) {
          trashBlock(ctx, made.splice(Math.floor(rand() * made.length), 1)[0]!)
        } else {
          // A copy of some rows in bulk, as a Template's are (P3).
          ctx.db.transaction(() =>
            insertBlocksIndexedInBulk(ctx.db, () =>
              ctx.db
                .prepare(
                  `INSERT INTO blocks (id, content, kind, note, aliases, created_at, updated_at)
                   SELECT lower(hex(randomblob(16))), content, kind, note, aliases, created_at, updated_at FROM blocks
                    WHERE id IN (SELECT value FROM json_each(?))`,
                )
                .run(JSON.stringify(made.slice(0, 3))),
            ),
          )()
        }
        expectAgree(ctx, `step ${step}`)
      }
      // The walk found rows, gave other names and copied in bulk: none of it held vacuously.
      expect(QUERIES.filter((q) => byIndex(ctx, q, 'text names note').length > 0).length).toBeGreaterThan(12)
      expect(ctx.db.prepare('SELECT COUNT(*) FROM blocks WHERE aliases IS NOT NULL').pluck().get()).toBeGreaterThan(1)
      expect(ctx.db.prepare('SELECT COUNT(*) FROM blocks').pluck().get()).toBeGreaterThan(made.length + 10)
    }))

  it("keeps its dictionary of the rows' words", () =>
    withCtx((ctx) => {
      const terms = ctx.db.prepare("SELECT DISTINCT term FROM search_dictionary WHERE col = 'text'").pluck().all() as string[]
      expect(terms).toEqual(expect.arrayContaining(searchWords('pedido da Marta Miranda Reuniões de equipa')))
      expect(terms).not.toContain('sw000000')
    }))
})

describe('the one full-text index, after a row is deleted, changes kind or comes back from the Trash (ME1, W18)', () => {
  const home = '00000000-0000-0000-0000-000000000008'
  const termsOf = (ctx: Ctx) => ctx.db.prepare("SELECT DISTINCT term FROM search_dictionary WHERE col = 'text'").pluck().all() as string[]
  const make = (ctx: Ctx, text: string, at: string) => createBlock(ctx, text, null, home, at).block.id

  it('takes the words of a block deleted for good out of the index and its dictionary', () => {
    withCtx((ctx) => {
      const id = make(ctx, 'zanzibar lighthouse keeper', 'a001')
      expect(byIndex(ctx, 'zanzibar', 'text names')).toHaveLength(1)
      expect(termsOf(ctx)).toContain('zanzibar')
      trashBlock(ctx, id)
      // In the Trash its words stay: the row is still there.
      expect(byIndex(ctx, 'zanzibar', 'text names')).toHaveLength(1)
      deleteForGood(ctx, [id])
      expect(ctx.db.prepare('SELECT COUNT(*) FROM blocks WHERE id = ?').pluck().get(id)).toBe(0)
      expect(byIndex(ctx, 'zanzibar', 'text names')).toEqual([])
      expect(termsOf(ctx)).not.toContain('zanzibar')
      expectAgree(ctx, 'after Delete for good')
    })
  })

  it('takes the words of every block out of the index when the Trash is emptied', () => {
    withCtx((ctx) => {
      const ids = [make(ctx, 'quokka sanctuary', 'a001'), make(ctx, 'marmot burrow', 'a002')]
      for (const id of ids) trashBlock(ctx, id)
      emptyTrash(ctx)
      expect(byIndex(ctx, 'quokka', 'text names')).toEqual([])
      expect(byIndex(ctx, 'marmot', 'text names')).toEqual([])
      expect(termsOf(ctx)).not.toContain('quokka')
      expectAgree(ctx, 'after Empty trash')
    })
  })

  it('takes the words out when a row is deleted by its row', () => {
    withCtx((ctx) => {
      const id = make(ctx, 'wombat crossing', 'a001')
      expect(byIndex(ctx, 'wombat', 'text names')).toHaveLength(1)
      ctx.db.prepare('DELETE FROM blocks WHERE id = ?').run(id)
      expect(byIndex(ctx, 'wombat', 'text names')).toEqual([])
      expectAgree(ctx, 'after a delete')
    })
  })

  it('follows a change of kind, and a row restored from the Trash', () => {
    withCtx((ctx) => {
      const id = make(ctx, 'ocelot', 'a001')
      // A code block's text is cut as code, with no link or mark read from it.
      ctx.db.prepare("UPDATE blocks SET content = 'see [[id:" + MARTA + "][okapi]] there' WHERE id = ?").run(id)
      expect(byIndex(ctx, 'okapi', 'text names')).toHaveLength(1)
      ctx.db.prepare("UPDATE blocks SET kind = 'code' WHERE id = ?").run(id)
      expectAgree(ctx, 'after a change of kind')
      ctx.db.prepare('UPDATE blocks SET kind = NULL WHERE id = ?').run(id)
      expectAgree(ctx, 'after the kind goes')
      trashBlock(ctx, id)
      restoreBlock(ctx, id)
      expect(byIndex(ctx, 'okapi', 'text names')).toHaveLength(1)
      expectAgree(ctx, 'after a restore')
    })
  })

  it("keeps the walk's rule through a run of deletes, kinds and restores", () => {
    withCtx((ctx) => {
      const rand = mulberry(20261203)
      const pick = <T>(xs: readonly T[]): T => present(xs[Math.floor(rand() * xs.length)])
      const live: string[] = []
      const trashed: string[] = []
      const did = { deleted: 0, restored: 0, kinds: 0 }
      for (let step = 0; step < 40; step++) {
        const roll = rand()
        if (roll < 0.35 || live.length === 0) {
          live.push(make(ctx, pick(TEXTS), 'b' + String(step).padStart(3, '0')))
        } else if (roll < 0.5) {
          const id = present(live.splice(Math.floor(rand() * live.length), 1)[0])
          trashBlock(ctx, id)
          if (ctx.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(id) !== undefined) trashed.push(id)
        } else if (roll < 0.65 && trashed.length > 0) {
          const id = present(trashed.splice(Math.floor(rand() * trashed.length), 1)[0])
          restoreBlock(ctx, id)
          live.push(id)
          did.restored++
        } else if (roll < 0.8 && trashed.length > 0) {
          deleteForGood(ctx, trashed.splice(Math.floor(rand() * trashed.length), 1))
          did.deleted++
        } else if (roll < 0.9) {
          ctx.db.prepare('UPDATE blocks SET kind = ? WHERE id = ?').run(rand() < 0.5 ? null : 'code', pick(live))
          did.kinds++
        } else {
          updateBlock(ctx, pick(live), pick(TEXTS), null)
        }
        expectAgree(ctx, 'step ' + String(step))
      }
      // The run deleted rows, restored some and changed kinds: none of it held vacuously.
      expect(did.deleted).toBeGreaterThan(0)
      expect(did.restored).toBeGreaterThan(0)
      expect(did.kinds).toBeGreaterThan(0)
    })
  })
})
