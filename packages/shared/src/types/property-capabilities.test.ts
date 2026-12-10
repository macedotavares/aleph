import { describe, expect, it } from 'vitest'
import type { PrimitiveType } from './block.js'
import {
  capabilitiesFor,
  effectiveValuesMode,
  keepsOnlyAPick,
  nodesApply,
  optionsApply,
  picksNodes,
  PROPERTY_TYPE_CAPABILITIES,
  readValuesMode,
  relationsApply,
  suggestionsApply,
  takesFormula,
} from './property-capabilities.js'

const TYPES: PrimitiveType[] = ['free', 'number', 'boolean', 'date']

describe('what each field type allows', () => {
  it('lets Free and Number carry options and suggestions, and Free alone take only nodes', () => {
    expect(PROPERTY_TYPE_CAPABILITIES.free).toEqual({ options: true, suggestions: true, nodes: true })
    expect(PROPERTY_TYPE_CAPABILITIES.number).toEqual({ options: true, suggestions: true, nodes: false })
    expect(PROPERTY_TYPE_CAPABILITIES.boolean).toEqual({ options: false, suggestions: false, nodes: false })
    expect(PROPERTY_TYPE_CAPABILITIES.date).toEqual({ options: false, suggestions: false, nodes: false })
  })

  it('reads a type no one knows, or none, as Free', () => {
    expect(capabilitiesFor(undefined)).toBe(PROPERTY_TYPE_CAPABILITIES.free)
    expect(capabilitiesFor('mystery' as PrimitiveType)).toBe(PROPERTY_TYPE_CAPABILITIES.free)
    expect(optionsApply(undefined)).toBe(true)
    expect(nodesApply(undefined)).toBe(true)
  })

  it('answers each switch from its column', () => {
    for (const type of TYPES) {
      expect(optionsApply(type)).toBe(PROPERTY_TYPE_CAPABILITIES[type].options)
      expect(nodesApply(type)).toBe(PROPERTY_TYPE_CAPABILITIES[type].nodes)
      expect(suggestionsApply(type)).toBe(PROPERTY_TYPE_CAPABILITIES[type].suggestions)
    }
  })

  it('reads a Values word this build does not know as freeform', () => {
    expect(readValuesMode('fixed')).toBe('fixed')
    expect(readValuesMode('nodes')).toBe('nodes')
    expect(readValuesMode('freeform')).toBe('freeform')
    expect(readValuesMode('sorted')).toBe('freeform')
    expect(readValuesMode(null)).toBe('freeform')
    expect(readValuesMode(undefined)).toBe('freeform')
  })

  it('keeps the stored Values choice and binds it only on a type it applies to', () => {
    expect(effectiveValuesMode('free', 'fixed')).toBe('fixed')
    expect(effectiveValuesMode('number', 'fixed')).toBe('fixed')
    expect(effectiveValuesMode('date', 'fixed')).toBe('freeform')
    expect(effectiveValuesMode('free', 'nodes')).toBe('nodes')
    expect(effectiveValuesMode('number', 'nodes')).toBe('freeform')
    expect(effectiveValuesMode('free', undefined)).toBe('freeform')
    expect(picksNodes('free', 'nodes')).toBe(true)
    expect(picksNodes('free', 'fixed')).toBe(false)
    expect(picksNodes('boolean', 'nodes')).toBe(false)
  })

  it('offers saved suggestions on a type that takes them unless its cells take only nodes', () => {
    expect(suggestionsApply('free', 'freeform')).toBe(true)
    expect(suggestionsApply('free', 'fixed')).toBe(true)
    expect(suggestionsApply('free', 'nodes')).toBe(false)
    expect(suggestionsApply('boolean', 'freeform')).toBe(false)
  })

  it('lists what points at a value on Free and on fixed options, and keeps only a pick on fixed and nodes', () => {
    expect(relationsApply('free', 'freeform')).toBe(true)
    expect(relationsApply('number', 'fixed')).toBe(true)
    expect(relationsApply('number', 'freeform')).toBe(false)
    expect(relationsApply('date', 'fixed')).toBe(false)
    expect(keepsOnlyAPick('free', 'fixed')).toBe(true)
    expect(keepsOnlyAPick('free', 'nodes')).toBe(true)
    expect(keepsOnlyAPick('free', 'freeform')).toBe(false)
    expect(keepsOnlyAPick('date', 'fixed')).toBe(false)
  })

  it('takes a formula value on Free and Number with freeform values only (FX4)', () => {
    expect(takesFormula('free', 'freeform')).toBe(true)
    expect(takesFormula('number', 'freeform')).toBe(true)
    expect(takesFormula('number', undefined)).toBe(true)
    expect(takesFormula('free', 'fixed')).toBe(false)
    expect(takesFormula('free', 'nodes')).toBe(false)
    expect(takesFormula('number', 'fixed')).toBe(false)
    expect(takesFormula('date', 'freeform')).toBe(false)
    expect(takesFormula('boolean', 'freeform')).toBe(false)
    expect(takesFormula(undefined, 'freeform')).toBe(false)
  })
})
