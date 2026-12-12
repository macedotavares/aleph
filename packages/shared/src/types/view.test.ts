import { describe, expect, it } from 'vitest'
import { LIBRARY_BLOCK_ID } from '../constants/index.js'
import { LIBRARY_RESTING_VIEW, NO_VIEW, formatViewLayout, isNoView, isRestingView, parseViewLayout, restingView, viewLayout } from './view.js'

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

describe("a list's layout (docs/plans/document-view.md)", () => {
  it('reads :LAYOUT: in any case, and the outline or an unknown word as none', () => {
    expect(parseViewLayout('document')).toBe('document')
    expect(parseViewLayout(' Tabs ')).toBe('tabs')
    expect(parseViewLayout('cards')).toBe('cards')
    expect(parseViewLayout('outline')).toBeNull()
    expect(parseViewLayout('scroll')).toBeNull()
    expect(parseViewLayout(null)).toBeNull()
  })

  it('writes nothing for the outline', () => {
    expect(formatViewLayout('document')).toBe('document')
    expect(formatViewLayout('outline')).toBeNull()
    expect(formatViewLayout(undefined)).toBeNull()
  })

  it('makes a view of its own, and draws every layout it names', () => {
    expect(isNoView({ ...NO_VIEW, layout: 'document' })).toBe(false)
    expect(isNoView({ ...NO_VIEW, layout: 'outline' })).toBe(true)
    expect(viewLayout({ ...NO_VIEW, layout: 'document' })).toBe('document')
    expect(viewLayout({ ...NO_VIEW, layout: 'tabs' })).toBe('tabs')
    expect(viewLayout({ ...NO_VIEW, layout: 'cards' })).toBe('cards')
    expect(viewLayout(null)).toBe('outline')
  })
})
