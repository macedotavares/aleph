// Cmd+F's Matches group (docs/plans/s3-search-box.md): what is typed, in a
// heading or a note, then a typo's closest, with the trash left out.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { searchAll, searchMatches } from './global-search.js'
import { trashBlock } from './trash.js'
import { setBlockNote } from './blocks.js'

const STAMP = '[2026-09-30 Wed 10:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const id = (n: number) => `aa000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const SHOP = id(1)
const MEETING = id(2)
const COD = id(3)
const OLD = id(4)
const NAMED = id(5)

const TWICE = id(6)

// Three hundred rows of other text: bm25's weights come from the whole
// index, and a handful of rows ranks nothing the way a workspace does.
const FILLER = Array.from({ length: 300 }, (_, i) =>
  `*** Um texto comprido qualquer sobre coisas diversas, número ${i}, com [[id:${id(900)}][Lisboa]]\n${drawer(id(100 + i))}`,
).join('')

const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Library\n${drawer('00000000-0000-0000-0000-000000000002')}` +
  `*** Loja online Lusomar\n${drawer(SHOP)}` +
  `*** Reunião com a Lusomar\n${drawer(MEETING)}` +
  `*** Receita de bacalhau\n${drawer(COD)}` +
  `*** Lusomar, o projecto antigo\n${drawer(OLD)}` +
  `*** Lusomar\n${drawer(NAMED)}` +
  `*** Notas da Lusomar: a Lusomar paga, a Lusomar decide\n${drawer(TWICE)}` +
  FILLER

let dir: string
let db: Database
let ctx: Ctx

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-matches-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
  ctx = { db, requestOrgSync: () => {} }
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const ids = (query: string) => searchMatches(ctx, query).map((r) => r.block.id)

describe('Matches', () => {
  it('lists what holds the phrase first', () => {
    expect(ids('loja online')[0]).toBe(SHOP)
    expect(ids('lusomar')).toEqual(expect.arrayContaining([SHOP, MEETING, OLD]))
    expect(ids('lusomar')).not.toContain(COD)
  })

  it('lists a block named what was typed above the ones that hold it with more', () => {
    // bm25 scores a name held three times, or in a text and its note, above
    // the name alone; what was typed, whole, comes first all the same.
    setBlockNote(ctx, MEETING, 'A Lusomar quer a loja da Lusomar no ar em Maio')
    expect(ids('Lusomar')[0]).toBe(NAMED)
    expect(ids('lusomar')).toEqual(expect.arrayContaining([NAMED, TWICE, MEETING, SHOP, OLD]))
  })

  it('lists a block one of whose other names is what was typed first too', () => {
    db.prepare('UPDATE blocks SET aliases = ? WHERE id = ?').run('["Pasabahçe"]', TWICE)
    expect(ids('pasabahce')).toEqual([TWICE])
    db.prepare('UPDATE blocks SET aliases = ? WHERE id = ?').run('["Lusomar"]', COD)
    expect(ids('lusomar').slice(0, 2)).toEqual(expect.arrayContaining([NAMED, COD]))
  })

  it('finds a typo by the trigrams it keeps', () => {
    expect(ids('lusomra')).toEqual(expect.arrayContaining([SHOP, MEETING]))
    expect(ids('bacalahu')).toContain(COD)
  })

  it('reads notes, with the accents off', () => {
    setBlockNote(ctx, MEETING, 'Decidimos as acções da próxima semana')
    expect(ids('accoes')).toEqual([MEETING])
  })

  it('leaves out the trash', () => {
    trashBlock(ctx, OLD)
    expect(ids('lusomar')).not.toContain(OLD)
  })

  it('answers two letters with the prefix search', () => {
    expect(ids('lu')).toEqual(expect.arrayContaining([SHOP, MEETING]))
  })
})

describe('the one list', () => {
  // A stand-in index: each block's cosine with the query, as given.
  const withMeaning = (scores: Record<string, number>): Ctx => ({
    ...ctx,
    semantic: {
      search: async (_q, limit) =>
        Object.entries(scores).map(([blockId, score]) => ({ blockId, score })).sort((a, b) => b.score - a.score).slice(0, limit),
      status: async () => ({ model: 'test', indexed: 1, total: 1, indexing: false, error: null }),
      related: async () => [],
      changed: () => {},
    reopened: () => {},
      stop: () => {},
    },
  })
  const listed = async (c: Ctx, query: string) => (await searchAll(c, query)).map((r) => r.block.id)

  it('merges both halves: a block named what was typed first, then meaning lifted by the words', async () => {
    // COD shares no word with "lusomar" but is closest in meaning here.
    const c = withMeaning({ [COD]: 0.86, [SHOP]: 0.8, [MEETING]: 0.79 })
    const list = await listed(c, 'lusomar')
    expect(list[0]).toBe(NAMED)
    // SHOP holds the word and is close in meaning: 0.8 + 0.1 passes COD's 0.86.
    expect(list[1]).toBe(SHOP)
    expect(list).toEqual(expect.arrayContaining([MEETING, TWICE, COD]))
    expect(list.indexOf(COD)).toBeGreaterThan(list.indexOf(MEETING))
  })

  it('is the text search alone with no index, or under three letters', async () => {
    expect(await listed(ctx, 'lusomar')).toEqual(ids('lusomar').slice(0, 10))
    expect(await listed(withMeaning({ [COD]: 0.9 }), 'lu')).not.toContain(COD)
  })

  it('is the text search alone when the index fails', async () => {
    const failing: Ctx = { ...ctx, semantic: { ...withMeaning({}).semantic!, search: async () => { throw new Error('stopped') } } }
    expect(await listed(failing, 'lusomar')).toEqual(ids('lusomar').slice(0, 10))
  })
})
