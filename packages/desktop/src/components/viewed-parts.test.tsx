// The parts of a row that take a press, where this person can only view the
// node the row is in (docs/plans/network-1-people.md, step 1d; backlog #2198):
// a task's box says it is read only and changes nothing, and a tag has no cross.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { TagChip } from './TagChip.js'
import { TaskCheckbox } from './TaskCheckbox.js'

afterEach(cleanup)

describe('a task’s box', () => {
  it('ticks where the row can be changed', () => {
    const onToggle = vi.fn()
    render(<TaskCheckbox blockId="row" state="todo" onToggle={onToggle} />)
    const box = screen.getByRole('checkbox')
    expect(box.getAttribute('aria-readonly')).toBeNull()
    fireEvent.click(box)
    expect(onToggle).toHaveBeenCalledTimes(1)
  })

  it('is read where it can’t: the state shows, and a press changes nothing', () => {
    render(<TaskCheckbox blockId="row" state="done" onToggle={null} />)
    // Its name asks for nothing: a press does nothing.
    const box = screen.getByRole('checkbox', { name: 'Task' })
    expect([box.getAttribute('aria-checked'), box.getAttribute('aria-readonly')]).toEqual(['true', 'true'])
    fireEvent.click(box)
    expect(box.getAttribute('aria-checked')).toBe('true')
  })
})

describe('a tag on a row', () => {
  it('has a cross only where it can come off, and opens its page either way', () => {
    const onOpen = vi.fn()
    const { rerender } = render(<TagChip tag="trip" onOpen={onOpen} onRemove={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Remove tag trip' })).not.toBeNull()
    rerender(<TagChip tag="trip" onOpen={onOpen} />)
    expect(screen.queryByRole('button', { name: 'Remove tag trip' })).toBeNull()
    fireEvent.click(screen.getByText('trip'))
    expect(onOpen).toHaveBeenCalledTimes(1)
  })
})
