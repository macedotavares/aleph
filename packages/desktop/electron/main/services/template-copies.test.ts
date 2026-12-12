// A Template's copies follow their source (spec §7.1, test audit MB15): a
// copy follows its source's text and its kind, into a search node with its
// query and out of one, a code block too. A Template trail's copy carries its
// kind and its question by either path, the typed tag and the load's
// broadcast (macedotavares/aleph-backlog#1305). An edit to a Template row's
// text reaches its copies of each kind, made by either path (test audit,
// section 2's row 7, macedotavares/aleph-backlog#1279), a formula's among
// them (FX2).

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { loadBroadcast } from '../org-sync/load-files.js'
import { updateBlock } from './block-edits.js'
import type { Ctx } from './context.js'
import { FormulaKeeper } from './formula-kept.js'
import { createBlock } from './block-edits.js'
import { setBlockKind } from './search.js'
import { addTag } from './tag-edits.js'

const id = (n: number) => `tc000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const SHOP = id(1)
const TEMPLATE = id(11)
const TASKS = id(12)
const KINDLESS = id(14)
const TRAIL = id(15)
const FRESH = id(16)
const CODE = id(17)
const QUOTE = id(18)
const SEARCH = id(19)
const FORMULA = id(20)
const QUESTION = ':FROM: the kickoff\n:TO: the launch\n'

const drawer = (block: string, extra = '') => `:PROPERTIES:\n:ID: ${block}\n:CREATED: [2026-11-18 Wed 23:00]\n${extra}:END:\n`
const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Home\n${drawer('00000000-0000-0000-0000-000000000008')}` +
  `*** Shop  :proj:\n${drawer(SHOP)}` +
  `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}` +
  `*** proj\n${drawer(id(10))}` +
  `**** Template\n${drawer(TEMPLATE, ':KIND: template\n')}` +
  `***** Tasks\n${drawer(TASKS)}` +
  `***** Notes\n${drawer(KINDLESS)}` +
  `***** Route\n${drawer(TRAIL, `:KIND: trail\n${QUESTION}`)}` +
  `***** \n${drawer(CODE, ':KIND: code\n')}#+begin_src sh\necho one\n#+end_src\n` +
  `***** \n${drawer(QUOTE, ':KIND: quote\n')}#+begin_quote\nA passage.\n#+end_quote\n` +
  `***** Open work\n${drawer(SEARCH, ':KIND: search\n:QUERY: {"filter":{"kind":"tag","op":"has-any","tags":["proj"]}}\n')}` +
  `***** Rent =800\n${drawer(FORMULA, ':KIND: formula\n')}` +
  `** Plans\n${drawer(FRESH)}`

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-template-copies-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE, { syncTagTemplate: loadBroadcast })
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const ctx = (): Ctx => ({ db, requestOrgSync: () => {} })

/** The copy of `source` under `parent`. */
const copyOf = (parent: string, source: string): string =>
  db
    .prepare('SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? AND b.template_source_id = ?')
    .pluck()
    .get(parent, source) as string
const row = (block: string) => db.prepare('SELECT content, kind FROM blocks WHERE id = ?').get(block) as { content: string; kind: string | null }
const queryOf = (block: string) => db.prepare('SELECT query_json FROM block_search_queries WHERE block_id = ?').pluck().get(block)

describe('a copy follows its source', () => {
  it('in its text while nobody edits it, and stops following once its own text differs', () => {
    const copy = copyOf(SHOP, TASKS)
    updateBlock(ctx(), TASKS, 'Chores', null)
    expect(row(copy).content).toBe('Chores')
    updateBlock(ctx(), copy, 'My own chores', null)
    updateBlock(ctx(), TASKS, 'Duties', null)
    expect(row(copy).content).toBe('My own chores')
  })

  it("in its text only while it is of its source's kind", () => {
    const copy = copyOf(SHOP, TASKS)
    setBlockKind(ctx(), copy, 'code')
    updateBlock(ctx(), TASKS, 'Chores', null)
    expect(row(copy).content).toBe('Tasks')
  })

  it('into a search node with its query, and out of one, a copy of its own kind only', () => {
    const copy = copyOf(SHOP, KINDLESS)
    const query = '{"filter":{"kind":"tag","op":"has-any","tags":["proj"]}}'
    db.prepare('INSERT INTO block_search_queries (block_id, query_json, updated_at) VALUES (?, ?, 0)').run(KINDLESS, query)
    setBlockKind(ctx(), KINDLESS, 'search')
    expect(row(copy).kind).toBe('search')
    expect(queryOf(copy)).toBe(query)
    setBlockKind(ctx(), KINDLESS, null)
    expect(row(copy).kind).toBeNull()
    expect(queryOf(copy)).toBeUndefined()
  })

  it('leaves a copy of another kind where it is', () => {
    const copy = copyOf(SHOP, KINDLESS)
    setBlockKind(ctx(), copy, 'code')
    setBlockKind(ctx(), KINDLESS, 'search')
    expect(row(copy).kind).toBe('code')
    expect(queryOf(copy)).toBeUndefined()
  })

  it('into a code block and out of one', () => {
    const copy = copyOf(SHOP, KINDLESS)
    setBlockKind(ctx(), KINDLESS, 'code')
    expect(row(copy).kind).toBe('code')
    setBlockKind(ctx(), KINDLESS, null)
    expect(row(copy).kind).toBeNull()
  })
})

// macedotavares/aleph-backlog#1492: a copy follows its source into a formula,
// and works it out over its own rows.
describe('a copy follows its source into a formula', () => {
  const FORMULA_TEXT = '=SUM(CHILDREN)'

  async function valueOf(block: string) {
    const plain: Ctx = ctx()
    const keeper = new FormulaKeeper({ searchRows: async () => null })
    keeper.open(plain)
    await keeper.settled()
    return keeper.fact(block)
  }

  it('each copy computes over its own rows, and a touched copy stays', async () => {
    const other = createBlock(ctx(), 'Other', null, '00000000-0000-0000-0000-000000000008', 'tc-other').block.id
    addTag(ctx(), other, 'proj')
    const mine = copyOf(SHOP, KINDLESS)
    const theirs = copyOf(other, KINDLESS)
    const touched = copyOf(SHOP, TASKS)
    updateBlock(ctx(), touched, 'My own', null)
    createBlock(ctx(), '4', null, mine, 'tc-a1')
    createBlock(ctx(), '5', null, mine, 'tc-a2')
    createBlock(ctx(), '10', null, theirs, 'tc-b1')

    setBlockKind(ctx(), KINDLESS, 'formula')
    updateBlock(ctx(), KINDLESS, FORMULA_TEXT, null)
    setBlockKind(ctx(), TASKS, 'formula')

    expect(row(mine).kind).toBe('formula')
    expect(row(theirs).kind).toBe('formula')
    expect(row(touched).kind).toBeNull()
    const own = row(mine).content
    expect(own).toBe(row(KINDLESS).content)
    expect(await valueOf(mine)).toMatchObject({ value: { kind: 'number', value: 9 } })
    expect(await valueOf(theirs)).toMatchObject({ value: { kind: 'number', value: 10 } })

    setBlockKind(ctx(), KINDLESS, null)
    expect(row(mine).kind).toBeNull()
  })
})

describe('a copy of a Template trail', () => {
  const trailOf = (block: string) => db.prepare('SELECT from_label AS f, to_label AS t FROM block_trails WHERE block_id = ?').get(block)

  it('holds the kind and the question when the load broadcast makes it', () => {
    const copy = copyOf(SHOP, TRAIL)
    expect(row(copy).kind).toBe('trail')
    expect(trailOf(copy)).toEqual({ f: 'the kickoff', t: 'the launch' })
  })

  it('holds the same kind and question when a typed tag makes it', () => {
    addTag(ctx(), FRESH, 'proj')
    const typed = copyOf(FRESH, TRAIL)
    expect(row(typed).kind).toBe(row(copyOf(SHOP, TRAIL)).kind)
    expect(trailOf(typed)).toEqual(trailOf(copyOf(SHOP, TRAIL)))
  })
})

describe("an edit to a Template row's text reaches its copies", () => {
  const kinds = [
    { name: 'a plain row', source: TASKS, kind: null, text: 'Chores' },
    { name: 'a code block', source: CODE, kind: 'code', text: 'echo two' },
    { name: 'a trail', source: TRAIL, kind: 'trail', text: 'The road' },
    { name: 'a quote block', source: QUOTE, kind: 'quote', text: 'Another passage.' },
    { name: 'a search node', source: SEARCH, kind: 'search', text: 'Work left' },
    { name: 'a formula', source: FORMULA, kind: 'formula', text: 'Rent =900' },
  ] as const

  it.each(kinds)('$name, its copy made by a typed tag', ({ source, kind, text }) => {
    addTag(ctx(), FRESH, 'proj')
    const copy = copyOf(FRESH, source)
    updateBlock(ctx(), source, text, null)
    expect(row(copy)).toEqual({ content: text, kind })
  })

  it.each(kinds)('$name, its copy made by the load', ({ source, kind, text }) => {
    const copy = copyOf(SHOP, source)
    updateBlock(ctx(), source, text, null)
    expect(row(copy)).toEqual({ content: text, kind })
  })

  // macedotavares/aleph-backlog#1472: the load's broadcast keeps the quote
  // kind, its place and its document, as the typed tag's copy does.
  it('a quote block, its copy made by the load', () => {
    const copy = copyOf(SHOP, QUOTE)
    updateBlock(ctx(), QUOTE, 'Another passage.', null)
    expect(row(copy)).toEqual({ content: 'Another passage.', kind: 'quote' })
  })

  it('a quote block, its place and document carried as a typed tag carries them', () => {
    const clip = (block: string) => db.prepare('SELECT clip_place AS p, clip_document AS d FROM blocks WHERE id = ?').get(block)
    db.prepare("UPDATE blocks SET clip_place = 'page 4', clip_document = 'doc-1' WHERE id = ?").run(QUOTE)
    const stale = copyOf(SHOP, QUOTE)
    db.prepare('DELETE FROM placements WHERE block_id = ?').run(stale)
    db.prepare('DELETE FROM blocks WHERE id = ?').run(stale)
    loadBroadcast(db, 'proj', 0)
    addTag(ctx(), FRESH, 'proj')
    expect(clip(copyOf(SHOP, QUOTE))).toEqual({ p: 'page 4', d: 'doc-1' })
    expect(clip(copyOf(SHOP, QUOTE))).toEqual(clip(copyOf(FRESH, QUOTE)))
  })
})
