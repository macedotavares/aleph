import { describe, expect, it } from 'vitest'
import type { SearchQuery } from '@aleph/shared'
import { allowedPropertiesFor, draftToQuery, queryToDraft } from './SearchSetupPanel.js'

// Property clauses are the part of a saved search a user can't retype from
// memory, and a dropped clause is silent — the search just quietly returns
// more rows. These cover the hydrate → edit → save round-trip across both
// identity shapes (legacy `propertyId`, current `key`).

const RATING_ID = 'a1000000-0000-4000-a000-000000000005'
const RATING_KEY = 'Rating'

const defs = new Map([[RATING_ID, RATING_KEY]])
const keyById = (id: string) => defs.get(id)
const idByKey = (key: string) =>
  [...defs.entries()].find(([, k]) => k === key)?.[0]

const legacyQuery: SearchQuery = {
  filter: {
    kind: 'all',
    children: [
      { kind: 'tag', tag: 'album' },
      {
        kind: 'property',
        propertyId: RATING_ID,
        op: 'gte',
        values: [{ type: 'number', raw: '4' }],
      },
    ],
  },
}

describe('search query round-trip', () => {
  it('keeps a legacy property clause through hydrate → save', () => {
    const draft = queryToDraft(legacyQuery, idByKey)
    expect(draft.clauses).toHaveLength(2)
    const saved = draftToQuery(draft, keyById)
    const children = (saved.filter as { children: unknown[] }).children
    expect(children).toHaveLength(2)
  })

  it('migrates a legacy propertyId to a key on re-save', () => {
    const draft = queryToDraft(legacyQuery, idByKey)
    const saved = draftToQuery(draft, keyById)
    const prop = (saved.filter as { children: Array<Record<string, unknown>> })
      .children[1]!
    expect(prop.key).toBe(RATING_KEY)
    expect(prop.propertyId).toBeUndefined()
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
    const prop = (saved.filter as { children: Array<Record<string, unknown>> })
      .children[0]!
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
    expect(children[0]!.key).toBe('Score')
  })

  it('keeps the clause when the definition cannot be resolved', () => {
    // A trashed or not-yet-loaded definition must not silently delete the
    // user's clause — fall back to the UUID rather than dropping it.
    const draft = queryToDraft(legacyQuery, () => undefined)
    const saved = draftToQuery(draft, () => undefined)
    const children = (saved.filter as { children: unknown[] }).children
    expect(children).toHaveLength(2)
  })
})

// A tag clause takes an op and a list (O2, [190]). The legacy single-tag
// shape hydrates as "is one of" and saves in the new shape; an `is not`
// clause becomes "is none of".
describe('tag clause round-trip', () => {
  it('reads a legacy tag as "is one of" and writes the list shape', () => {
    const draft = queryToDraft(legacyQuery, idByKey)
    expect(draft.clauses[0]).toMatchObject({ kind: 'tag', op: 'has-any', tags: ['album'], not: false })
    const saved = draftToQuery(draft, keyById)
    const tag = (saved.filter as { children: unknown[] }).children[0]
    expect(tag).toEqual({ kind: 'tag', op: 'has-any', tags: ['album'] })
  })

  it('keeps a negated legacy tag as a negated list', () => {
    const draft = queryToDraft(
      { filter: { kind: 'all', children: [{ kind: 'not', child: { kind: 'tag', tag: 'album' } }] } },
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
