// Cmd+F's Matches group (docs/plans/s3-search-box.md): what is typed, in a
// heading or a note, then a typo's closest, with the trash left out; and its
// one list, the blocks named from what is typed first (2026-10-20).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { namedFrom, searchAll, searchMatches } from './global-search.js'
import { restoreBlock, trashBlock } from './trash.js'
import { setBlockNote } from './blocks.js'
import { planning } from './candidates.js'

const STAMP = '[2026-09-30 Wed 10:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const id = (n: number) => `aa000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const SHOP = id(1)
const MEETING = id(2)
const COD = id(3)
const OLD = id(4)
const NAMED = id(5)

const TWICE = id(6)
const NOEMI = id(7)
const NOEMI_SAYS = id(8)
const NOEMI_BARE = id(9)
const NOELIA = id(10)
const DAY = id(11)
const NICKNAMED = id(12)
const UNDER = id(13)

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
  `**** Zanzibar, a nota do bacalhau\n${drawer(UNDER)}` +
  `*** Lusomar, o projecto antigo\n${drawer(OLD)}` +
  `*** Lusomar\n${drawer(NAMED)}` +
  `*** Notas da Lusomar: a Lusomar paga, a Lusomar decide\n${drawer(TWICE)}` +
  `*** Noemi: anything else? No? Thanks everyone.\n${drawer(NOEMI_SAYS)}` +
  `*** Noemi Sandoval  :colega:\n${drawer(NOEMI)}` +
  `*** Noémia\n${drawer(NOEMI_BARE)}` +
  `*** Noelia Ruiz  :colega:\n${drawer(NOELIA)}` +
  `*** A colleague from the Lisbon office\n:PROPERTIES:\n:ID: ${NICKNAMED}\n:CREATED: ${STAMP}\n:ALIASES: "Nuno P."\n:END:\n` +
  FILLER +
  `** Calendar\n${drawer('00000000-0000-0000-0000-000000000003')}*** 2026\n**** 2026-10 October\n***** 2026-10-19 Monday\n${drawer(DAY)}` +
  `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}*** colega\n`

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
  vi.restoreAllMocks()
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

  it('finds a typo by its neighbours in the dictionary of words', () => {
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

  it('leaves out the rows of a block in the Trash, which go with it, and Restore brings them back', async () => {
    // The Trash names the trashed block alone; its rows leave the outline
    // with it (your Inbox, 2026-10-20: two trashed trails' rows listed).
    expect(ids('zanzibar')).toEqual([UNDER])
    trashBlock(ctx, COD)
    expect(ids('zanzibar')).toEqual([])
    expect(ids('za')).not.toContain(UNDER)
    expect((await searchAll(ctx, 'zanzibar')).map((r) => r.block.id)).toEqual([])
    restoreBlock(ctx, COD)
    expect(ids('zanzibar')).toEqual([UNDER])
  })

  it('answers two letters by the beginnings of words', () => {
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
      pool: async () => [],
      status: async () => ({ model: 'test', indexed: 1, total: 1, indexing: false, error: null }),
      related: async () => [],
      similarity: async () => new Float32Array(),
      changed: () => {},
      saved: () => {},
      reopened: () => {},
      stop: () => {},
    },
  })
  const listed = async (c: Ctx, query: string) => (await searchAll(c, query)).map((r) => r.block.id)

  it('merges both halves: the blocks named from what was typed first, then meaning lifted by the words', async () => {
    // COD shares no word with "lusomar" but is closest in meaning here.
    const c = withMeaning({ [COD]: 0.86, [SHOP]: 0.8, [MEETING]: 0.79 })
    const list = await listed(c, 'lusomar')
    // Named exactly what was typed, then named from it ("Lusomar, o projecto antigo").
    expect(list.slice(0, 2)).toEqual([NAMED, OLD])
    // SHOP holds the word and is close in meaning: 0.8 + 0.1 passes COD's 0.86.
    expect(list[2]).toBe(SHOP)
    expect(list).toEqual(expect.arrayContaining([MEETING, TWICE, COD]))
    expect(list.indexOf(COD)).toBeGreaterThan(list.indexOf(MEETING))
  })

  // The names, then the text search's order.
  const namesThenText = (query: string) => [...new Set([...namedFrom(ctx, query), ...ids(query)])].slice(0, 10)

  it('is the text search alone after the names with no index, or under three letters', async () => {
    expect(await listed(ctx, 'lusomar')).toEqual(namesThenText('lusomar'))
    expect(await listed(withMeaning({ [COD]: 0.9 }), 'lu')).not.toContain(COD)
  })

  it('is the text search alone after the names when the index fails', async () => {
    const failing: Ctx = { ...ctx, semantic: { ...withMeaning({}).semantic!, search: async () => { throw new Error('stopped') } } }
    expect(await listed(failing, 'lusomar')).toEqual(namesThenText('lusomar'))
  })

  it('lists a name from its first letters before anything meaning finds', async () => {
    // Meaning finds nothing in "noe" and scores what it finds above Noemi.
    const c = withMeaning({ [COD]: 0.84, [SHOP]: 0.83, [NOEMI]: 0.79, [NOEMI_SAYS]: 0.81 })
    // At "noe", Noelia Ruiz, tagged and shorter, comes first, then Noemi.
    expect((await listed(c, 'noe')).slice(0, 2)).toEqual([NOELIA, NOEMI])
    for (const typed of ['noem', 'noemi', 'noemi san', 'noemi sanch']) expect((await listed(c, typed))[0]).toBe(NOEMI)
    // Then the untagged names, the shorter first: Noémia, then a line Noemi said.
    expect((await listed(c, 'noemi')).slice(0, 3)).toEqual([NOEMI, NOEMI_BARE, NOEMI_SAYS])
    expect((await listed(c, 'noemi san')).slice(0, 1)).toEqual([NOEMI])
  })
})

describe('the blocks named from what is typed', () => {
  it('starts each name word by word, its last word a prefix, with the accents off', () => {
    expect(namedFrom(ctx, 'noemi s')).toEqual([NOEMI])
    expect(namedFrom(ctx, 'noemia')).toEqual([NOEMI_BARE])
    expect(namedFrom(ctx, 'sandoval')).toEqual([])
  })

  it('lists tagged before untagged, the shorter name first, and one named exactly what was typed before all', () => {
    // Noelia Ruiz and Noemi Sandoval are tagged and two words long, Noelia's the shorter.
    expect(namedFrom(ctx, 'noe')).toEqual([NOELIA, NOEMI, NOEMI_BARE, NOEMI_SAYS])
    expect(namedFrom(ctx, 'noemia')).toEqual([NOEMI_BARE])
    db.prepare("UPDATE blocks SET content = 'Noemi' WHERE id = ?").run(NOEMI_BARE)
    expect(namedFrom(ctx, 'noemi')[0]).toBe(NOEMI_BARE)
  })

  it('reads other names, and answers from one letter', () => {
    expect(namedFrom(ctx, 'nuno')).toEqual([NICKNAMED])
    expect(namedFrom(ctx, 'n')).toEqual(expect.arrayContaining([NOEMI, NOELIA, NOEMI_BARE, NOEMI_SAYS, NICKNAMED]))
  })

  it('leaves out the calendar, the anchors and the trash', () => {
    expect(namedFrom(ctx, '2026')).toEqual([])
    expect(namedFrom(ctx, 'calendar')).toEqual([])
    trashBlock(ctx, NOEMI)
    expect(namedFrom(ctx, 'noemi s')).toEqual([])
  })
})

// A tier whose match the index lists in more rows than the walk reads (one letter, "de") takes its rows newest
// first, each tested by the rule (E19, MA12 in docs/test-audit.md). A cap of 0 sends every tier that way.
describe('when the index lists more rows than a walk reads', () => {
  beforeEach(() => {
    vi.spyOn(planning, 'lookupCap').mockReturnValue(0)
  })

  it('finds what the index finds', () => {
    for (const query of ['lusomar', 'loja online', 'bacalhau', 'lu', 'noemi']) {
      const walked = ids(query)
      vi.spyOn(planning, 'lookupCap').mockReturnValue(1_000_000)
      expect({ query, found: new Set(ids(query)) }).toEqual({ query, found: new Set(walked) })
      vi.spyOn(planning, 'lookupCap').mockReturnValue(0)
    }
    expect(ids('loja online')[0]).toBe(SHOP)
  })

  it('lists the rows holding the words in order before the rows holding every word, newest first within each', () => {
    // OLD holds the words out of order, and is the newer of the two rows.
    db.prepare("UPDATE blocks SET content = 'Paga a Lusomar o projecto' WHERE id = ?").run(OLD)
    db.prepare('UPDATE blocks SET updated_at = ? WHERE id = ?').run(2000, OLD)
    db.prepare('UPDATE blocks SET updated_at = ? WHERE id = ?').run(1000, TWICE)
    const found = ids('lusomar paga')
    expect(found.indexOf(TWICE)).toBeGreaterThanOrEqual(0)
    expect(found.indexOf(OLD)).toBeGreaterThan(found.indexOf(TWICE))
    // Two rows of the same tier come newest first.
    db.prepare("UPDATE blocks SET content = 'Paga a Lusomar o orçamento' WHERE id = ?").run(MEETING)
    db.prepare('UPDATE blocks SET updated_at = ? WHERE id = ?').run(3000, MEETING)
    const both = ids('lusomar paga')
    expect(both.indexOf(MEETING)).toBeLessThan(both.indexOf(OLD))
    db.prepare('UPDATE blocks SET updated_at = ? WHERE id = ?').run(500, MEETING)
    const flipped = ids('lusomar paga')
    expect(flipped.indexOf(OLD)).toBeLessThan(flipped.indexOf(MEETING))
  })

  it('finds a row holding every word in any order', () => {
    expect(ids('bacalhau receita')).toContain(COD)
    expect(ids('bacalhau zzzzz')).toEqual([])
  })

  it('leaves out the rows of the Trash and the rows outside a scope', async () => {
    trashBlock(ctx, OLD)
    expect(ids('lusomar')).not.toContain(OLD)
    const scoped = (await searchAll(ctx, 'lusomar', 10, new Set([MEETING]))).map((r) => r.block.id)
    expect(scoped).toEqual([MEETING])
  })

  it("walks the rows of the scope alone, so a scoped row older than the walk's first rows is found", async () => {
    // "texto" is in 300 rows, and the walk reads the newest 48 of those in scope.
    const oldest = id(100)
    const found = (await searchAll(ctx, 'texto', 10, new Set([oldest]))).map((r) => r.block.id)
    expect(found).toEqual([oldest])
  })
})
