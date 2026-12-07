// The segmented control's mark (docs/design-system.md, `<SegmentedControl>`):
// one mark under the options, on the selected one, sliding there on a pick
// and placed at once otherwise. jsdom lays nothing out, so each option here
// stands 60px wide, side by side.

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { SegmentedControl } from './SegmentedControl.js'
import { present } from '@aleph/shared'

const SEGMENTS = [
  { id: 'a', label: 'One' },
  { id: 'b', label: 'Two' },
  { id: 'c', label: 'Three' },
] as const

const WIDTH = 60
const offsets = { left: present(Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetLeft')), width: present(Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')) }

beforeAll(() => {
  const index = (el: HTMLElement) => [...(el.parentElement?.querySelectorAll('.segmented-option') ?? [])].indexOf(el)
  Object.defineProperty(HTMLElement.prototype, 'offsetLeft', {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains('segmented-option') ? 2 + index(this) * (WIDTH + 2) : 0
    },
  })
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains('segmented-option') ? WIDTH : 0
    },
  })
})

afterAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetLeft', offsets.left)
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', offsets.width)
})

const mark = (container: HTMLElement) => container.querySelector<HTMLElement>('.segmented-mark')

function Control({ value, onChange = () => {} }: { value: 'a' | 'b' | 'c'; onChange?: (id: 'a' | 'b' | 'c') => void }) {
  return <SegmentedControl segments={SEGMENTS} value={value} onChange={onChange} label="Count" />
}

describe('SegmentedControl', () => {
  it('places the mark on the selected option at once as it first draws', () => {
    const { container } = render(<Control value="b" />)
    const m = present(mark(container))
    expect(m.style.width).toBe(`${WIDTH}px`)
    expect(m.style.transform).toBe(`translateX(${2 + WIDTH + 2}px)`)
    expect(m).toHaveClass('segmented-mark--still')
  })

  it('slides the mark to an option picked', () => {
    const { container, rerender } = render(<Control value="a" />)
    rerender(<Control value="c" />)
    const m = present(mark(container))
    expect(m.style.transform).toBe(`translateX(${2 + 2 * (WIDTH + 2)}px)`)
    expect(m).not.toHaveClass('segmented-mark--still')
  })

  it('keeps one tab stop and moves the selection with the arrows', () => {
    const picked: string[] = []
    render(<Control value="a" onChange={(id) => picked.push(id)} />)
    expect(screen.getByRole('radio', { name: 'One' })).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('radio', { name: 'Two' })).toHaveAttribute('tabindex', '-1')
    fireEvent.keyDown(screen.getByRole('radiogroup', { name: 'Count' }), { key: 'End' })
    expect(picked).toEqual(['c'])
  })

  it('draws no mark when no option is selected', () => {
    const { container } = render(<SegmentedControl segments={SEGMENTS} value={'z' as 'a'} onChange={() => {}} label="Count" />)
    expect(mark(container)).toBeNull()
  })
})
