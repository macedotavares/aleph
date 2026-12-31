// The round trip of a node's text through an app (backlog #2289,
// `connection-text.ts`): what read_node gives, sent back through edit_node,
// leaves the node as it was, and one changed word changes one word, whatever
// the text holds. Every tool that gives a node's text gives it in that form.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { CODE_KIND, DEFAULT_WORKSPACE_SETTINGS, FORMULA_KIND, formatOrgLink, numbersFor, present, ZWSP } from '@aleph/shared'
import { DAY, FILM, HOME, MENTION, PERSON, PROJECT, SHARED, SOURCE, STEP } from '../../../test-support/writer-workspace.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { writeSettingsToIndex } from '../workspace-settings.js'
import { createBlock, updateBlock } from './block-edits.js'
import { applyStepOps, GUIDE, runTool, TOOLS } from './connection-tools.js'
import type { Ctx } from './context.js'
import { setBlockKind } from './search.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-connection-text-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const ctx = (): Ctx => ({ db, requestOrgSync: () => {} })
const contentOf = (id: string) => db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string
const rowOf = (id: string) => db.prepare('SELECT content, kind, updated_at, origin, changed_by FROM blocks WHERE id = ?').get(id)
const linksOf = (id: string) => db.prepare('SELECT target FROM block_links WHERE source_id = ? ORDER BY target').pluck().all(id)
const call = (name: string, args: Record<string, unknown>) => runTool(ctx(), 'Claude', name, args)
const read = async <T = { text: string }>(name: string, args: Record<string, unknown>) => JSON.parse((await call(name, args)).text) as T
const textRead = async (id: string) => (await read('read_node', { id })).text

const ANA = `[[id:${PERSON}][Ana]]`

/** Texts a node can hold, each with the word `lunch` once. */
const TEXTS: ReadonlyArray<readonly [what: string, text: string, kind: string | null]> = [
  ['a link whose label follows the node’s name', `Book lunch with ${ANA}`, null],
  ['a link with a label of its own', `Book lunch with [[id:${PERSON}][my sister]]`, null],
  ['two links to nodes', `${ANA} brings lunch to [[id:${SHARED}][A shared node]]`, null],
  ['a label that ends in a bracket', `Read ${formatOrgLink(SHARED, 'Plan [draft]')} over lunch`, null],
  ['a label with brackets inside', `Read ${formatOrgLink(SHARED, 'a [[b]] c] [d')} over lunch`, null],
  ['a label that holds what looks like markup', `Read ${formatOrgLink(SHARED, 'the *new* one')} over lunch`, null],
  ['a web link', 'A menu for lunch: [[https://example.com/menu?a=1][the menu]]', null],
  ['a tag in the words', 'A lunch for the #team', null],
  ['a date', 'Pay for lunch by <2026-10-16 Fri>', null],
  ['an image and a file', 'From lunch: [[file:assets/table.png]] and [[file:assets/bill.pdf][the bill]]', null],
  ['markup and code', `*Big* lunch, /soon/, ~[[id:${PERSON}][Ana]]~`, null],
  ['a formula in a sentence', `We have {=SUM([[id:${SHARED}][A shared node]]; 1.5)*2} for lunch`, null],
  ['a whole-row formula with links and property references', `Cost of lunch =[[id:${SHARED}][A shared node]][Price]*1.5+SUM(1; 2)`, FORMULA_KIND],
  ['a formula naming a node whose label ends in a bracket', `Cost of lunch =${formatOrgLink(SHARED, 'Plan [draft]')}*2`, FORMULA_KIND],
  ['a code block', `const lunch = "[[id:${PERSON}][Ana]]"\n  eat(lunch)`, CODE_KIND],
]

/** STEP given `text` as its kind, as Aleph writes it. */
function hold(text: string, kind: string | null = null): void {
  if (kind !== null) setBlockKind(ctx(), STEP, kind)
  updateBlock(ctx(), STEP, text, null)
  // The text is one Aleph keeps as it is given: what the test reads is what it wrote.
  expect(contentOf(STEP)).toBe(text)
}

describe.each([
  ['a point', '.'],
  ['a comma', ','],
] as const)('a text an app reads and writes back, with %s in numbers (backlog #2289)', (_mark, mark) => {
  beforeEach(() => {
    writeSettingsToIndex(db, { ...DEFAULT_WORKSPACE_SETTINGS, numbers: numbersFor(mark) }, 1)
  })

  it.each(TEXTS)('%s: unchanged, the node stays as it was, with no step to undo', async (_what, text, kind) => {
    hold(text, kind)
    const [before, file] = [rowOf(STEP), serializeWorkspace(db)]
    const sent = await textRead(STEP)
    const answer = await call('edit_node', { id: STEP, text: sent })
    expect(answer.step).toBeUndefined()
    expect(rowOf(STEP)).toEqual(before)
    expect(serializeWorkspace(db)).toBe(file)
  })

  it.each(TEXTS)('%s: one word changed changes one word, and its undo puts it back', async (_what, text, kind) => {
    hold(text, kind)
    const links = linksOf(STEP)
    const answer = await call('edit_node', { id: STEP, text: (await textRead(STEP)).replace('lunch', 'dinner') })
    expect(contentOf(STEP)).toBe(text.replace('lunch', 'dinner'))
    expect(linksOf(STEP)).toEqual(links)
    expect(rowOf(STEP)).toMatchObject({ kind })
    applyStepOps(ctx(), present(answer.step).undo, null)
    expect(contentOf(STEP)).toBe(text)
    expect(linksOf(STEP)).toEqual(links)
  })
})

describe('a text an app writes back (backlog #2289)', () => {
  it('keeps a link whose label lost the invisible spaces it is written with', async () => {
    const link = formatOrgLink(SHARED, 'Plan [draft]')
    expect(link).toContain(ZWSP)
    hold(`Read ${link} over lunch`)
    const seen = (await textRead(STEP)).replaceAll(ZWSP, '')
    expect((await call('edit_node', { id: STEP, text: seen })).step).toBeUndefined()
    await call('edit_node', { id: STEP, text: seen.replace('lunch', 'dinner') })
    expect(contentOf(STEP)).toBe(`Read ${link} over dinner`)
  })

  it('takes a link out when the app does, and a name sent plain is plain words, as before', async () => {
    await call('edit_node', { id: MENTION, text: 'Lunch with Ana' })
    expect(contentOf(MENTION)).toBe('Lunch with Ana')
    expect(linksOf(MENTION)).toEqual([])
    await call('edit_node', { id: MENTION, text: `Dinner with ${ANA}` })
    expect(linksOf(MENTION)).toEqual([PERSON])
  })

  it('writes the note alone when the text comes back unchanged beside it', async () => {
    const before = contentOf(MENTION)
    const answer = await call('edit_node', { id: MENTION, text: before, note: 'At noon' })
    expect(present(answer.step).redo.map((op) => op.op)).toEqual(['note'])
    expect([contentOf(MENTION), db.prepare('SELECT note FROM blocks WHERE id = ?').pluck().get(MENTION)]).toEqual([before, 'At noon'])
  })

  it('leaves a day, a node in two places and a node that is a link alone as they were', async () => {
    const alone = createBlock(ctx(), `[[id:${PERSON}][Ana]]`, null, PROJECT, 'zz').block.id
    createBlock(ctx(), 'What she said', null, alone, 'a0')
    const file = serializeWorkspace(db)
    expect(await textRead(alone)).toBe(ANA)
    for (const id of [DAY, SHARED, alone]) {
      const answer = await call('edit_node', { id, text: await textRead(id) })
      expect(answer.step).toBeUndefined()
    }
    expect(serializeWorkspace(db)).toBe(file)
  })
})

describe('every tool that gives a node’s text', () => {
  interface Row {
    id: string
    text: string
    mentions?: Array<{ id: string; text: string }>
    rows?: Row[]
  }

  it('gives it as edit_node takes it, the nodes it mentions beside it', async () => {
    const written = `Lunch with ${ANA}`
    await call('tag', { id: MENTION, tag: 'meal' })
    const lists: Row[][] = [
      (await read<{ rows: Row[] }>('read_node', { id: HOME })).rows,
      await read<Row[]>('search', { query: 'lunch' }),
      await read<Row[]>('tagged', { tag: 'meal' }),
      (await read<{ mentions: Row[] }>('references', { id: PERSON })).mentions,
      (await read<{ rows: Row[] }>('add_search_node', { parent: PROJECT, query: { kind: 'tag', tags: ['meal'] } })).rows,
    ]
    for (const rows of lists) expect(rows.find((r) => r.id === MENTION)).toMatchObject({ text: written, mentions: [{ id: PERSON, text: 'Ana' }] })
    const { made, parent } = await read<{ made: Row[]; parent: Row }>('add_nodes', { parent: MENTION, nodes: [{ text: `Ask ${ANA}` }] })
    expect([parent.text, present(made[0]).text]).toEqual([written, `Ask ${ANA}`])
    // A path says where a node is, in words.
    const places = await read<{ places: Array<{ parent: Row; path: string }> }>('references', { id: present(made[0]).id })
    expect(places.places[0]).toMatchObject({ parent: { text: written } })
    const under = await call('add_nodes', { parent: present(made[0]).id, nodes: [{ text: 'the allotment' }] })
    const [found] = await read<Row[]>('search', { query: 'allotment' })
    expect(under.text).toContain(present(found).id)
    const deep = await read<{ places: Array<{ path: string }> }>('references', { id: present(found).id })
    expect(present(deep.places[0]).path).toBe('Home › Lunch with Ana')
  })

  it('gives a property’s text as set_property takes it', async () => {
    const director = async () => (await read<{ properties: Record<string, unknown[]> }>('read_node', { id: FILM })).properties['director']
    const value = `Directed by ${ANA}`
    expect(await director()).toEqual([value])
    const links = () =>
      db
        .prepare(
          'SELECT b.content FROM block_property_values v JOIN blocks b ON b.id = v.ref_block_id JOIN block_properties p ON p.id = v.property_id WHERE p.block_id = ?',
        )
        .pluck()
        .all(FILM)
    await call('set_property', { id: FILM, property: 'director', value: value.replace('Directed', 'Made') })
    expect(links()).toEqual([`Made by ${ANA}`])
    // Its values across the workspace read as a search matches them.
    expect(await read('property_values', { property: 'director' })).toEqual([{ text: 'Made by Ana', count: 1 }])
  })
})

describe('the words an app reads', () => {
  it('say what form a text has, and that its links stay as they are written', () => {
    const edit = TOOLS.find((t) => t.name === 'edit_node')?.description ?? ''
    for (const words of [GUIDE, edit]) {
      expect(words).toContain('[[id:<id>][<label>]]')
      expect(words).toContain('Keep each link exactly as it is written')
    }
    expect(TOOLS.find((t) => t.name === 'read_node')?.description).toContain('A text is given as edit_node takes it, with each link written whole')
  })
})
