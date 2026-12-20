import { describe, expect, it } from 'vitest'
import { isBareKeyId, present, withBareKeys, type PropertyDefinition, type SearchQuery } from '@aleph/shared'
import { allowedPropertiesFor, draftHoldsThisDay, draftToQuery, queryToDraft } from '../lib/search-draft.js'

// Property clauses are the part of a saved search a user can't retype from
// memory, and a dropped clause is silent — the search just quietly returns
// more rows. These cover the hydrate → edit → save round-trip.

const RATING_ID = 'a1000000-0000-4000-a000-000000000005'
const RATING_KEY = 'Rating'

const defs = new Map([[RATING_ID, RATING_KEY]])
const keyById = (id: string) => defs.get(id)
const idByKey = (key: string) =>
  [...defs.entries()].find(([, k]) => k === key)?.[0]

const storedQuery: SearchQuery = {
  filter: {
    kind: 'all',
    children: [
      { kind: 'tag', op: 'has-any', tags: ['album'] },
      {
        kind: 'property',
        key: RATING_KEY,
        op: 'gte',
        values: [{ type: 'number', raw: '4' }],
      },
    ],
  },
}

describe('search query round-trip', () => {
  it('keeps a tag and a property clause through hydrate → save', () => {
    const draft = queryToDraft(storedQuery, idByKey)
    expect(draft.clauses).toHaveLength(2)
    expect(draftToQuery(draft, keyById)).toEqual(storedQuery)
  })

  it('round-trips a key-shaped clause unchanged', () => {
    const keyQuery: SearchQuery = {
      filter: {
        kind: 'all',
        children: [
          { kind: 'property', key: RATING_KEY, op: 'gte', values: [{ type: 'number', raw: '4' }] },
        ],
      },
    }
    const draft = queryToDraft(keyQuery, idByKey)
    expect(draft.clauses).toHaveLength(1)
    const saved = draftToQuery(draft, keyById)
    const prop = present((saved.filter as { children: Array<Record<string, unknown>> })
      .children[0])
    expect(prop.key).toBe(RATING_KEY)
  })

  it('keeps a key-shaped clause whose property has been renamed away', () => {
    // The shape every query is written in since the migration, naming a
    // property that no definition answers to. The draft has no UUID to hold
    // onto, so the key itself has to survive the round-trip — otherwise a
    // rename silently deletes the user's filter on the next save.
    const renamedAway: SearchQuery = {
      filter: {
        kind: 'all',
        children: [
          { kind: 'property', key: 'Score', op: 'gte', values: [{ type: 'number', raw: '4' }] },
        ],
      },
    }
    const draft = queryToDraft(renamedAway, () => undefined)
    expect(draft.clauses).toHaveLength(1)
    const saved = draftToQuery(draft, () => undefined)
    const children = (saved.filter as { children: Array<Record<string, unknown>> }).children
    expect(children).toHaveLength(1)
    expect(present(children[0]).key).toBe('Score')
  })
})

// A tag clause takes an op and a list (O2, [190]).
describe('tag clause round-trip', () => {
  it('reads a tag list as "is one of" and writes it back', () => {
    const draft = queryToDraft(storedQuery, idByKey)
    expect(draft.clauses[0]).toMatchObject({ kind: 'tag', op: 'has-any', tags: ['album'], not: false })
    const saved = draftToQuery(draft, keyById)
    const tag = (saved.filter as { children: unknown[] }).children[0]
    expect(tag).toEqual({ kind: 'tag', op: 'has-any', tags: ['album'] })
  })

  it('keeps a negated tag clause as a negated list', () => {
    const draft = queryToDraft(
      { filter: { kind: 'all', children: [{ kind: 'not', child: { kind: 'tag', op: 'has-any', tags: ['album'] } }] } },
      idByKey,
    )
    expect(draft.clauses[0]).toMatchObject({ op: 'has-any', tags: ['album'], not: true })
    const saved = draftToQuery(draft, keyById)
    expect((saved.filter as { children: unknown[] }).children[0]).toEqual({
      kind: 'not',
      child: { kind: 'tag', op: 'has-any', tags: ['album'] },
    })
  })

  it('drops an empty list clause but keeps a presence clause', () => {
    const saved = draftToQuery(
      {
        combinator: 'all',
        clauses: [
          { id: 'a', kind: 'tag', op: 'has-all', tags: [], not: false },
          { id: 'b', kind: 'tag', op: 'not-exists', tags: ['stale'], not: false },
        ],
      },
      keyById,
    )
    expect((saved.filter as { children: unknown[] }).children).toEqual([
      { kind: 'tag', op: 'not-exists', tags: [] },
    ])
  })
})

describe('tag ⇄ property constraints', () => {
  const schemas = new Map([
    ['album', new Set(['rating', 'artist'])],
    ['book', new Set(['rating', 'author'])],
  ])
  const schemaOf = (t: string) => schemas.get(t)
  const clause = (op: 'has-any' | 'has-all', tags: string[], not = false) =>
    ({ id: op + tags.join(), kind: 'tag', op, tags, not }) as const

  it('"is all of" intersects its tags\' schemas', () => {
    expect(allowedPropertiesFor([clause('has-all', ['album', 'book'])], schemaOf)).toEqual(
      new Set(['rating']),
    )
  })

  it('"is one of" unions them', () => {
    expect(allowedPropertiesFor([clause('has-any', ['album', 'book'])], schemaOf)).toEqual(
      new Set(['rating', 'artist', 'author']),
    )
  })

  it('a negated clause does not constrain', () => {
    expect(allowedPropertiesFor([clause('has-any', ['album'], true)], schemaOf)).toBeNull()
  })

  it('an unloaded schema in "is one of" does not constrain yet', () => {
    expect(allowedPropertiesFor([clause('has-any', ['album', 'film'])], schemaOf)).toBeNull()
  })
})

// Node, text and date clauses (O2b) survive hydrate → save unchanged, and
// an unfinished one (no node picked, no text typed) is not written.
describe('node, text and date clauses', () => {
  const stored: SearchQuery = {
    filter: {
      kind: 'all',
      children: [
        { kind: 'relation', relation: 'descendant-of', target: 'aa000000-0000-4000-a000-000000000001' },
        { kind: 'text', text: 'dune sea' },
        { kind: 'text', text: 'the sea', exact: true },
        { kind: 'time', field: 'created', op: 'within', days: 7 },
        { kind: 'time', field: 'edited', op: 'on', date: 'today' },
        { kind: 'time', field: 'done', op: 'within', days: 7 },
        { kind: 'task', state: 'todo' },
        { kind: 'not', child: { kind: 'task', state: 'done' } },
        { kind: 'not', child: { kind: 'relation', relation: 'links-to', target: 'aa000000-0000-4000-a000-000000000002' } },
        { kind: 'relation', relation: 'part-of', target: 'aa000000-0000-4000-a000-000000000003', depth: 1 },
        // No depth: the whole chain.
        { kind: 'relation', relation: 'part-of', target: 'aa000000-0000-4000-a000-000000000004' },
        // Each relation and the text clause negated (2026-11-13).
        { kind: 'not', child: { kind: 'relation', relation: 'part-of', target: 'aa000000-0000-4000-a000-000000000005' } },
        { kind: 'not', child: { kind: 'text', text: 'dune' } },
        { kind: 'not', child: { kind: 'text', text: 'the dune', exact: true } },
      ],
    },
  }

  it('round-trips each kind as stored', () => {
    const saved = draftToQuery(queryToDraft(stored, idByKey), keyById)
    expect(saved).toEqual(stored)
  })

  it('drops an unfinished clause', () => {
    const saved = draftToQuery(
      {
        combinator: 'all',
        clauses: [
          { id: 'a', kind: 'relation', relation: 'child-of', target: '', depth: 3, not: false },
          { id: 'b', kind: 'text', text: '  ', exact: false, not: false },
          { id: 'c', kind: 'time', field: 'created', op: 'within', date: '', days: 0, not: false },
          { id: 'd', kind: 'time', field: 'created', op: 'after', date: '2026-09-01', days: 7, not: false },
        ],
      },
      keyById,
    )
    expect((saved.filter as { children: unknown[] }).children).toEqual([
      { kind: 'time', field: 'created', op: 'after', date: '2026-09-01' },
    ])
  })
})

describe('shape clause round-trip', () => {
  it('keeps a shape clause, negated or not, through hydrate → save', () => {
    const query: SearchQuery = {
      filter: {
        kind: 'all',
        children: [
          { kind: 'shape', shape: 'children' },
          { kind: 'not', child: { kind: 'shape', shape: 'multi-placed' } },
        ],
      },
    }
    const draft = queryToDraft(query, idByKey)
    expect(draft.clauses).toMatchObject([
      { kind: 'shape', shape: 'children', not: false },
      { kind: 'shape', shape: 'multi-placed', not: true },
    ])
    expect(draftToQuery(draft, keyById)).toEqual(query)
  })
})

// The meaning clause (S4): its text and window survive the round-trip, a
// stored Not around one loads as the clause itself (the save refuses the
// negation), and an absent count hydrates to the default.
import { MEANING_DEFAULT_COUNT } from '@aleph/shared'

describe('a meaning clause round-trip', () => {
  it('keeps the text and the count through hydrate → save', () => {
    const q: SearchQuery = {
      filter: { kind: 'all', children: [{ kind: 'meaning', text: 'receitas de bacalhau', count: 40 }] },
    }
    const draft = queryToDraft(q, idByKey)
    expect(draft.clauses).toEqual([
      expect.objectContaining({ kind: 'meaning', text: 'receitas de bacalhau', count: 40 }),
    ])
    const saved = draftToQuery(draft, keyById)
    expect((saved.filter as { children: unknown[] }).children).toEqual([
      { kind: 'meaning', text: 'receitas de bacalhau', count: 40 },
    ])
  })

  it('hydrates an absent count to the default, and writes it out', () => {
    const q: SearchQuery = { filter: { kind: 'all', children: [{ kind: 'meaning', text: 'jantar' }] } }
    const draft = queryToDraft(q, idByKey)
    expect(draft.clauses[0]).toMatchObject({ count: MEANING_DEFAULT_COUNT })
    const saved = draftToQuery(draft, keyById)
    expect((saved.filter as { children: unknown[] }).children).toEqual([
      { kind: 'meaning', text: 'jantar', count: MEANING_DEFAULT_COUNT },
    ])
  })

  it('loads a stored Not around one as the clause itself', () => {
    const q: SearchQuery = {
      filter: { kind: 'all', children: [{ kind: 'not', child: { kind: 'meaning', text: 'jantar', count: 25 } }] },
    }
    const draft = queryToDraft(q, idByKey)
    expect(draft.clauses[0]).toMatchObject({ kind: 'meaning', text: 'jantar', not: false })
    const saved = draftToQuery(draft, keyById)
    expect((saved.filter as { children: unknown[] }).children).toEqual([
      { kind: 'meaning', text: 'jantar', count: 25 },
    ])
  })
})

describe('a clause on the day the search sits on (#1587)', () => {
  it('keeps "this day" in a Date field clause and a Date clause through hydrate → save, and the draft says it holds one', () => {
    const query: SearchQuery = {
      filter: {
        kind: 'all',
        children: [
          { kind: 'property', key: RATING_KEY, op: 'eq', values: [{ type: 'date', raw: '', dateConstant: 'this-day' }] },
          { kind: 'time', field: 'created', op: 'before', date: 'this-day' },
        ],
      },
    }
    const draft = queryToDraft(query, idByKey)
    expect(draftToQuery(draft, keyById)).toEqual(query)
    expect(draftHoldsThisDay(draft)).toBe(true)
    expect(draftHoldsThisDay({ ...draft, clauses: draft.clauses.slice(0, 1) })).toBe(true)
    expect(draftHoldsThisDay({ ...draft, clauses: draft.clauses.slice(1) })).toBe(true)
    expect(draftHoldsThisDay(queryToDraft(storedQuery, idByKey))).toBe(false)
  })
})

// A key nodes hold with no definition behind it (docs/plans/ad-hoc-keys.md,
// step 3): offered after the properties, it goes into the query by its key.
describe('a bare key in the Property list', () => {
  const property = { id: 'def-status', name: 'Status' } as PropertyDefinition
  const fields = withBareKeys([property], ['Mood', 'Status'])

  it('comes after the properties, one entry per key no property names', () => {
    expect(fields.map((f) => [f.id, f.name, f.type])).toEqual([
      ['def-status', 'Status', undefined],
      ['key:Mood', 'Mood', 'free'],
    ])
    expect(isBareKeyId('key:Mood')).toBe(true)
    expect(isBareKeyId('def-status')).toBe(false)
  })

  it('goes into the query by its key, and back', () => {
    const names = new Map(fields.map((f) => [f.id, f.name]))
    const ids = new Map(fields.map((f) => [f.name, f.id]))
    const query: SearchQuery = { filter: { kind: 'property', key: 'Mood', op: 'eq', values: [{ type: 'free', raw: 'calm' }] } }
    const draft = queryToDraft(query, (key) => ids.get(key))
    expect(draft.clauses[0]).toMatchObject({ kind: 'property', propertyId: 'key:Mood' })
    expect(draftToQuery(draft, (id) => names.get(id)).filter).toMatchObject({ children: [{ kind: 'property', key: 'Mood', op: 'eq' }] })
  })
})
