import { describe, expect, it } from 'vitest'
import { definitionRows, tagTextRows } from './definition-rows.js'

const row = (id: string, kind: string | null = null) => ({ id, block: { kind } })
const ids = (rows: ReadonlyArray<{ id: string }>) => rows.map((r) => r.id)

// A field's search, its Options, and a row of the user's own under it.
const search = row('search', 'search')
const options = row('options', 'options')
const note = row('note')
const rows = [note, options, search]

describe('where a field\'s own rows show (one-field-type-for-writing.md, section 7)', () => {
  it('draws the search under Values while Values is Nodes, and the rest below', () => {
    const at = definitionRows('nodes', null, rows, true)
    expect(ids(at.values)).toEqual(['search'])
    expect(ids(at.listed)).toEqual(['note'])
  })

  it('draws the Options under Values while Values is Fixed options, and hides the search', () => {
    const at = definitionRows('fixed', null, rows, true)
    expect(ids(at.values)).toEqual(['options'])
    expect(ids(at.listed)).toEqual(['note'])
  })

  it('hides the search and the Options while Values is Freeform', () => {
    const at = definitionRows('freeform', null, rows, true)
    expect(ids(at.values)).toEqual([])
    expect(ids(at.listed)).toEqual(['note'])
  })

  it('hides the Options while Values is Nodes, beside the search drawn under it', () => {
    const at = definitionRows('nodes', null, [options, search], true)
    expect(ids(at.values)).toEqual(['search'])
    expect(ids(at.listed)).toEqual([])
  })

  it('without the settings drawn, nests nothing and still hides each off its own choice', () => {
    expect(ids(definitionRows('nodes', null, rows, false).listed)).toEqual(['note', 'search'])
    expect(ids(definitionRows('fixed', null, rows, false).listed)).toEqual(['note', 'options'])
    expect(ids(definitionRows('freeform', null, rows, false).listed)).toEqual(['note'])
  })

  it('leaves a row that is no definition as it is, the same list', () => {
    const at = definitionRows(null, null, rows, true)
    expect(at.values).toEqual([])
    expect(at.listed).toBe(rows)
  })

  it('hands back the same list when nothing moves, so a memoized row keeps it', () => {
    const plain = [note]
    expect(definitionRows('freeform', null, plain, true).listed).toBe(plain)
  })

  it('says which setting the rows it draws sit under', () => {
    expect(definitionRows('nodes', null, rows, true).under).toBe('values')
    expect(definitionRows('freeform', null, rows, true).under).toBeNull()
  })
})

// The property's formula (FX4, docs/plans/fx4-formulas-in-fields.md 2.5).
describe('where a property\'s formula shows', () => {
  const formula = row('formula', 'formula')
  const later = row('later', 'formula')
  const withFormula = [note, formula, options, search, later]

  it('draws the first formula child under Set by while Set by is Formula, and hides Values\' rows', () => {
    const at = definitionRows('nodes', 'formula', withFormula, true)
    expect(ids(at.values)).toEqual(['formula'])
    expect(at.under).toBe('set-by')
    // A later formula child is an ordinary row.
    expect(ids(at.listed)).toEqual(['note', 'later'])
  })

  it('keeps it hidden while Set by is anything else, a later one listed', () => {
    for (const setBy of [null, 'created'] as const) {
      const at = definitionRows('fixed', setBy, withFormula, true)
      expect(ids(at.values)).toEqual(['options'])
      expect(at.under).toBe('values')
      expect(ids(at.listed)).toEqual(['note', 'later'])
    }
  })

  it('without the settings drawn, lists it among the children while Set by is Formula', () => {
    expect(ids(definitionRows('nodes', 'formula', withFormula, false).listed)).toEqual(['note', 'formula', 'later'])
    expect(ids(definitionRows('nodes', null, withFormula, false).listed)).toEqual(['note', 'search', 'later'])
  })

  it('draws nothing under Set by when Formula has no formula yet', () => {
    const at = definitionRows('freeform', 'formula', [note], true)
    expect(at.values).toEqual([])
    expect(at.under).toBeNull()
  })
})

describe('where a tag’s formula that builds its rows’ text shows (backlog #31)', () => {
  const fields = row('fields', 'fields')
  const formula = row('formula', 'formula')
  const later = row('later', 'formula')
  const tagRows = [fields, formula, later]

  it('draws its first formula row under Text while Text is Formula, a later one among the rows', () => {
    const at = tagTextRows(true, tagRows, true)
    expect(ids(at.values)).toEqual(['formula'])
    expect(at.under).toBe('text')
    expect(ids(at.listed)).toEqual(['fields', 'later'])
  })

  it('hides it, kept, while Text is Typed', () => {
    const at = tagTextRows(false, tagRows, true)
    expect(ids(at.values)).toEqual([])
    expect(at.under).toBeNull()
    expect(ids(at.listed)).toEqual(['fields', 'later'])
  })

  it('leaves it among the rows where no settings are drawn, and hands back the same list', () => {
    expect(tagTextRows(true, tagRows, false).listed).toBe(tagRows)
    expect(tagTextRows(true, [fields], true).listed).toEqual([fields])
  })
})
