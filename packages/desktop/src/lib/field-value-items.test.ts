// The values the rows' toolbar offers for a property (backlog #112, part 3):
// Yes and No for a Boolean, the date the words read as for a Date, and how a
// value the rows hold reads beside its property.

import { describe, expect, it, vi } from 'vitest'
import { fieldValueItems, fieldValueLabel } from './field-value-items.js'

const node = (id: string, content: string) => ({ block: { id, content }, ancestors: [] })

vi.mock('./property-options.js', () => ({
  resolveOptions: (propertyId: string) => Promise.resolve(propertyId === 'o' ? [{ block: node('n1', 'Autumn') }, { block: node('n2', 'Winter') }] : []),
}))
vi.mock('./property-value-entries.js', () => ({ loadPropertyValueEntries: () => Promise.resolve([{ text: 'Spring' }]) }))
vi.mock('../services/local-data-service.js', () => ({
  localDataService: { searchBlocks: (q: string) => Promise.resolve([node('n3', `${q}nora`)]) },
}))

const flag = { propertyId: 'p', type: 'boolean', valuesMode: 'freeform' } as const
const due = { propertyId: 'd', type: 'date', valuesMode: 'freeform' } as const

describe('the values offered', () => {
  it('are Yes and No for a Boolean, narrowed by what is typed', async () => {
    expect((await fieldValueItems(flag, '')).map((i) => [i.label, i.value])).toEqual([
      ['Yes', 'true'],
      ['No', 'false'],
    ])
    expect((await fieldValueItems(flag, 'n')).map((i) => i.value)).toEqual(['false'])
  })

  it('are the day the words name for a Date, today with nothing typed, and none for words that name no day', async () => {
    const [typed] = await fieldValueItems(due, '2026-12-20')
    expect(typed).toMatchObject({ value: '2026-12-20', refBlockId: null })
    expect(await fieldValueItems(due, '')).toHaveLength(1)
    expect(await fieldValueItems(due, 'zzz')).toEqual([])
  })
})

describe('the values offered by kind', () => {
  it('offer only the typed text for a property not made yet', async () => {
    const made = { propertyId: null, type: 'free', valuesMode: 'freeform' } as const
    expect((await fieldValueItems(made, 'Au')).map((i) => [i.label, i.value, i.refBlockId])).toEqual([['“Au”', 'Au', null]])
    expect(await fieldValueItems(made, '')).toEqual([])
  })

  it('offer the options alone where the values are fixed', async () => {
    const fixed = { propertyId: 'o', type: 'free', valuesMode: 'fixed' } as const
    expect((await fieldValueItems(fixed, '')).map((i) => [i.value, i.refBlockId])).toEqual([
      ['Autumn', 'n1'],
      ['Winter', 'n2'],
    ])
    expect((await fieldValueItems(fixed, 'win')).map((i) => i.value)).toEqual(['Winter'])
  })

  it('find any node for a property of nodes with no source', async () => {
    const nodes = { propertyId: 'x', type: 'free', valuesMode: 'nodes' } as const
    expect((await fieldValueItems(nodes, 'Le')).map((i) => [i.value, i.refBlockId])).toEqual([['Lenora', 'n3']])
  })
})

describe('a held value beside its property', () => {
  it('reads as Yes or No, a day, or its text', () => {
    expect(fieldValueLabel(flag, 'true')).toBe('Yes')
    expect(fieldValueLabel(flag, 'false')).toBe('No')
    expect(fieldValueLabel(due, '2026-12-20')).toMatch(/20 December/u)
    expect(fieldValueLabel({ type: 'free' }, 'sea')).toBe('sea')
  })
})
