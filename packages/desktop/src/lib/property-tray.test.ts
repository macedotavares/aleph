import { describe, expect, it } from 'vitest'
import type { BlockProperty, FieldSetBy, PropertyValue } from '@aleph/shared'
import { fieldHasValue, fieldPlace, type HolderTimes } from './property-tray.js'

const value: PropertyValue = { id: 'v1', propertyId: 'f', value: 'Ada', refBlockId: null, position: 0, createdAt: 0, updatedAt: 0 }

/** A tag's field on a node, empty and optional unless told otherwise. */
function field(over: Partial<BlockProperty> = {}): BlockProperty {
  return {
    id: 'f',
    blockId: 'b',
    propertyId: 'def',
    key: 'detail',
    propertyType: 'free',
    propertyMulti: false,
    propertyValuesMode: 'freeform',
    propertySuggestSaved: false,
    propertySourceTag: null,
    propertyHasSource: false,
    propertySetBy: null,
    propertyDateShow: 'both',
    isRequired: false,
    source: 'tag',
    fromTag: 'order',
    values: [],
    createdAt: 0,
    updatedAt: 0,
    ...over,
  }
}

const open: HolderTimes = { createdAt: 1_000, updatedAt: 2_000, closedAt: null }
const ticked: HolderTimes = { ...open, closedAt: 3_000 }

/** Where the field shows on a node with these times, opened or not. */
const place = (p: BlockProperty, holder: HolderTimes | null = open, opened = false) => fieldPlace(p, fieldHasValue(p, holder), opened)

const setBy = (by: FieldSetBy, over: Partial<BlockProperty> = {}) => field({ propertyType: 'date', propertySetBy: by, ...over })

describe("where a field shows in a node's Properties (backlog #1558)", () => {
  it("puts a tag's required field in the table, empty", () => {
    expect(place(field({ isRequired: true }))).toBe('table')
  })

  it("leaves a tag's optional field in the tray while it is empty, whatever its type", () => {
    expect(place(field())).toBe('tray')
    expect(place(field({ propertyType: 'boolean' }))).toBe('tray')
  })

  it('puts an optional field in the table once it has a value, or once opened', () => {
    expect(place(field({ values: [value] }))).toBe('table')
    expect(place(field(), open, true)).toBe('table')
  })

  it('leaves an optional field set by Task done out of the table while its task is open', () => {
    expect(place(setBy('done'))).toBe('none')
    expect(place(setBy('done'), null)).toBe('none')
  })

  it('shows a field set by Task done once the task is ticked, and keeps it opened after an untick', () => {
    expect(place(setBy('done'), ticked)).toBe('table')
    expect(place(setBy('done'), open, true)).toBe('table')
  })

  it('shows a field set by Block created, Last edited or a formula, which always has a value', () => {
    expect(place(setBy('created'))).toBe('table')
    expect(place(setBy('edited'))).toBe('table')
    expect(place(setBy('formula'), null)).toBe('table')
  })

  it('reads a field set by a variable by the variable, past any value stored before', () => {
    expect(place(setBy('done', { values: [value] }))).toBe('none')
  })

  it('keeps a field × took off in the tray, and an ad hoc key in the table', () => {
    expect(place(field({ hidden: true, isRequired: true }))).toBe('tray')
    expect(place(field({ source: 'adhoc', propertyId: null }))).toBe('table')
  })

  it('shows a field no tag gives any more only while it holds a value', () => {
    expect(place(field({ source: 'trashed', values: [value] }))).toBe('table')
    expect(place(field({ source: 'trashed' }), open, true)).toBe('none')
  })
})
