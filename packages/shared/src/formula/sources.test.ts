// The keys of the lists a formula reads from the graph (FX6,
// docs/plans/fx6-nodes-and-lists.md D13, `sources.ts`): each source has one
// key and a key names one source, and no block's id is a key, so a kept list
// of a node's rows and a kept graph list never share one. A built-in column's
// id (D16) is no block's either, so it is never a property's.

import { describe, expect, it } from 'vitest'
import { newBlockId } from '../block-id.js'
import { ANCHOR_BLOCK_IDS } from '../constants/index.js'
import type { FormulaSource } from '../types/formula.js'
import { BUILT_IN_FIELDS, isBuiltInField, isSourceKey, sourceKey, sourceOf, valuesKey, valuesKeyOf } from './sources.js'

const NODE = '019b2f60-0000-7a00-a000-000000000001'
const FIELD = '019b2f60-0000-7a00-a000-000000000002'

const SOURCES: ReadonlyArray<[FormulaSource, string]> = [
  [{ kind: 'refs', of: NODE }, `refs:${NODE}`],
  [{ kind: 'refs', of: NODE, field: FIELD }, `refs:${NODE} ${FIELD}`],
  [{ kind: 'links', of: NODE }, `links:${NODE}`],
  [{ kind: 'places', of: NODE }, `places:${NODE}`],
  [{ kind: 'descendants', of: NODE }, `descendants:${NODE}`],
  [{ kind: 'ancestors', of: NODE }, `ancestors:${NODE}`],
]

describe('a graph list’s key', () => {
  it.each(SOURCES)('names its source, and the source it names gives it back: %j', (source, key) => {
    expect(sourceKey(source)).toBe(key)
    expect(sourceOf(key)).toEqual(source)
    expect(isSourceKey(key)).toBe(true)
  })

  it('is never a fixed block’s id', () => {
    expect(ANCHOR_BLOCK_IDS.size).toBeGreaterThan(0)
    for (const id of ANCHOR_BLOCK_IDS) expect(isSourceKey(id), id).toBe(false)
  })

  it('is never an id `newBlockId` makes', () => {
    for (let n = 0; n < 500; n++) {
      const id = newBlockId(n * 86_400_000)
      expect(isSourceKey(id), id).toBe(false)
    }
  })

  it('is no key of another kind the keeper holds: a cell’s, a sentence’s formula’s, a column’s', () => {
    expect(sourceOf(`${NODE} ${FIELD}`)).toBeNull()
    expect(sourceOf(`${NODE}=0abcdef0abcdef`)).toBeNull()
    expect(sourceOf(`list:${NODE} ${FIELD}`)).toBeNull()
  })

  it('names nothing when it is cut short or holds more than it takes', () => {
    for (const key of [
      'refs:',
      'refs',
      ':x',
      `links:${NODE} ${FIELD}`,
      `refs:${NODE} `,
      `refs:${NODE} ${FIELD} ${FIELD}`,
      `refsx:${NODE}`,
      `children:${NODE}`,
    ]) {
      expect(sourceOf(key), key).toBeNull()
    }
  })
})

describe('a built-in column’s id', () => {
  it('names the day a node sits in, and is known for one', () => {
    expect(BUILT_IN_FIELDS.day).toBe('@day')
    expect(isBuiltInField(BUILT_IN_FIELDS.day)).toBe(true)
    expect(isBuiltInField('day')).toBe(false)
  })

  it('is never a block’s id, fixed or made, so never a property’s', () => {
    for (const id of ANCHOR_BLOCK_IDS) expect(isBuiltInField(id), id).toBe(false)
    for (let n = 0; n < 500; n++) {
      const id = newBlockId(n * 86_400_000)
      expect(isBuiltInField(id), id).toBe(false)
    }
  })
})

describe('the values key (backlog #31)', () => {
  it('names a holder and a property, and back', () => {
    expect(valuesKey(NODE, FIELD)).toBe(`values:${NODE} ${FIELD}`)
    expect(valuesKeyOf(valuesKey(NODE, FIELD))).toEqual({ holder: NODE, def: FIELD })
    for (const key of [`values:${NODE}`, `values: ${FIELD}`, `values:${NODE} `, `values:${NODE} a b`, sourceKey({ kind: 'refs', of: NODE }), NODE]) {
      expect(valuesKeyOf(key), key).toBeNull()
    }
  })

  it('names no graph list, and is no block’s id', () => {
    expect(sourceOf(valuesKey(NODE, FIELD))).toBeNull()
    expect(isSourceKey(valuesKey(NODE, FIELD))).toBe(false)
    expect(valuesKeyOf(newBlockId(0))).toBeNull()
  })
})
