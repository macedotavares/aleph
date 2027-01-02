// A dropdown over the shared picker (#2490): a search field for a list that
// scrolls and none for a shorter one, whose list takes the keys as the
// system's menus do. Every example is invented.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { present } from '@aleph/shared'
import { PickerSelect } from './PickerSelect.js'

const SHORT = ['Your order', 'Text', 'Date created', 'Date edited', 'Tempo']
const LONG = ['Author', 'Budget', 'City', 'Due', 'Editor', 'Format', 'Genre', 'Height', 'Isbn', 'Journal', 'Kitchen']

async function open(names: string[], value: string) {
  const onChange = vi.fn()
  const onPageKey = vi.fn()
  window.addEventListener('keydown', onPageKey)
  render(<PickerSelect label="Sort by" value={value} choices={names.map((n) => ({ value: n, label: n }))} onChange={onChange} />)
  const button = screen.getByRole('combobox', { name: 'Sort by' })
  fireEvent.click(button)
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0))
  })
  const active = () => document.querySelector('.picker-item.is-active')?.textContent
  const list = screen.getByRole('listbox')
  return { button, list, onChange, onPageKey, active, press: (key: string) => fireEvent.keyDown(list, { key }) }
}

const search = () => document.querySelector('.picker-search')

afterEach(cleanup)

describe('PickerSelect', () => {
  it('has a search field over eleven choices and none over ten', async () => {
    await open(LONG, 'City')
    expect(search()).not.toBeNull()
    cleanup()
    await open(LONG.slice(0, 10), 'City')
    expect(search()).toBeNull()
  })

  it('marks the present choice and starts the keyboard on it', async () => {
    const { active } = await open(LONG, 'Genre')
    expect(active()).toBe('Genre')
    expect(screen.getByRole('option', { selected: true }).textContent).toBe('Genre')
  })

  it('hears another choice, and not the present one picked again', async () => {
    const { button, onChange } = await open(SHORT, 'Text')
    fireEvent.mouseDown(present(screen.getAllByRole('option')[2]))
    expect(onChange).toHaveBeenCalledWith('Date created')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(document.activeElement).toBe(button)
    cleanup()
    const again = await open(SHORT, 'Text')
    again.press('Enter')
    expect(again.onChange).not.toHaveBeenCalled()
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('with no field, takes the keys: arrows, Home and End, Space, and a letter', async () => {
    const { active, press, onChange, onPageKey } = await open(SHORT, 'Text')
    press('ArrowDown')
    expect(active()).toBe('Date created')
    press('End')
    expect(active()).toBe('Tempo')
    press('Home')
    expect(active()).toBe('Your order')
    press('d')
    expect(active()).toBe('Date created')
    press('d')
    expect(active()).toBe('Date edited')
    // The page starts a row with a letter that reaches it.
    expect(onPageKey).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('goes to the row that starts with the letters typed, and Space picks it', async () => {
    const { active, press, onChange } = await open(SHORT, 'Your order')
    for (const key of 'date e') press(key)
    expect(active()).toBe('Date edited')
    await act(async () => {
      await new Promise((r) => setTimeout(r, 750))
    })
    press(' ')
    expect(onChange).toHaveBeenCalledWith('Date edited')
  })

  it('opens on an arrow from its button', () => {
    render(<PickerSelect label="Sort by" value="Text" choices={SHORT.map((n) => ({ value: n, label: n }))} onChange={vi.fn()} />)
    const button = screen.getByRole('combobox')
    expect(button.getAttribute('aria-expanded')).toBe('false')
    fireEvent.keyDown(button, { key: 'ArrowDown' })
    expect(button.getAttribute('aria-expanded')).toBe('true')
  })
})
