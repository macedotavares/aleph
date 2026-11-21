// The text field's five renders (docs/design-system.md, D136): a box with the
// input inside for a search field, the bare input for a field with no box of
// its own, the word, and the boxed field with and without its modifiers. The
// ref always reaches the input; `className` lands on the input and
// `boxClassName` on the box a search field draws.

import { createRef } from 'react'
import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { TextInput } from './TextInput.js'

describe('TextInput', () => {
  it('a field is one input with the field classes', () => {
    const { container } = render(<TextInput className="mine" placeholder="Name" />)
    const input = container.querySelector('input')!
    expect(container.children).toHaveLength(1)
    expect(input.className).toBe('input mine')
    expect(input.placeholder).toBe('Name')
  })

  it('size, dense and floating add their modifiers to a field', () => {
    const { container } = render(<TextInput size="large" dense floating />)
    expect(container.querySelector('input')!.className).toBe('input input--large input--dense input--floating')
  })

  it('a search field is a box holding the magnifier and the input', () => {
    const { container } = render(
      <TextInput search size="large" floating boxClassName="place" className="mine" aria-label="Find" />,
    )
    const box = container.firstElementChild as HTMLElement
    expect(box.tagName).toBe('SPAN')
    expect(box.className).toBe('input-box input--large input--floating place')
    expect([...box.children].map((el) => el.tagName.toLowerCase())).toEqual(['svg', 'input'])
    expect(box.querySelector('svg')!.getAttribute('class')).toContain('input-box-icon')
    const input = box.querySelector('input')!
    expect(input.className).toBe('input-box-control mine')
    expect(input.type).toBe('search')
    expect(input.getAttribute('aria-label')).toBe('Find')
  })

  it('a search field keeps the type a caller names', () => {
    const { container } = render(<TextInput search type="text" />)
    expect(container.querySelector('input')!.type).toBe('text')
  })

  it('a bare field draws no box', () => {
    const { container } = render(<TextInput look="bare" className="global-search-input" />)
    expect(container.children).toHaveLength(1)
    expect(container.querySelector('input')!.className).toBe('input--bare global-search-input')
  })

  it('an inline field is typed inside a row\'s text', () => {
    const { container } = render(<TextInput look="inline" className="block-tag-input" />)
    expect(container.children).toHaveLength(1)
    expect(container.querySelector('input')!.className).toBe('input--inline block-tag-input')
  })

  it('a word is the in-place value', () => {
    const { container } = render(<TextInput look="word" className="settings-row-input" />)
    expect(container.querySelector('input')!.className).toBe('input--word settings-row-input')
  })

  it('the ref is the input in every look', () => {
    for (const props of [{}, { search: true }, { look: 'bare' as const }, { look: 'inline' as const }, { look: 'word' as const }]) {
      const ref = createRef<HTMLInputElement>()
      const { container, unmount } = render(<TextInput ref={ref} {...props} />)
      expect(ref.current).toBe(container.querySelector('input'))
      unmount()
    }
  })

  it('className lands on the input and boxClassName on the box', () => {
    const { container } = render(<TextInput search boxClassName="the-box" className="the-input" />)
    expect(container.querySelector('.the-box > input.the-input')).not.toBeNull()
    expect(container.querySelector('input.the-box')).toBeNull()
  })
})
