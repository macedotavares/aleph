// A row's capabilities are stated, never inherited from one boolean.
//
// `informational` fanned out into eight suppressions inside `OutlineItem`,
// so a surface that wanted seven of them had no way to say so. The one
// that mattered: `TagSchemaList` is where a tag's fields are configured
// and its own comment said the rows carry the type and multi editors —
// while the boolean stripped them.

import { describe, expect, it } from 'vitest'
import type { BlockRole } from '@aleph/shared'
import { defaultsFor, listingRow, type Decoration } from './decoration.js'

const ROLES: BlockRole[] = [
  { role: 'regular' },
  { role: 'search' },
  { role: 'property-definition' },
  { role: 'calendar', depth: 'day' },
  { role: 'date-value' },
  { role: 'anchor', anchor: 'library' },
]

const CAPABILITIES = ['editors', 'structural', 'pillable', 'draggable'] as const

describe('row capabilities', () => {
  it('are all on by default, for every role', () => {
    // A row is fully capable until a surface says otherwise. The opposite
    // default would mean every new surface silently starts crippled.
    for (const role of ROLES) {
      const d = defaultsFor(role)
      for (const cap of CAPABILITIES) {
        expect(d[cap], `${role.role}.${cap}`).toBe(true)
      }
    }
  })

  it('listingRow turns off exactly the five a listing gives up', () => {
    expect(listingRow({ editors: false })).toEqual({
      motion: false,
      editors: false,
      structural: false,
      pillable: false,
      draggable: false,
    })
  })

  it('every caller must decide about editors', () => {
    // It was a silent default of false, and the surface that forgot to think
    // about it rendered a definition's children without its settings rows.
    // A required argument asks the question at the call site, which reaches
    // the surface nobody remembered to put in a test.
    expect(listingRow({ editors: true }).editors).toBe(true)
    expect(listingRow({ editors: false }).editors).toBe(false)
  })

  it('a listing can keep one capability without re-enabling the rest', () => {
    // The whole point: a configuration surface is a listing that still
    // shows the block's editors. `informational` could not express this.
    const d: Decoration = {
      ...defaultsFor({ role: 'property-definition' }),
      ...listingRow({ editors: true }),
    }
    expect(d.editors).toBe(true)
    expect(d.structural).toBe(false)
    expect(d.draggable).toBe(false)
    expect(d.pillable).toBe(false)
    expect(d.motion).toBe(false)
  })

  it('hands back a fresh object each call', () => {
    // Callers spread and override it; a shared object would let one
    // surface's override leak into every other listing in the app.
    const a = listingRow({ editors: false })
    a.editors = true
    expect(listingRow({ editors: false }).editors).toBe(false)
  })

  it('keeps the chip array and the chip capability separate', () => {
    // An empty array means "this role has no chips of its own"; false
    // means "this surface does not show them". Collapsing the two is how
    // the tag schema panel lost its editors without anyone noticing.
    const d = defaultsFor({ role: 'regular' })
    expect(d.trailingChips).toEqual([])
    expect(d.editors).toBe(true)
  })
})
