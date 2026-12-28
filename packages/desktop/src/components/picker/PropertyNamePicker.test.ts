// The one list of property names (docs/plans/properties-on-a-selection.md):
// the properties by name, those starting with what was typed first, less those
// left out, what the selected nodes hold first with nothing typed, then Create
// for a name no property has.

import { describe, expect, it } from 'vitest'
import type { PropertyDefinition } from '@aleph/shared'
import { fieldItems } from './PropertyNamePicker.js'

const def = (id: string, name: string) => ({ id, name }) as PropertyDefinition

const DEFS = [def('a', 'Rating'), def('b', 'Status'), def('c', 'Start date'), def('d', 'Ingredients')]

const HELD = new Map([
  ['b', 'Mixed · 2 of 5'],
  ['a', 'Empty'],
])

describe('fieldItems', () => {
  it('lists every property by name with nothing typed, and offers no Create', () => {
    expect(fieldItems(DEFS, '', new Set()).map((i) => i.id)).toEqual(['d', 'a', 'c', 'b'])
  })

  it('puts the names that start with the query first, and leaves out the node’s own', () => {
    expect(fieldItems(DEFS, 'st', new Set(['b'])).map((i) => i.label)).toEqual(['Start Date', '+ Create property “st”'])
  })

  it('puts what the rows hold first with nothing typed', () => {
    const items = fieldItems(DEFS, '', new Set(), HELD)
    expect(items.map((i) => i.id)).toEqual(['b', 'a', 'd', 'c'])
    // Only what is held carries an aside.
    expect(items.map((i) => i.content !== undefined)).toEqual([true, true, false, false])
  })

  it('keeps names that start with the query first, held or not', () => {
    expect(fieldItems(DEFS, 'r', new Set(), HELD).map((i) => i.id)).toEqual(['a', 'd', 'c', 'add-field:create:r'])
  })

  it('offers Create only for a name no property has', () => {
    expect(fieldItems(DEFS, 'status', new Set()).map((i) => i.label)).toEqual(['Status'])
    expect(fieldItems(DEFS, 'Servings', new Set()).map((i) => i.label)).toEqual(['+ Create property “Servings”'])
  })
})
