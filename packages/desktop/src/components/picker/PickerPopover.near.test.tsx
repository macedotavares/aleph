// A picker's rows found by what was typed may have meant (S5,
// docs/plans/s5-one-search.md; your answer of 2026-10-27): a typo's
// neighbour, or a word holding a typed one inside it. They sit under a
// label after the rest, the keyboard starts on the first row found as
// typed, and while only they show, Enter picks nothing: ↓ reaches them.

import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { PickerPopover, type PickerItem } from './PickerPopover.js'
import { NEAR_LABEL, firstActive } from '../../lib/near-rows.js'
import { firstMentionRow } from '../../lib/mention-rows.js'
import { present, type BlockWithPlacement } from '@aleph/shared'

async function open(items: PickerItem[]) {
  const onPick = vi.fn()
  const anchor = document.createElement('div')
  document.body.appendChild(anchor)
  render(<PickerPopover anchorEl={anchor} load={async () => items} onPick={onPick} onClose={() => {}} />)
  // The first load answers at once.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0))
  })
  const input = present(document.querySelector<HTMLInputElement>('.picker-search'))
  const active = () => document.querySelector('.picker-item.is-active')?.textContent ?? null
  return { onPick, input, active }
}

describe('a picker and the rows a typo found', () => {
  it('lists them under a label after the rest, the keyboard on the first row found as typed', async () => {
    const { onPick, input, active } = await open([
      { id: 'a', label: 'Lusomar' },
      { id: 'b', label: 'Lusomar SA', near: true },
    ])
    const rows = [...document.querySelectorAll('.picker-list > *')].map((el) => el.textContent)
    expect(rows).toEqual(['Lusomar', NEAR_LABEL, 'Lusomar SA'])
    expect(active()).toBe('Lusomar')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }))
  })

  it('picks none of them on Enter alone, and one once ↓ reaches it', async () => {
    const { onPick, input, active } = await open([
      { id: 'b', label: 'Lusomar', near: true },
      { id: 'c', label: 'Lusa', near: true },
    ])
    expect(screen.getByText(NEAR_LABEL)).toBeTruthy()
    expect(active()).toBeNull()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onPick).not.toHaveBeenCalled()
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(active()).toBe('Lusomar')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 'b' }))
  })

  it('reaches the last row with ↑ from none', async () => {
    const { input, active } = await open([
      { id: 'b', label: 'Lusomar', near: true },
      { id: 'c', label: 'Lusa', near: true },
    ])
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(active()).toBe('Lusa')
  })
})

describe('where the keyboard starts', () => {
  it('on the first row found as typed, or none', () => {
    expect(firstActive([{ near: true }, {}, { near: true }])).toBe(1)
    expect(firstActive([{ near: true }])).toBe(-1)
    expect(firstActive([])).toBe(-1)
  })

  it('in the @ menu, on the Create row when only near rows show', () => {
    const hit = (id: string, near?: string[]) => ({ block: { id, content: id }, ...(near ? { near } : {}) }) as unknown as BlockWithPlacement
    expect(firstMentionRow([{ result: hit('Marta', ['marta']), label: 'Marta' }])).toBe(-1)
    expect(
      firstMentionRow([
        { result: hit('Ana'), label: 'Ana' },
        { result: hit('Ane', []), label: 'Ane' },
      ]),
    ).toBe(0)
    // A date typed in words is a row found as typed.
    expect(firstMentionRow([{ result: null, label: 'Friday, 30 October', day: { y: 2026, m: 10, d: 30 } }])).toBe(0)
  })
})
