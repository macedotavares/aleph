// The selection toolbar reads a click's selection a frame after its release
// (docs/plans/selection-toolbar.md). A key pressed before that frame runs is
// the keyboard taking over: a selection it makes shows no toolbar, however
// late the frame comes (backlog #1550, where a late frame put the toolbar's
// shadow over a selection band an e2e test measured).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useSelectionToolbar } from './useSelectionToolbar.js'

let frames = new Map<number, FrameRequestCallback>()
let next = 1

beforeEach(() => {
  frames = new Map()
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    frames.set(next, cb)
    return next++
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    frames.delete(id)
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

/** An editor that takes formatting, focused, its caret at its end. */
function editor(): HTMLElement {
  const el = document.createElement('div')
  el.contentEditable = 'true'
  el.dataset['formats'] = ''
  el.tabIndex = 0
  el.textContent = 'we have three left'
  document.body.appendChild(el)
  el.focus()
  return el
}

/** The editor's first word selected, as Shift with the arrows would. */
function selectFirstWord(el: HTMLElement) {
  const r = document.createRange()
  const text = el.firstChild as Text
  r.setStart(text, 0)
  r.setEnd(text, 2)
  const sel = window.getSelection()
  sel?.removeAllRanges()
  sel?.addRange(r)
}

function click(el: HTMLElement) {
  el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))
  el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }))
}

function runFrames() {
  act(() => {
    const due = [...frames.values()]
    frames.clear()
    for (const cb of due) cb(0)
  })
}

describe('the toolbar a click brings', () => {
  it('shows for a selection the click made, once its frame runs', () => {
    const { result } = renderHook(() => useSelectionToolbar())
    const el = editor()
    click(el)
    selectFirstWord(el)
    runFrames()
    expect(result.current.state?.editor).toBe(el)
  })

  it('shows none for a selection a key made before the frame ran', () => {
    const { result } = renderHook(() => useSelectionToolbar())
    const el = editor()
    click(el)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', metaKey: true, shiftKey: true }))
    selectFirstWord(el)
    runFrames()
    expect(result.current.state).toBeNull()
  })

  it('a modifier alone pressed before the frame keeps it', () => {
    const { result } = renderHook(() => useSelectionToolbar())
    const el = editor()
    click(el)
    selectFirstWord(el)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', shiftKey: true }))
    runFrames()
    expect(result.current.state?.editor).toBe(el)
  })
})
