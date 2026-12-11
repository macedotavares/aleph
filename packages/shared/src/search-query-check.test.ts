// A stored search's check (#1477): what the app writes passes, and a clause
// a hand edit left half written is named by its path.

import { describe, expect, it } from 'vitest'
import { searchQueryProblem } from './search-query-check.js'
import type { SearchQuery } from './types/search.js'

const EVERY_KIND: SearchQuery = {
  filter: {
    kind: 'all',
    children: [
      { kind: 'tag', op: 'has-any', tags: ['task'] },
      { kind: 'tag' },
      { kind: 'property', key: 'Status', op: 'eq', values: [{ type: 'free', raw: 'open' }] },
      { kind: 'property', key: 'Due', op: 'exists', values: [] },
      { kind: 'relation', relation: 'part-of', target: 'this', depth: 2 },
      { kind: 'text', text: 'river', exact: true },
      { kind: 'meaning', text: 'walks by water', count: 20 },
      { kind: 'task', state: 'todo' },
      { kind: 'shape', shape: 'multi-placed' },
      { kind: 'block-kind', is: 'date' },
      { kind: 'origin', from: 'pasted', edited: 'no' },
      { kind: 'time', field: 'created', op: 'within', days: 7 },
      { kind: 'not', child: { kind: 'any', children: [{ kind: 'text', text: 'draft' }] } },
    ],
  },
  limit: 50,
}

describe('a stored search', () => {
  it('runs when every clause is whole, and with none', () => {
    expect(searchQueryProblem(EVERY_KIND)).toBeNull()
    expect(searchQueryProblem({ filter: null })).toBeNull()
    // A field it doesn't know is left alone, and a field clause with no values runs.
    expect(searchQueryProblem({ filter: { kind: 'text', text: 'x', later: 1 } })).toBeNull()
    expect(searchQueryProblem({ filter: { kind: 'property', key: 'Due', op: 'exists' } })).toBeNull()
  })

  it('names the clause a hand edit left without its relation', () => {
    const query = {
      filter: {
        kind: 'all',
        children: [
          { kind: 'tag', tags: ['task'] },
          { kind: 'relation', target: 'x' },
        ],
      },
    }
    expect(searchQueryProblem(query)).toBe('filter.children[1].relation is missing or wrong')
  })

  it('names a kind it has no clause for, a value of the wrong sort, and a list that is none', () => {
    expect(searchQueryProblem({ filter: { kind: 'colour' } })).toBe("filter.kind is no clause's kind")
    expect(searchQueryProblem({ filter: { kind: 'task', state: 'started' } })).toBe('filter.state is missing or wrong')
    expect(searchQueryProblem({ filter: { kind: 'property', op: 'eq', values: [{ raw: 3 }] } })).toBe('filter.values is missing or wrong')
    expect(searchQueryProblem({ filter: { kind: 'not', child: null } })).toBe('filter.child is no clause')
    expect(searchQueryProblem({ filter: { kind: 'any', children: {} } })).toBe('filter.children is no list')
  })

  it('is an object, with a number for its limit', () => {
    expect(searchQueryProblem([])).toBe('the search is no object')
    expect(searchQueryProblem({ filter: null, limit: 'all' })).toBe('limit is no number')
  })
})
