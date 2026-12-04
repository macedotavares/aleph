import { describe, expect, it } from 'vitest'
import type { SearchQuery } from './search.js'
import {
  FILTER_HIDE_DONE,
  formatViewGroup,
  formatViewShow,
  formatViewSort,
  formatViewWhere,
  isNoView,
  NO_VIEW,
  parseViewFilter,
  parseViewGroup,
  parseViewShow,
  parseViewSort,
  parseViewWhere,
  shownFieldIds,
  withShowSettled,
} from './view.js'

describe('a view’s drawer words', () => {
  it('write a sort as its key and direction, and a field’s sort by its drawer key', () => {
    expect(formatViewSort({ by: 'text', propertyId: null, desc: false }, null)).toBe('text')
    expect(formatViewSort({ by: 'edited', propertyId: null, desc: true }, null)).toBe('edited desc')
    expect(formatViewSort({ by: 'field', propertyId: 'p', desc: true }, 'rating')).toBe('field rating desc')
    expect(formatViewSort({ by: 'field', propertyId: 'p', desc: false }, 'rating')).toBe('field rating')
    // A field with no drawer key has no words.
    expect(formatViewSort({ by: 'field', propertyId: 'p', desc: false }, null)).toBeNull()
  })

  it('read a sort back, in either case, with asc or desc or neither', () => {
    expect(parseViewSort('created')).toEqual({ by: 'created', fieldKey: null, desc: false })
    expect(parseViewSort('  Created   DESC ')).toEqual({ by: 'created', fieldKey: null, desc: true })
    expect(parseViewSort('text asc')).toEqual({ by: 'text', fieldKey: null, desc: false })
    expect(parseViewSort('field rating desc')).toEqual({ by: 'field', fieldKey: 'rating', desc: true })
    expect(parseViewSort('FIELD rating')).toEqual({ by: 'field', fieldKey: 'rating', desc: false })
  })

  it('read no sort from words that are none', () => {
    expect(parseViewSort('')).toBeNull()
    expect(parseViewSort('size')).toBeNull()
    expect(parseViewSort('field')).toBeNull()
    expect(parseViewSort('field a b')).toBeNull()
    expect(parseViewSort('text created')).toBeNull()
    expect(parseViewSort('desc')).toBeNull()
  })

  it('write and read a group by its field’s drawer key', () => {
    expect(formatViewGroup('status')).toBe('field status')
    expect(parseViewGroup('field status')).toBe('status')
    expect(parseViewGroup(' Field   status ')).toBe('status')
    expect(parseViewGroup('status')).toBeNull()
    expect(parseViewGroup('field')).toBeNull()
    expect(parseViewGroup('tag status')).toBeNull()
  })

  it('read the one filter there is', () => {
    expect(FILTER_HIDE_DONE).toBe('hide-done')
    expect(parseViewFilter('hide-done')).toBe(true)
    expect(parseViewFilter(' HIDE-DONE ')).toBe(true)
    expect(parseViewFilter('hide-done other')).toBe(true)
    expect(parseViewFilter('')).toBe(false)
    expect(parseViewFilter('hide-todo')).toBe(false)
  })

  it('write a filter’s query as JSON, and none for a query that filters nothing', () => {
    const query: SearchQuery = { filter: { kind: 'text', text: 'ana' } }
    expect(formatViewWhere(query)).toBe(JSON.stringify(query))
    expect(formatViewWhere(null)).toBeNull()
    expect(formatViewWhere(undefined)).toBeNull()
    expect(formatViewWhere({ filter: null })).toBeNull()
    expect(formatViewWhere({ filter: { kind: 'all', children: [] } })).toBeNull()
    expect(formatViewWhere({ filter: { kind: 'any', children: [] } })).toBeNull()
    expect(formatViewWhere({ filter: { kind: 'all', children: [{ kind: 'task', state: 'done' }] } })).not.toBeNull()
  })

  it('read a filter’s query back, and none from text that is not one', () => {
    const query: SearchQuery = { filter: { kind: 'task', state: 'todo' } }
    expect(parseViewWhere(JSON.stringify(query))).toEqual(query)
    expect(parseViewWhere(null)).toBeNull()
    expect(parseViewWhere(undefined)).toBeNull()
    expect(parseViewWhere('  ')).toBeNull()
    expect(parseViewWhere('{not json')).toBeNull()
    expect(parseViewWhere('"text"')).toBeNull()
    expect(parseViewWhere('null')).toBeNull()
    expect(parseViewWhere('{"other":1}')).toBeNull()
  })

  it('write what rows show as the path, then each field, or none', () => {
    expect(formatViewShow(true, ['status', 'rating'])).toBe('path, field status, field rating')
    expect(formatViewShow(false, ['status'])).toBe('field status')
    expect(formatViewShow(true, [])).toBe('path')
    expect(formatViewShow(false, [])).toBe('none')
  })

  it('read what rows show back, once for each field and in order, passing over words that are none', () => {
    expect(parseViewShow('path, field status, field rating')).toEqual({ path: true, fieldKeys: ['status', 'rating'] })
    expect(parseViewShow('Field status,FIELD status, field rating')).toEqual({ path: false, fieldKeys: ['status', 'rating'] })
    expect(parseViewShow('none')).toEqual({ path: false, fieldKeys: [] })
    expect(parseViewShow('')).toEqual({ path: false, fieldKeys: [] })
    expect(parseViewShow('path extra, field, field a b, tag x')).toEqual({ path: false, fieldKeys: [] })
  })
})

describe('the fields a view shows', () => {
  const byField = { by: 'field' as const, propertyId: 'rating', desc: false }

  it('are its own list, or the sort’s field when it has none', () => {
    expect(shownFieldIds({ sort: byField, showFields: ['status'] })).toEqual(['status'])
    expect(shownFieldIds({ sort: byField, showFields: [] })).toEqual([])
    expect(shownFieldIds({ sort: byField, showFields: null })).toEqual(['rating'])
    expect(shownFieldIds({ sort: { by: 'text', propertyId: null, desc: false }, showFields: null })).toEqual([])
    expect(shownFieldIds({ sort: { by: 'field', propertyId: null, desc: false }, showFields: null })).toEqual([])
    expect(shownFieldIds({ sort: null, showFields: null })).toEqual([])
  })

  it('keep a list equal to the default as the default', () => {
    expect(withShowSettled({ sort: byField, showFields: ['rating'] }).showFields).toBeNull()
    expect(withShowSettled({ sort: null, showFields: [] }).showFields).toBeNull()
    expect(withShowSettled({ sort: byField, showFields: ['status'] }).showFields).toEqual(['status'])
    expect(withShowSettled({ sort: byField, showFields: ['rating', 'status'] }).showFields).toEqual(['rating', 'status'])
    expect(withShowSettled({ sort: byField, showFields: null }).showFields).toBeNull()
  })
})

describe('a list with no view', () => {
  it('is one with nothing set, an empty list of shown fields included', () => {
    expect(isNoView(null)).toBe(true)
    expect(isNoView(undefined)).toBe(true)
    expect(isNoView(NO_VIEW)).toBe(true)
    expect(isNoView({ ...NO_VIEW, showFields: [] })).toBe(true)
  })

  it('is not one once anything is set', () => {
    expect(isNoView({ ...NO_VIEW, sort: { by: 'text', propertyId: null, desc: false } })).toBe(false)
    expect(isNoView({ ...NO_VIEW, groupPropertyId: 'p' })).toBe(false)
    expect(isNoView({ ...NO_VIEW, hideDone: true })).toBe(false)
    expect(isNoView({ ...NO_VIEW, showPath: true })).toBe(false)
    expect(isNoView({ ...NO_VIEW, showFields: ['p'] })).toBe(false)
    expect(isNoView({ ...NO_VIEW, where: { filter: null } })).toBe(false)
  })
})
