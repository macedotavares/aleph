// What sets a property's value (FX4, docs/plans/fx4-formulas-in-fields.md
// 2.4): a formula on every type, a system variable only on the types it
// fills, the user otherwise. Whatever sets it turns Multi off, and a field
// something sets is never the user's to fill, so no required prompt names it.

import { describe, expect, it } from 'vitest'
import { withIndex } from '../../../test-support/with-index.js'
import { getBlockProperties } from './block-properties.js'
import { fieldSetBy, getPropertyDefinition, updatePropertyDefinition } from './property-definitions.js'
import { getMissingRequiredProps } from './tag-schema.js'
import { serializeWorkspace } from '../org-sync/sync.js'

const FREE = '01a1f600-0000-7a00-a000-0000000000e1'
const NUMBER = '01a1f600-0000-7a00-a000-0000000000e2'
const DATE = '01a1f600-0000-7a00-a000-0000000000e3'
const YES_NO = '01a1f600-0000-7a00-a000-0000000000e4'
const CARRIER = '01a1f600-0000-7a00-a000-0000000000e5'

const definition = (id: string, name: string, type: string) => `*** ${name}
:PROPERTIES:
:ID: ${id}
:CREATED: [2026-11-24 Tue 10:00]
:TYPE: ${type}
:END:
`

/** Four properties, one of each type, many values each; an #order tag that binds Number, required; a carrier with no values. */
const SOURCE = `* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:CREATED: [2026-11-24 Tue 10:00]
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:CREATED: [2026-11-24 Tue 10:00]
:END:
** Tags
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000004
:CREATED: [2026-11-24 Tue 10:00]
:END:
*** order
:PROPERTIES:
:ID: 01a1f600-0000-7a00-a000-0000000000e6
:CREATED: [2026-11-24 Tue 10:00]
:END:
**** Fields
:PROPERTIES:
:ID: 01a1f600-0000-7a00-a000-0000000000e7
:CREATED: [2026-11-24 Tue 10:00]
:KIND: fields
:REQUIRED: prop@${NUMBER}
:END:
***** [[ref:${NUMBER}][Amount]]
** Properties
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000005
:CREATED: [2026-11-24 Tue 10:00]
:END:
${definition(FREE, 'Label', 'free')}${definition(NUMBER, 'Amount', 'number')}${definition(DATE, 'Due', 'date')}${definition(YES_NO, 'Paid', 'boolean')}** An order  :order:
:PROPERTIES:
:ID: ${CARRIER}
:CREATED: [2026-11-24 Tue 10:00]
:END:
`

describe('fieldSetBy', () => {
  it('reads a formula on every type, a system variable on its own, and anything else as the user', () => {
    for (const type of ['free', 'number', 'date', 'boolean'] as const) expect(fieldSetBy('formula', type)).toBe('formula')
    expect(fieldSetBy('created', 'date')).toBe('created')
    expect(fieldSetBy('created', 'number')).toBeNull()
    expect(fieldSetBy('today', 'date')).toBeNull()
    expect(fieldSetBy('sum', 'number')).toBeNull()
    expect(fieldSetBy(null, 'free')).toBeNull()
  })
})

describe('Set by · Formula on a definition (FX4)', () => {
  it('holds on all four types, turns Multi off, and is read back', () => {
    withIndex(SOURCE, (ctx) => {
      for (const id of [FREE, NUMBER, DATE, YES_NO]) {
        expect(getPropertyDefinition(ctx, id).multi).toBe(true)
        const set = updatePropertyDefinition(ctx, id, { setBy: 'formula' })
        expect(set).toMatchObject({ setBy: 'formula', multi: false })
        expect(getPropertyDefinition(ctx, id)).toMatchObject({ setBy: 'formula', multi: false })
      }
    })
  })

  it('stays through a change of type, and goes back to the user with Multi still off', () => {
    withIndex(SOURCE, (ctx) => {
      updatePropertyDefinition(ctx, NUMBER, { setBy: 'formula' })
      expect(updatePropertyDefinition(ctx, NUMBER, { type: 'free' })).toMatchObject({ type: 'free', setBy: 'formula' })
      expect(updatePropertyDefinition(ctx, NUMBER, { setBy: null })).toMatchObject({ setBy: null, multi: false })
    })
  })

  it('still refuses a system variable on a type it doesn’t fill', () => {
    withIndex(SOURCE, (ctx) => {
      expect(updatePropertyDefinition(ctx, NUMBER, { setBy: 'created' }).setBy).toBeNull()
      expect(updatePropertyDefinition(ctx, YES_NO, { setBy: 'edited' }).setBy).toBeNull()
      expect(updatePropertyDefinition(ctx, DATE, { setBy: 'created' })).toMatchObject({ setBy: 'created', multi: false })
      // A date set by a variable turned to Number loses the variable, as before.
      expect(updatePropertyDefinition(ctx, DATE, { type: 'number' }).setBy).toBeNull()
    })
  })

  it('reaches the holder’s properties, never required there, and leaves the required prompt', () => {
    withIndex(SOURCE, (ctx) => {
      expect(getMissingRequiredProps(ctx, CARRIER, 'order').map((m) => m.propertyId)).toEqual([NUMBER])
      expect(getBlockProperties(ctx, CARRIER).find((p) => p.propertyId === NUMBER)).toMatchObject({ propertySetBy: null, isRequired: true })
      updatePropertyDefinition(ctx, NUMBER, { setBy: 'formula' })
      expect(getMissingRequiredProps(ctx, CARRIER, 'order')).toEqual([])
      expect(getBlockProperties(ctx, CARRIER).find((p) => p.propertyId === NUMBER)).toMatchObject({ propertySetBy: 'formula', isRequired: false })
    })
  })
})

describe('What a Date field shows (docs/plans/date-display.md)', () => {
  it('starts as both, is set to day or time, and goes back to both', () => {
    withIndex(SOURCE, (ctx) => {
      expect(getPropertyDefinition(ctx, DATE).dateShow).toBe('both')
      expect(updatePropertyDefinition(ctx, DATE, { dateShow: 'day' }).dateShow).toBe('day')
      expect(getPropertyDefinition(ctx, DATE).dateShow).toBe('day')
      expect(updatePropertyDefinition(ctx, DATE, { dateShow: 'time' }).dateShow).toBe('time')
      expect(updatePropertyDefinition(ctx, DATE, { name: 'Due on' }).dateShow).toBe('time')
      expect(updatePropertyDefinition(ctx, DATE, { dateShow: 'both' }).dateShow).toBe('both')
    })
  })

  it('reaches the file as :DATE_SHOW: only when not both, and a load of the file reads it back', () => {
    let text = ''
    withIndex(SOURCE, (ctx) => {
      expect(serializeWorkspace(ctx.db)).not.toContain(':DATE_SHOW:')
      updatePropertyDefinition(ctx, DATE, { dateShow: 'time' })
      text = serializeWorkspace(ctx.db)
      expect(text).toContain(':DATE_SHOW: time\n')
    })
    withIndex(text, (ctx) => {
      expect(getPropertyDefinition(ctx, DATE).dateShow).toBe('time')
      expect(getPropertyDefinition(ctx, FREE).dateShow).toBe('both')
    })
  })
})
