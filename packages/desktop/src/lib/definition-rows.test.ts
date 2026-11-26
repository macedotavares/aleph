import { describe, expect, it } from 'vitest'
import { definitionRows } from './definition-rows.js'

const row = (id: string, kind: string | null = null) => ({ id, block: { kind } })
const ids = (rows: ReadonlyArray<{ id: string }>) => rows.map((r) => r.id)

// A field's search, its Options, and a row of the user's own under it.
const search = row('search', 'search')
const options = row('options', 'options')
const note = row('note')
const rows = [note, options, search]

describe('where a field\'s own rows show (one-field-type-for-writing.md, section 7)', () => {
  it('draws the search under Values while Values is Nodes, and the rest below', () => {
    const at = definitionRows('nodes', rows, true)
    expect(ids(at.values)).toEqual(['search'])
    expect(ids(at.listed)).toEqual(['note'])
  })

  it('draws the Options under Values while Values is Fixed options, and hides the search', () => {
    const at = definitionRows('fixed', rows, true)
    expect(ids(at.values)).toEqual(['options'])
    expect(ids(at.listed)).toEqual(['note'])
  })

  it('hides the search and the Options while Values is Freeform', () => {
    const at = definitionRows('freeform', rows, true)
    expect(ids(at.values)).toEqual([])
    expect(ids(at.listed)).toEqual(['note'])
  })

  it('hides the Options while Values is Nodes, beside the search drawn under it', () => {
    const at = definitionRows('nodes', [options, search], true)
    expect(ids(at.values)).toEqual(['search'])
    expect(ids(at.listed)).toEqual([])
  })

  it('without the settings drawn, nests nothing and still hides each off its own choice', () => {
    expect(ids(definitionRows('nodes', rows, false).listed)).toEqual(['note', 'search'])
    expect(ids(definitionRows('fixed', rows, false).listed)).toEqual(['note', 'options'])
    expect(ids(definitionRows('freeform', rows, false).listed)).toEqual(['note'])
  })

  it('leaves a row that is no definition as it is, the same list', () => {
    const at = definitionRows(null, rows, true)
    expect(at.values).toEqual([])
    expect(at.listed).toBe(rows)
  })

  it('hands back the same list when nothing moves, so a memoized row keeps it', () => {
    const plain = [note]
    expect(definitionRows('freeform', plain, true).listed).toBe(plain)
  })
})
