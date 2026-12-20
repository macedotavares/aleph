import { describe, expect, it } from 'vitest'
import { definitionNamed, rowCanBeValue, typedFieldPrefix, type FieldKey } from './field-prefix.js'

function key(text: string, over: Partial<FieldKey> = {}): FieldKey {
  const caret = text.indexOf('|')
  const visible = text.replace('|', '')
  return { visible, caret, canonical: () => visible, inputType: 'insertText', data: ':', ...over }
}

describe('typedFieldPrefix', () => {
  it('reads the name and an empty rest from `name::` typed at the end', () => {
    expect(typedFieldPrefix(key('Status::|'))).toEqual({ name: 'Status', rest: '', typed: 'Status::' })
  })

  it('takes the text after `::` as the first value, trimmed', () => {
    expect(typedFieldPrefix(key('Start date::| next week'))).toEqual({ name: 'Start date', rest: 'next week', typed: 'Start date:: next week' })
  })

  it('keeps a link in the rest as stored', () => {
    const k = key('Author::| Ana', { canonical: () => 'Author:: [[id:abc][Ana]]' })
    expect(typedFieldPrefix(k)?.rest).toBe('[[id:abc][Ana]]')
  })

  it('stays text for a paste, a single colon and a `::` with nothing before it', () => {
    expect(typedFieldPrefix(key('Status::|', { inputType: 'insertFromPaste' }))).toBeNull()
    expect(typedFieldPrefix(key('Status:|'))).toBeNull()
    expect(typedFieldPrefix(key('::|'))).toBeNull()
    expect(typedFieldPrefix(key('  ::|'))).toBeNull()
  })

  it('stays text when the name holds a colon, a link or runs over 64 characters', () => {
    expect(typedFieldPrefix(key('At 10:30 Status::|'))).toBeNull()
    expect(typedFieldPrefix(key('Ana::|', { canonical: () => '[[id:abc][Ana]]::' }))).toBeNull()
    expect(typedFieldPrefix(key(`${'a'.repeat(65)}::|`))).toBeNull()
    expect(typedFieldPrefix(key(`${'a'.repeat(64)}::|`))?.name).toHaveLength(64)
  })
})

describe('rowCanBeValue', () => {
  it('takes Text, Number and node values, not dates, checkboxes or fixed options', () => {
    expect(rowCanBeValue({ type: 'free', valuesMode: 'freeform' })).toBe(true)
    expect(rowCanBeValue({ type: 'number', valuesMode: 'freeform' })).toBe(true)
    expect(rowCanBeValue({ type: 'free', valuesMode: 'nodes' })).toBe(true)
    expect(rowCanBeValue({ type: 'free', valuesMode: 'fixed' })).toBe(false)
    expect(rowCanBeValue({ type: 'date', valuesMode: 'freeform' })).toBe(false)
    expect(rowCanBeValue({ type: 'boolean', valuesMode: 'freeform' })).toBe(false)
  })
})

describe('definitionNamed', () => {
  it('finds a definition by name, letter case aside', () => {
    const defs = [{ name: 'Status' }, { name: 'Start date' }]
    expect(definitionNamed(defs, 'status')).toBe(defs[0])
    expect(definitionNamed(defs, 'START DATE')).toBe(defs[1])
    expect(definitionNamed(defs, 'Rating')).toBeUndefined()
  })
})
