// The date picker hands over what it holds when the window goes with it open
// (backlog #2297): a time still in its field is read as on leaving it, and the
// draft is written as a press outside writes it.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { formatDateValue, parseDateValue, present } from '@aleph/shared'
import { handOver } from '../lib/hand-over.js'
import { DateValuePicker } from './DateValuePicker.js'

afterEach(cleanup)

const HELD = '2026-10-01'

/** The picker open on `held`, and what it wrote as text. */
function open(held: string | null) {
  const wrote: string[] = []
  const onClose = vi.fn()
  render(
    <DateValuePicker
      anchorRect={new DOMRect(0, 0, 10, 10)}
      value={held === null ? null : present(parseDateValue(held))}
      onWrite={(next) => {
        wrote.push(formatDateValue(next))
      }}
      onClose={onClose}
    />,
  )
  return { wrote, onClose }
}

const going = () => act(() => handOver())

describe('the window going with the date picker open', () => {
  it('writes the time still in its field, once', async () => {
    const { wrote, onClose } = open(HELD)
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '14:30' } })
    await going()
    expect(wrote).toEqual(['2026-10-01T14:30'])
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('writes a date typed in words', async () => {
    const { wrote } = open(null)
    fireEvent.change(screen.getByLabelText('Type a date'), { target: { value: '3 October 2026' } })
    await going()
    expect(wrote).toEqual(['2026-10-03'])
  })

  it('drops a time it can’t read, and writes nothing', async () => {
    const { wrote, onClose } = open(HELD)
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: 'xyz' } })
    await going()
    expect(wrote).toEqual([])
    expect(onClose).not.toHaveBeenCalled()
  })

  it('writes nothing and stays open with nothing changed', async () => {
    const { wrote, onClose } = open(HELD)
    await going()
    expect(wrote).toEqual([])
    expect(onClose).not.toHaveBeenCalled()
  })
})
