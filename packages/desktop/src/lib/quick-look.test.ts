// Quick Look (#146): which file Space opens from a row's text, and which
// presses count as its Space.

import { afterEach, describe, expect, it } from 'vitest'
import { isQuickLookSpace, quickLookFile } from './quick-look.js'

describe('quickLookFile', () => {
  it('takes the first image or PDF the text links, past a file with no viewer', () => {
    expect(quickLookFile('Notes [[file:assets/talk.mp3][talk.mp3]] and [[file:assets/slides.pdf][slides.pdf]] [[file:assets/a.png][a.png]]')).toEqual({
      path: 'assets/slides.pdf',
      label: 'slides.pdf',
    })
    expect(quickLookFile('[[file:assets/boat.jpg][boat.jpg]]')).toEqual({ path: 'assets/boat.jpg', label: 'boat.jpg' })
  })

  it('is null for text with no image or PDF', () => {
    expect(quickLookFile('Ferry times')).toBeNull()
    expect(quickLookFile('[[file:assets/sheet.xlsx][sheet.xlsx]] [[https://example.com][a page]]')).toBeNull()
  })
})

describe('isQuickLookSpace', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const space = (init: KeyboardEventInit = {}) => new KeyboardEvent('keydown', { key: ' ', ...init })

  it('is a plain Space, not held, with no modifier', () => {
    expect(isQuickLookSpace(space())).toBe(true)
    expect(isQuickLookSpace(space({ repeat: true }))).toBe(false)
    expect(isQuickLookSpace(space({ shiftKey: true }))).toBe(false)
    expect(isQuickLookSpace(space({ metaKey: true }))).toBe(false)
    expect(isQuickLookSpace(new KeyboardEvent('keydown', { key: 'Enter' }))).toBe(false)
  })

  it('leaves a form field its Space', () => {
    const input = document.createElement('input')
    document.body.append(input)
    input.focus()
    expect(isQuickLookSpace(space())).toBe(false)
  })
})
