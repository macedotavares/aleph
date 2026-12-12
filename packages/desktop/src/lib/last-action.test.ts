import { beforeEach, describe, expect, it } from 'vitest'
import { forgetLastAction, lastAction, nameLastDestination, rememberAction, repeatName } from './last-action.js'

describe('the last action', () => {
  beforeEach(() => {
    forgetLastAction()
  })

  it('holds nothing until a gesture is remembered', () => {
    expect(lastAction()).toBeNull()
  })

  it('remembers the latest gesture only', () => {
    rememberAction({ kind: 'tag', tag: 'reading' })
    rememberAction({ kind: 'untag', tag: 'reading' })
    expect(lastAction()).toEqual({ kind: 'untag', tag: 'reading' })
  })

  it('forgets on request', () => {
    rememberAction({ kind: 'tag', tag: 'reading' })
    forgetLastAction()
    expect(lastAction()).toBeNull()
  })

  it('names a remembered destination, and only the one remembered', () => {
    rememberAction({ kind: 'move-to', destinationId: 'a', label: '' })
    nameLastDestination('b', 'Other')
    expect(lastAction()).toEqual({ kind: 'move-to', destinationId: 'a', label: '' })
    nameLastDestination('a', 'Reading list')
    expect(lastAction()).toEqual({ kind: 'move-to', destinationId: 'a', label: 'Reading list' })
    rememberAction({ kind: 'tag', tag: 'x' })
    nameLastDestination('a', 'Late')
    expect(lastAction()).toEqual({ kind: 'tag', tag: 'x' })
  })
})

describe('the palette entry', () => {
  it('says Repeat and what it repeats', () => {
    expect(repeatName({ kind: 'tag', tag: 'reading' })).toBe('Repeat: Add tag #reading')
    expect(repeatName({ kind: 'untag', tag: 'reading_list' })).toBe('Repeat: Remove tag #reading list')
    expect(repeatName({ kind: 'move-to', destinationId: 'a', label: 'Reading list' })).toBe('Repeat: Move to Reading list')
    expect(repeatName({ kind: 'move-to', destinationId: 'a', label: '' })).toBe('Repeat: Move to…')
    expect(repeatName({ kind: 'field', propertyId: 'p', name: 'Due', value: '2026-12-20', refBlockId: null, label: 'Sunday, 20 December' })).toBe(
      'Repeat: Set Due to Sunday, 20 December',
    )
    const year = new Date().getFullYear()
    expect(repeatName({ kind: 'bring-back', year, month: 3, day: 5 })).toMatch(/^Repeat: Bring back on \w+, 5 March$/)
    expect(repeatName({ kind: 'bring-back', year: 2012, month: 12, day: 27 })).toBe('Repeat: Bring back on Thursday, 27 December 2012')
  })
})
