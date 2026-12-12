// The values the rows' toolbar offers for a property (backlog #112, part 3):
// Yes and No for a Boolean, the date the words read as for a Date, and how a
// value the rows hold reads beside its property.

import { describe, expect, it } from 'vitest'
import { fieldValueItems, fieldValueLabel } from './field-value-items.js'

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

describe('a held value beside its property', () => {
  it('reads as Yes or No, a day, or its text', () => {
    expect(fieldValueLabel(flag, 'true')).toBe('Yes')
    expect(fieldValueLabel(flag, 'false')).toBe('No')
    expect(fieldValueLabel(due, '2026-12-20')).toMatch(/20 December/u)
    expect(fieldValueLabel({ type: 'free' }, 'sea')).toBe('sea')
  })
})
