// The command button's renders (docs/design-system.md, D138): the classes each
// prop adds, `type="button"` unless asked, the caller's class last, the ref
// on the button, and every other prop passed through.

import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render } from '@testing-library/react'
import { Button } from './Button.js'
import { present } from '@aleph/shared'

describe('Button', () => {
  it('a plain button is the btn class and type="button"', () => {
    const { container } = render(<Button>Save</Button>)
    const button = present(container.querySelector('button'))
    expect(container.children).toHaveLength(1)
    expect(button.className).toBe('btn')
    expect(button.type).toBe('button')
    expect(button.textContent).toBe('Save')
  })

  it('each variant adds its class, and the default adds none', () => {
    for (const variant of ['primary', 'ghost', 'danger', 'text'] as const) {
      const { container, unmount } = render(<Button variant={variant} />)
      expect(present(container.querySelector('button')).className).toBe(`btn btn--${variant}`)
      unmount()
    }
    const { container } = render(<Button variant="default" />)
    expect(present(container.querySelector('button')).className).toBe('btn')
  })

  it('size, iconOnly and round add their modifiers, then the caller\'s class', () => {
    const { container } = render(<Button variant="ghost" size="small" iconOnly round className="mine" />)
    expect(present(container.querySelector('button')).className).toBe('btn btn--ghost btn--small btn--icon btn--round mine')
    const chrome = render(<Button variant="ghost" size="chrome" iconOnly className="titlebar-btn" />)
    expect(present(chrome.container.querySelector('button')).className).toBe('btn btn--ghost btn--chrome btn--icon titlebar-btn')
  })

  it('the regular size adds no class', () => {
    const { container } = render(<Button size="regular" />)
    expect(present(container.querySelector('button')).className).toBe('btn')
  })

  it('pressed draws the pressed look and says it in aria-pressed', () => {
    const { container } = render(<Button pressed />)
    const button = present(container.querySelector('button'))
    expect(button.className).toBe('btn btn--pressed')
    expect(button.getAttribute('aria-pressed')).toBe('true')
  })

  it('pressed={false} adds no class and says so in aria-pressed', () => {
    const { container } = render(<Button pressed={false} />)
    const button = present(container.querySelector('button'))
    expect(button.className).toBe('btn')
    expect(button.getAttribute('aria-pressed')).toBe('false')
  })

  it('a button with no pressed prop has no aria-pressed', () => {
    const { container } = render(<Button />)
    expect(present(container.querySelector('button')).hasAttribute('aria-pressed')).toBe(false)
  })

  it('a pressed button that shows a panel says it by aria-expanded alone', () => {
    const { container } = render(<Button pressed aria-expanded={true} />)
    const button = present(container.querySelector('button'))
    expect(button.className).toBe('btn btn--pressed')
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(button.hasAttribute('aria-pressed')).toBe(false)
  })

  it('the ref is the button and other props reach it', () => {
    const ref = createRef<HTMLButtonElement>()
    const onClick = vi.fn()
    const { container } = render(<Button ref={ref} type="submit" disabled aria-label="Go" title="Go" onClick={onClick} />)
    const button = present(container.querySelector('button'))
    expect(ref.current).toBe(button)
    expect(button.type).toBe('submit')
    expect(button.disabled).toBe(true)
    expect(button.getAttribute('aria-label')).toBe('Go')
    expect(button.title).toBe('Go')
    fireEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('a click reaches the handler', () => {
    const onClick = vi.fn()
    const { container } = render(<Button onClick={onClick} />)
    fireEvent.click(present(container.querySelector('button')))
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
