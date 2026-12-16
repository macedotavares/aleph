import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SEARCH_LIMIT,
  emptySearchQuery,
  holdsMeaningClause,
  holdsThisDay,
  isThisNode,
  keptByRetest,
  meaningTexts,
  meaningUnderNot,
  readsClock,
  resolveThisDay,
  resolveThisNodes,
  tagFilterParts,
  THIS_DAY,
  THIS_NODE,
  THIS_NODE_LABELS,
  THIS_PARENT,
  type FilterNode,
} from './search.js'

const meaning: FilterNode = { kind: 'meaning', text: '  quiet evenings  ' }
const text: FilterNode = { kind: 'text', text: 'ana' }
const withinWeek: FilterNode = { kind: 'time', field: 'created', op: 'within', days: 7 }
const onToday: FilterNode = { kind: 'time', field: 'edited', op: 'on', date: 'today' }
const onDay: FilterNode = { kind: 'time', field: 'edited', op: 'on', date: '2026-10-12' }
const dateNow: FilterNode = { kind: 'property', key: 'due', op: 'lte', values: [{ type: 'date', raw: '', dateConstant: 'now' }] }
const dateFixed: FilterNode = { kind: 'property', key: 'due', op: 'lte', values: [{ type: 'date', raw: '2026-10-12' }] }

describe('the words of a search that a query’s tree is asked', () => {
  it('names the texts its meaning clauses ask for, trimmed, through every kind of group', () => {
    expect(meaningTexts(meaning)).toEqual(['quiet evenings'])
    expect(meaningTexts({ kind: 'meaning', text: '   ' })).toEqual([])
    expect(meaningTexts({ kind: 'all', children: [text, meaning, { kind: 'any', children: [{ kind: 'meaning', text: 'sea' }] }] })).toEqual([
      'quiet evenings',
      'sea',
    ])
    expect(meaningTexts({ kind: 'not', child: meaning })).toEqual(['quiet evenings'])
    expect(meaningTexts(text)).toEqual([])
  })

  it('finds a meaning clause anywhere in the tree', () => {
    expect(holdsMeaningClause(meaning)).toBe(true)
    expect(holdsMeaningClause({ kind: 'all', children: [text, { kind: 'any', children: [meaning] }] })).toBe(true)
    expect(holdsMeaningClause({ kind: 'not', child: meaning })).toBe(true)
    expect(holdsMeaningClause({ kind: 'all', children: [text] })).toBe(false)
    expect(holdsMeaningClause(text)).toBe(false)
  })

  it('finds a meaning clause under a not, which no query may hold', () => {
    expect(meaningUnderNot({ kind: 'not', child: meaning })).toBe(true)
    expect(meaningUnderNot({ kind: 'all', children: [text, { kind: 'not', child: { kind: 'any', children: [meaning] } }] })).toBe(true)
    expect(meaningUnderNot({ kind: 'any', children: [meaning, text] })).toBe(false)
    expect(meaningUnderNot({ kind: 'not', child: text })).toBe(false)
    expect(meaningUnderNot(text)).toBe(false)
  })

  it('reads the clock for a time within N days or on today, and a date against now or today', () => {
    expect(readsClock(withinWeek)).toBe(true)
    expect(readsClock(onToday)).toBe(true)
    expect(readsClock(onDay)).toBe(false)
    expect(readsClock(dateNow)).toBe(true)
    expect(readsClock(dateFixed)).toBe(false)
    expect(readsClock({ kind: 'all', children: [text, { kind: 'not', child: withinWeek }] })).toBe(true)
    expect(readsClock({ kind: 'any', children: [text, onDay] })).toBe(false)
    expect(readsClock(text)).toBe(false)
  })

  it('is kept by a re-test of the blocks a write changes unless it reads the clock', () => {
    expect(keptByRetest(text)).toBe(true)
    expect(keptByRetest(meaning)).toBe(true)
    expect(keptByRetest({ kind: 'relation', relation: 'child-of', target: 'x' })).toBe(true)
    expect(keptByRetest(onDay)).toBe(true)
    expect(keptByRetest(onToday)).toBe(false)
    expect(keptByRetest(withinWeek)).toBe(false)
    expect(keptByRetest(dateFixed)).toBe(true)
    expect(keptByRetest(dateNow)).toBe(false)
    expect(keptByRetest({ kind: 'all', children: [text, onToday] })).toBe(false)
    expect(keptByRetest({ kind: 'any', children: [text, onDay] })).toBe(true)
    expect(keptByRetest({ kind: 'not', child: withinWeek })).toBe(false)
  })
})

describe('the node a search names as this one', () => {
  const resolve = (which: typeof THIS_NODE | typeof THIS_PARENT) => (which === THIS_NODE ? 'block-1' : null)

  it('knows its two names, each with its label', () => {
    expect(isThisNode(THIS_NODE)).toBe(true)
    expect(isThisNode(THIS_PARENT)).toBe(true)
    expect(isThisNode('block-1')).toBe(false)
    expect(isThisNode(null)).toBe(false)
    expect(isThisNode(undefined)).toBe(false)
    expect(THIS_NODE_LABELS[THIS_NODE]).toBe('This node')
    expect(THIS_NODE_LABELS[THIS_PARENT]).toBe('This node’s parent')
  })

  it('names each by its block in a relation, a property’s values and any group around them, and by the missing id where there is none', () => {
    const tree: FilterNode = {
      kind: 'all',
      children: [
        { kind: 'relation', relation: 'child-of', target: THIS_NODE },
        { kind: 'not', child: { kind: 'relation', relation: 'links-to', target: THIS_PARENT } },
        { kind: 'any', children: [{ kind: 'relation', relation: 'links-to', target: 'other' }, text] },
        {
          kind: 'property',
          key: 'owner',
          op: 'eq',
          values: [
            { type: 'free', raw: 'x', refBlockId: THIS_NODE },
            { type: 'free', raw: 'y', refBlockId: 'kept' },
            { type: 'free', raw: 'z', refBlockId: THIS_PARENT },
          ],
        },
        { kind: 'property', key: 'size', op: 'eq', values: [{ type: 'number', raw: '3' }] },
      ],
    }
    const out = resolveThisNodes(tree, resolve, 'missing')
    expect(out).toEqual({
      kind: 'all',
      children: [
        { kind: 'relation', relation: 'child-of', target: 'block-1' },
        { kind: 'not', child: { kind: 'relation', relation: 'links-to', target: 'missing' } },
        { kind: 'any', children: [{ kind: 'relation', relation: 'links-to', target: 'other' }, text] },
        {
          kind: 'property',
          key: 'owner',
          op: 'eq',
          values: [
            { type: 'free', raw: 'x', refBlockId: 'block-1' },
            { type: 'free', raw: 'y', refBlockId: 'kept' },
            { type: 'free', raw: 'z', refBlockId: 'missing' },
          ],
        },
        { kind: 'property', key: 'size', op: 'eq', values: [{ type: 'number', raw: '3' }] },
      ],
    })
    // The tree it was given is left as it was.
    expect(JSON.stringify(tree)).toContain(THIS_PARENT)
  })

  it('leaves a clause with no relation or values as it is', () => {
    expect(resolveThisNodes(text, resolve, 'missing')).toBe(text)
  })
})

describe('a clause on the day the search sits on (#1587)', () => {
  const dueThisDay: FilterNode = { kind: 'property', key: 'due', op: 'eq', values: [{ type: 'date', raw: '', dateConstant: THIS_DAY }] }
  const createdThisDay: FilterNode = { kind: 'time', field: 'created', op: 'before', date: THIS_DAY }

  it('is found in a field clause, a time clause and under every kind of group', () => {
    expect(holdsThisDay(dueThisDay)).toBe(true)
    expect(holdsThisDay(createdThisDay)).toBe(true)
    expect(holdsThisDay({ kind: 'all', children: [text, { kind: 'not', child: dueThisDay }] })).toBe(true)
    expect(holdsThisDay({ kind: 'any', children: [text, { kind: 'all', children: [createdThisDay] }] })).toBe(true)
    expect(holdsThisDay({ kind: 'all', children: [text, dateNow, onToday, dateFixed] })).toBe(false)
  })

  it('names the day’s date in each clause, and with no day matches nothing there', () => {
    const tree: FilterNode = { kind: 'all', children: [text, dueThisDay, { kind: 'not', child: createdThisDay }, dateNow] }
    expect(resolveThisDay(tree, '2026-03-04')).toEqual({
      kind: 'all',
      children: [
        text,
        { kind: 'property', key: 'due', op: 'eq', values: [{ type: 'date', raw: '2026-03-04' }] },
        { kind: 'not', child: { kind: 'time', field: 'created', op: 'before', date: '2026-03-04' } },
        dateNow,
      ],
    })
    expect(resolveThisDay(tree, null)).toEqual({
      kind: 'all',
      children: [text, { kind: 'any', children: [] }, { kind: 'not', child: { kind: 'any', children: [] } }, dateNow],
    })
    // The tree it was given is left as it was.
    expect(JSON.stringify(tree)).toContain(THIS_DAY)
  })

  it('is kept by a re-test and reads no clock', () => {
    expect(keptByRetest(dueThisDay)).toBe(true)
    expect(keptByRetest(createdThisDay)).toBe(true)
    expect(readsClock(dueThisDay)).toBe(false)
    expect(readsClock(createdThisDay)).toBe(false)
  })
})

describe('a tag clause and an empty query', () => {
  it('reads a tag clause with no op as has-any, and with no tags as none', () => {
    expect(tagFilterParts({ kind: 'tag' })).toEqual({ op: 'has-any', tags: [] })
    expect(tagFilterParts({ kind: 'tag', op: 'has-all', tags: ['task', 'event'] })).toEqual({ op: 'has-all', tags: ['task', 'event'] })
  })

  it('has no filter, and the default limit is 200', () => {
    expect(emptySearchQuery()).toEqual({ filter: null })
    expect(DEFAULT_SEARCH_LIMIT).toBe(200)
  })
})
