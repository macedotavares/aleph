import { describe, expect, it } from 'vitest'
import { present, THIS_DAY, THIS_NODE, THIS_PARENT, type FilterNode, type ImportedWorkspace } from '@aleph/shared'
import { fullJson, type Line } from '../fixtures/full-json.js'
import { TIF_VERSION } from './format.js'
import { readTanaFull } from './full.js'
import { importTana } from './import.js'

const field = (id: string, name: string, dataType?: string, more: object = {}) => ({
  id,
  type: 'fieldDefinition',
  name,
  ...(dataType === undefined ? {} : { dataType }),
  ...more,
})

const text = JSON.stringify({
  version: TIF_VERSION,
  contents: {
    workspace: {
      id: 'home',
      name: 'Boats',
      children: [
        { id: 's', type: 'search', name: 'Found', children: [{ isRef: true, id: 'dory' }] },
        { id: 'dory', name: 'Dory' },
        { id: 'day', type: 'journalPart', date: '2026-10-13', granularity: 'day' },
      ],
    },
    schema: {
      children: [
        { id: 'boat', type: 'supertag', name: 'Boat' },
        { id: 'oar', type: 'supertag', name: 'Oar' },
        field('len', 'Length', 'number'),
        field('due', 'Due', 'date'),
        field('dry', 'Dry', 'boolean'),
        field('kit', 'Kit'),
        field('state', 'State', 'options', { inlineNodes: { a: { id: 'afloat', name: 'Afloat' }, b: { id: 'sunk', name: 'Sunk' } } }),
      ],
    },
  },
})

function imported(lines: Line[] | null): ImportedWorkspace {
  const full = lines === null ? {} : { full: readTanaFull('t.json', fullJson([{ id: 'boat', name: 'Boat' }], { s: lines })) }
  return importTana([{ name: 'x', text, key: 'x' }], {
    idOf: (key) => key,
    zone: 'Europe/Lisbon',
    target: { tags: new Map(), fields: [] },
    asHome: true,
    ...full,
  })
}

const row = (lines: Line[] | null) => {
  const [first] = imported(lines).rows
  if (first === undefined || 'place' in first) throw new Error('no search')
  return first
}
const filter = (...lines: Line[]): FilterNode | null => row(lines).query?.filter ?? null
const all = (...children: FilterNode[]): FilterNode => ({ kind: 'all', children })
const kinds = (lines: Line[]): string[] => imported(lines).notes.map((n) => n.kind)

const BOAT: FilterNode = { kind: 'tag', op: 'has-any', tags: ['boat'] }
const DONE: FilterNode = { kind: 'task', state: 'done' }
const not = (child: FilterNode): FilterNode => ({ kind: 'not', child })
const has = (key: string, op: string, ...values: object[]) => ({ kind: 'property', key, op, values }) as FilterNode
const day = (raw: string) => ({ type: 'date', raw })

describe('a search’s conditions', () => {
  it.each<[string, Line, FilterNode]>([
    ['a tag', { ref: 'boat' }, BOAT],
    ['a field', { ref: 'len' }, has('Length', 'exists')],
    ['a node', { ref: 'dory' }, { kind: 'relation', relation: 'descendant-of', target: 'tana:dory' }],
    ['a text', 'long pond', { kind: 'text', text: 'long pond' }],
    ['a date', { date: '2026-10-15' }, { kind: 'relation', relation: 'links-to', target: '00000000-0000-0000-0003-000020261015' }],
    ['TODO', 'TODO', { kind: 'task', state: 'any' }],
    ['NOT DONE', 'not done', not(DONE)],
    ['DONE LAST', 'DONE LAST 7 DAYS', { kind: 'time', field: 'done', op: 'within', days: 7 }],
    ['CREATED LAST', 'CREATED LAST 1 DAY', { kind: 'time', field: 'created', op: 'within', days: 1 }],
    ['HAS TAG', 'HAS TAG', { kind: 'tag', op: 'exists', tags: [] }],
    ['PARENTS DESCENDANTS', 'PARENTS DESCENDANTS WITH NON SEARCH REFS', { kind: 'relation', relation: 'descendant-of', target: THIS_NODE }],
    ['GRANDPARENTS DESCENDANTS', 'GRANDPARENTS DESCENDANTS', { kind: 'relation', relation: 'descendant-of', target: THIS_PARENT }],
    ['LINKS TO', { key: 'LINKS TO', of: ['PARENT'] }, { kind: 'relation', relation: 'references', target: THIS_NODE }],
    ['CHILD OF', { key: 'CHILD OF', of: [{ ref: 'dory' }] }, { kind: 'relation', relation: 'child-of', target: 'tana:dory' }],
    ['Set', { key: 'kit', of: ['Set'] }, has('Kit', 'exists')],
    ['Not Set', { key: 'kit', of: ['Not Set'] }, has('Kit', 'not-exists')],
    ['a value', { key: 'kit', of: ['rope'] }, has('Kit', 'has-any', { type: 'free', raw: 'rope' })],
    [
      'two options',
      { key: 'state', of: [{ ref: 'afloat' }, 'Sunk'] },
      has('State', 'has-any', { type: 'free', raw: 'Afloat', refBlockId: 'tana:afloat' }, { type: 'free', raw: 'Sunk', refBlockId: 'tana:sunk' }),
    ],
    ['the node above', { key: 'kit', of: ['PARENT'] }, has('Kit', 'has-any', { type: 'free', raw: '', refBlockId: THIS_NODE })],
    ['a number', { key: 'GT', of: [{ key: 'len', of: ['4.50'] }] }, has('Length', 'gt', { type: 'number', raw: '4.5' })],
    ['a checkbox', { key: 'dry', of: ['Yes'] }, has('Dry', 'eq', { type: 'boolean', raw: 'true' })],
    ['before a day', { key: 'LT', of: [{ key: 'due', of: [{ date: '2026-10-15' }] }] }, has('Due', 'lt', day('2026-10-15'))],
    ['a day named', { key: 'due', of: [{ ref: 'day' }] }, has('Due', 'eq', day('2026-10-13'))],
    ['the day above', { key: 'due', of: ['PARENT'] }, has('Due', 'eq', { ...day(''), dateConstant: THIS_DAY })],
    ['from the day above on', { key: 'GT', of: [{ key: 'due', of: ['PARENT-1'] }] }, has('Due', 'gte', { ...day(''), dateConstant: THIS_DAY })],
    ['today', { key: 'due', of: ['FOR RELATIVE DATE today'] }, has('Due', 'eq', { ...day(''), dateConstant: 'today' })],
  ])('%s', (_, line, clause) => {
    expect(filter(line)).toEqual(all(clause))
  })

  it('a whole month is any part of it', () => {
    expect(filter({ key: 'due', of: [{ date: '2026-02' }] })).toEqual(all(has('Due', 'gte', day('2026-02-01')), has('Due', 'lte', day('2026-02-28'))))
  })

  it('a limit to the workspace limits nothing, and neither does leaving out what Aleph never lists', () => {
    expect(filter({ ref: 'boat' }, { ref: 'home' }, { key: 'NOT', of: ['IS CALENDAR NODE'] })).toEqual(all(BOAT))
  })
})

describe('the groups of a search', () => {
  const OARS: Line = { ref: 'oar' }
  const OAR: FilterNode = { kind: 'tag', op: 'has-any', tags: ['oar'] }

  it('become one list of clauses where that asks the same', () => {
    expect(filter({ key: 'OR', of: [{ ref: 'boat' }, OARS] }, 'NOT DONE')).toEqual(all({ kind: 'tag', op: 'has-any', tags: ['boat', 'oar'] }, not(DONE)))
    expect(filter({ key: 'OR', of: [{ ref: 'boat' }, 'DONE'] })).toEqual({ kind: 'any', children: [BOAT, DONE] })
    expect(filter({ key: 'NOT', of: [{ key: 'OR', of: [OARS, 'DONE'] }] })).toEqual(all(not(OAR), not(DONE)))
    expect(filter({ ref: 'boat' }, { key: 'AND', of: [OARS, { key: 'NOT', of: [{ key: 'NOT', of: ['DONE'] }] }] })).toEqual(all(BOAT, OAR, DONE))
  })

  it('stay where nothing else asks the same, and the import says so', () => {
    const lines: Line[] = [{ ref: 'boat' }, { key: 'OR', of: ['DONE', { ref: 'kit' }] }]
    expect(filter(...lines)).toEqual(all(BOAT, { kind: 'any', children: [DONE, has('Kit', 'exists')] }))
    expect(kinds(lines)).toEqual(['search-group'])
  })
})

describe('a condition Aleph can’t ask', () => {
  it('is left out and named, on the node and in the report', () => {
    const lines: Line[] = [{ ref: 'boat' }, 'HAS IMAGE', { key: 'kit', of: ['/r.pe/'] }, { ref: 'elsewhere' }]
    expect(row(lines)).toMatchObject({
      query: { filter: all(BOAT) },
      note: 'In Tana this search also asked for: HAS IMAGE; Kit: /r.pe/; a condition the export doesn’t name.',
    })
    expect(kinds(lines)).toContain('search-part')
  })

  it.each<[string, Line]>([
    ['under a Not', { key: 'NOT', of: [{ key: 'AND', of: [{ ref: 'oar' }, 'HAS IMAGE'] }] }],
    ['beside a value it can', { key: 'kit', of: ['rope', '/r.pe/'] }],
    ['a day it can’t follow', { key: 'due', of: ['PARENT+3'] }],
    ['a week that moves', { key: 'due', of: ['FOR RELATIVE DATE next week'] }],
    ['a walk of parts', { key: 'COMPONENTS REC', of: [{ ref: 'dory' }] }],
    ['a field that is only there', { key: 'kit', of: ['Defined'] }],
  ])('takes the whole condition with it %s', (_, line) => {
    const read = row([{ ref: 'boat' }, line])
    expect(read.query).toEqual({ filter: all(BOAT) })
    expect(read.note.split('; ')).toHaveLength(1)
  })

  it('leaves the other arms of an Or, and names itself alone', () => {
    const read = row([{ key: 'OR', of: [{ ref: 'boat' }, 'HAS IMAGE'] }])
    expect(read).toMatchObject({ query: { filter: all(BOAT) }, note: 'In Tana this search also asked for: HAS IMAGE.' })
  })

  it('leaves a plain node that says what it looked for when there is nothing else', () => {
    expect(row(['HAS IMAGE', { key: 'OR', of: ['IS CHAT', 'ON DAY NODE'] }])).toMatchObject({
      query: null,
      note: 'A search in Tana. It listed 1 node. It looked for: HAS IMAGE; OR: IS CHAT, ON DAY NODE.',
    })
    expect(row(['IS COMMAND'])).toMatchObject({ query: null })
  })
})

describe('without Tana’s full JSON', () => {
  it('a search is a plain node that says so', () => {
    expect(row(null)).toMatchObject({ query: null, note: 'A search in Tana. It listed 1 node.' })
  })

  it('and so is one the file has no conditions for', () => {
    const full = {
      dates: new Map(),
      searches: readTanaFull('t.json', JSON.stringify({ docs: [{ id: 's', props: { _docType: 'search', _metaNodeId: 'gone' } }] })).searches,
    }
    expect(full.searches.size).toBe(0)
  })
})

it('a tag’s search is copied by a search, and never by a plain node of its name', () => {
  const tagged = (id: string, child: object) => ({ id, name: id, tags: [{ id: 'boat' }], children: [child] })
  const tana = {
    workspace: { children: [tagged('dory', { id: 'mine', type: 'search', name: 'Crew' }), tagged('punt', { id: 'words', name: 'Crew' })] },
    schema: { children: [{ id: 'boat', type: 'supertag', name: 'Boat', children: [{ id: 'theirs', type: 'search', name: 'Crew' }] }] },
  }
  const ws = importTana([{ name: 'x', text: JSON.stringify({ version: TIF_VERSION, contents: tana }), key: 'x' }], {
    idOf: (key) => key,
    zone: 'Europe/Lisbon',
    target: { tags: new Map(), fields: [] },
    asHome: true,
    full: readTanaFull('t.json', fullJson([], { mine: ['PARENTS DESCENDANTS'], theirs: ['PARENTS DESCENDANTS'] })),
  })
  expect(ws.rows).toMatchObject([
    { declined: [], children: [{ template: { tag: 'boat', source: 'tana:theirs' } }] },
    { declined: [{ place: 'tana:theirs' }], children: [{ template: null }] },
  ])
})

it('a day a search names is in the Calendar', () => {
  expect([...imported([{ date: '2026-10-15' }]).days.keys()]).toContain('2026-10-15')
})

it('a file that loops ends', () => {
  const docs = [
    { id: 's', props: { _docType: 'search', _metaNodeId: 'm' } },
    { id: 'm', children: ['t'], props: {} },
    { id: 't', children: ['SYS_A15', 't2'], props: { _docType: 'tuple' } },
    { id: 't2', children: ['k', 't2'], props: { _docType: 'tuple', _ownerId: 't' } },
  ]
  expect(present(readTanaFull('t.json', JSON.stringify({ docs })).searches.get('s'))).toHaveLength(1)
})
