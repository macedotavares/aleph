// The window while a large write of your own lands (EA15d part 4,
// docs/plans/ea15d-waiting-screens.md, §4.2): the root is inert and every key
// and press is held back, except what reaches the pill, whose Cancel takes a
// press, and Esc, which is the Cancel. The window stays shut until the
// rollback ends.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import type { LongWriteKind, LongWriteProgress } from '@aleph/shared'

const service = vi.hoisted(() => ({
  heard: null as ((progress: LongWriteProgress) => void) | null,
  cancelLongWrite: vi.fn<(id: number) => Promise<boolean>>(),
}))
vi.mock('../services/local-data-service.js', () => ({
  localDataService: {
    onLongWrite: (callback: (progress: LongWriteProgress) => void) => {
      service.heard = callback
      return () => {
        service.heard = null
      }
    },
    cancelLongWrite: service.cancelLongWrite,
  },
}))

import { currentToast, dismissToast } from '../lib/toast.js'
import { LongWriteGate } from './LongWriteGate.js'
import { ToastLayer } from './ToastLayer.js'

let now = 0
function root(): HTMLElement {
  const found = document.getElementById('root')
  if (found === null) throw new Error('no #root')
  return found
}
const pill = (): HTMLElement | null => document.querySelector('.toast')

/** The main process's word on write 1, heard at `at` ms. */
function hear(at: number, done: number, extra: Partial<LongWriteProgress> = {}, kind: LongWriteKind = 'untag'): void {
  now = at
  act(() => {
    service.heard?.({ id: 1, kind, done, total: 400, ended: false, cancellable: kind !== 'outside', ...extra })
  })
}

/** A write of 400 nodes heard until it shows, 0.3 s in with seconds to go. */
function shown(kind: LongWriteKind = 'untag'): void {
  hear(1_000, 10, {}, kind)
  hear(1_300, 30, {}, kind)
  expect(root().hasAttribute('inert')).toBe(true)
}

/** A key or a press dispatched as the window gets it; true when the gate held it back. */
function heldBack(type: string, target: EventTarget, init: KeyboardEventInit = {}): boolean {
  const event = type.startsWith('key')
    ? new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init })
    : new MouseEvent(type, { bubbles: true, cancelable: true })
  target.dispatchEvent(event)
  return event.defaultPrevented
}

beforeEach(() => {
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  service.cancelLongWrite.mockReset()
  service.cancelLongWrite.mockResolvedValue(true)
  const div = document.createElement('div')
  div.id = 'root'
  document.body.appendChild(div)
})

afterEach(() => {
  const left = currentToast()
  act(() => {
    if (left !== null) dismissToast(left.id)
  })
  document.getElementById('root')?.remove()
  vi.restoreAllMocks()
})

describe('LongWriteGate, a large write cancelled', () => {
  it('lets a press reach the pill’s Cancel, holds every other, and Esc cancels', async () => {
    render(
      <>
        <LongWriteGate />
        <ToastLayer />
      </>,
    )
    shown()
    const button = pill()?.querySelector('.toast-action')
    if (button == null) throw new Error('no Cancel on the pill')
    expect(button.textContent).toContain('Cancel')
    // A key or a press anywhere else is held back.
    expect(heldBack('keydown', document.body, { key: 'a' })).toBe(true)
    expect(heldBack('pointerdown', document.body)).toBe(true)
    // A press on the pill passes.
    expect(heldBack('pointerdown', button)).toBe(false)
    expect(service.cancelLongWrite).not.toHaveBeenCalled()
    // Esc is the Cancel: the line says so at once, and the window stays shut.
    await act(async () => {
      heldBack('keydown', document.body, { key: 'Escape' })
      await Promise.resolve()
    })
    expect(service.cancelLongWrite).toHaveBeenCalledWith(1)
    expect(pill()?.textContent).toContain('Putting everything back…')
    expect(pill()?.querySelector('.toast-action')?.classList.contains('is-gone')).toBe(true)
    expect(root().hasAttribute('inert')).toBe(true)
    // A second Esc asks nothing more.
    heldBack('keydown', document.body, { key: 'Escape' })
    expect(service.cancelLongWrite).toHaveBeenCalledTimes(1)
    // Rolled back: the window takes input again, and the line says nothing changed.
    hear(1_600, 30, { ended: true, cancellable: false, outcome: 'cancelled' })
    expect(root().hasAttribute('inert')).toBe(false)
    expect(pill()?.textContent).toBe('Cancelled. Nothing changed.')
    expect(heldBack('keydown', document.body, { key: 'a' })).toBe(false)
  })

  it('a press on Cancel cancels; a cancel the main process refuses puts the count back', async () => {
    service.cancelLongWrite.mockResolvedValue(false)
    render(
      <>
        <LongWriteGate />
        <ToastLayer />
      </>,
    )
    shown()
    await act(async () => {
      pill()?.querySelector<HTMLButtonElement>('.toast-action')?.click()
      await Promise.resolve()
    })
    expect(service.cancelLongWrite).toHaveBeenCalledWith(1)
    expect(pill()?.textContent).toContain('Removing the tag from 30 of 400 nodes…')
  })

  it('fades Cancel once the last slice ran, and Esc then asks nothing', () => {
    render(
      <>
        <LongWriteGate />
        <ToastLayer />
      </>,
    )
    shown()
    hear(1_500, 400, { cancellable: false })
    expect(pill()?.querySelector('.toast-action')?.classList.contains('is-gone')).toBe(true)
    heldBack('keydown', document.body, { key: 'Escape' })
    expect(service.cancelLongWrite).not.toHaveBeenCalled()
  })

  it('carries no Cancel for a reload from outside: its files changed already', () => {
    render(
      <>
        <LongWriteGate />
        <ToastLayer />
      </>,
    )
    shown('outside')
    expect(pill()?.querySelector('.toast-action')).toBeNull()
    expect(heldBack('keydown', document.body, { key: 'Escape' })).toBe(true)
    expect(service.cancelLongWrite).not.toHaveBeenCalled()
  })
})
