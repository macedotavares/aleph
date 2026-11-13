import { describe, expect, it } from 'vitest'
import { LIBRARY_BLOCK_ID } from '../constants/index.js'
import { LIBRARY_RESTING_VIEW, NO_VIEW, isRestingView, restingView } from './view.js'

describe('a list at rest', () => {
  it('is the Library on Created, newest first, and any other list with no view', () => {
    expect(isRestingView(LIBRARY_BLOCK_ID, LIBRARY_RESTING_VIEW)).toBe(true)
    expect(isRestingView(LIBRARY_BLOCK_ID, { ...LIBRARY_RESTING_VIEW, sort: { by: 'created', propertyId: null, desc: false } })).toBe(false)
    expect(isRestingView(LIBRARY_BLOCK_ID, { ...LIBRARY_RESTING_VIEW, hideDone: true })).toBe(false)
    // The Library with its view off lists its pages oldest first: a change.
    expect(isRestingView(LIBRARY_BLOCK_ID, null)).toBe(false)
    expect(isRestingView(LIBRARY_BLOCK_ID, NO_VIEW)).toBe(false)
    expect(isRestingView('a page', NO_VIEW)).toBe(true)
    expect(isRestingView('a page', undefined)).toBe(true)
    expect(isRestingView('a page', LIBRARY_RESTING_VIEW)).toBe(false)
  })

  it('is what Clear brings back', () => {
    expect(restingView(LIBRARY_BLOCK_ID)).toEqual(LIBRARY_RESTING_VIEW)
    expect(restingView('a page')).toEqual(NO_VIEW)
  })
})
