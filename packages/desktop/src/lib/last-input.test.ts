// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { lastPressTarget } from './last-input.js'

const press = (on: EventTarget) => on.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
const key = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }))
const place = () => document.body.appendChild(document.createElement('div'))

describe('the last press or key', () => {
  it('is the pressed element after a press', () => {
    const el = place()
    press(el)
    expect(lastPressTarget()).toBe(el)
  })

  it('is no element after a key', () => {
    press(place())
    key()
    expect(lastPressTarget()).toBeNull()
  })

  it('is the second element after a press, a key and another press', () => {
    const second = place()
    press(place())
    key()
    press(second)
    expect(lastPressTarget()).toBe(second)
  })
})
