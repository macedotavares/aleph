// Enter pressed before the list has narrowed to what was typed (backlog
// #2176): it waits for the list of what was typed and picks from that one.
// `useHeldPick` holds it, for every picker and typing menu. Every example is
// invented.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { present } from '@aleph/shared'
import { ESCAPE_FOLLOWS_MS } from '../../lib/pick-hold.js'
import { PickerPopover, type PickerItem } from './PickerPopover.js'

const NAMES = ['Source', 'Season', 'Season end']

/** The names holding `query`, then Create for a name none has. */
function matching(query: string): PickerItem[] {
  const q = query.toLowerCase()
  const items = NAMES.filter((n) => n.toLowerCase().includes(q)).map((n) => ({ id: n, label: n }))
  if (q !== '' && !NAMES.some((n) => n.toLowerCase() === q)) items.push({ id: `create:${query}`, label: `Create ${query}` })
  return items
}

async function settle(ms = 0) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })
}

/** A picker open on every name; `answer` holds each later search until called. */
async function open({ slow = false } = {}) {
  const onPick = vi.fn()
  const onClose = vi.fn()
  const asked: Array<() => void> = []
  const load = (query: string) =>
    new Promise<PickerItem[]>((resolve) => {
      const answer = () => {
        resolve(matching(query))
      }
      if (slow && query !== '') asked.push(answer)
      else answer()
    })
  const anchor = document.createElement('div')
  document.body.appendChild(anchor)
  render(<PickerPopover anchorEl={anchor} load={load} onPick={onPick} onClose={onClose} />)
  await settle()
  const input = present(document.querySelector<HTMLInputElement>('.picker-search'))
  input.focus()
  const type = (value: string) => fireEvent.change(input, { target: { value } })
  const press = (key: string, more: object = {}) => fireEvent.keyDown(input, { key, ...more })
  const answer = async () => {
    await act(async () => {
      for (const a of asked.splice(0)) a()
      await Promise.resolve()
    })
    await settle(50)
  }
  const picked = () => onPick.mock.calls.map((c) => (c[0] as PickerItem).id)
  return { input, type, press, answer, picked, asked, onClose }
}

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

describe('Enter before the list has narrowed', () => {
  it('takes the match for what was typed, not the first of the older list', async () => {
    const { type, press, picked } = await open()
    type('Season')
    press('Enter')
    expect(picked()).toEqual([])
    await settle(50)
    expect(picked()).toEqual(['Season'])
  })

  it('waits for a search still out, and picks once however often it is pressed', async () => {
    const { type, press, answer, picked, asked } = await open({ slow: true })
    type('Season end')
    press('Enter')
    press('Enter')
    // The pause before the search ends with the Enter: the search is out already.
    expect(asked).toHaveLength(1)
    expect(picked()).toEqual([])
    await answer()
    expect(picked()).toEqual(['Season end'])
  })

  it('moves by an arrow pressed before the list arrived, in the list that arrived', async () => {
    const { type, press, picked } = await open()
    type('Season')
    press('ArrowDown')
    press('Enter')
    await settle(50)
    expect(picked()).toEqual(['Season end'])
  })

  it('offers to create only what nothing matches', async () => {
    const { type, press, picked } = await open()
    type('Seasons')
    press('Enter')
    await settle(50)
    expect(picked()).toEqual(['create:Seasons'])
  })

  it('goes through with an Escape on its heels, which comes after the pick', async () => {
    const { type, press, answer, picked, onClose } = await open({ slow: true })
    type('Season')
    press('Enter')
    press('Escape')
    expect(onClose).not.toHaveBeenCalled()
    await answer()
    await settle(100)
    expect(picked()).toEqual(['Season'])
    expect(onClose).toHaveBeenCalled()
  })

  it('is dropped by an Escape once the wait can be noticed', async () => {
    const { type, press, answer, picked } = await open({ slow: true })
    type('Season')
    press('Enter')
    await settle(ESCAPE_FOLLOWS_MS + 20)
    press('Escape')
    await answer()
    expect(picked()).toEqual([])
  })

  it('holds what is typed after it, so the query it was pressed for stands', async () => {
    const insert = vi.fn()
    document.execCommand = insert
    const { input, type, press, answer, picked } = await open({ slow: true })
    type('Season')
    press('Enter')
    // A character's default is prevented: it never reaches the search box.
    expect(fireEvent.keyDown(input, { key: 'x' })).toBe(false)
    await answer()
    await settle(100)
    expect(picked()).toEqual(['Season'])
    expect(insert).toHaveBeenCalledWith('insertText', false, 'x')
  })

  it('leaves an input method’s composing Enter alone', async () => {
    const { type, press, picked } = await open()
    type('Season')
    press('Enter', { isComposing: true })
    await settle(150)
    expect(picked()).toEqual([])
  })
})
