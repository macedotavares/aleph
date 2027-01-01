import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearStatus, currentToast, dismissToast, showStatus, showToast, subscribeToast, TOAST_FAILURE_HOLD_MS } from './toast.js'
import { present } from '@aleph/shared'

afterEach(() => {
  const left = currentToast()
  if (left !== null) dismissToast(left.id)
})

describe('a status line in the toast', () => {
  it('holds one line whose text changes in place, and leaves when its work ends, with its last words', () => {
    let told = 0
    const off = subscribeToast(() => told++)
    showStatus('Adding 10 of 60 nodes…')
    const first = present(currentToast())
    expect(first).toMatchObject({ text: 'Adding 10 of 60 nodes…', status: 'holding', actions: [] })
    showStatus('Adding 20 of 60 nodes…')
    // The same toast: no second entrance.
    expect(currentToast()).toMatchObject({ id: first.id, text: 'Adding 20 of 60 nodes…', status: 'holding' })
    expect(told).toBe(2)
    showStatus('Adding 20 of 60 nodes…')
    expect(told).toBe(2)
    clearStatus('Adding 60 of 60 nodes…')
    expect(currentToast()).toMatchObject({ id: first.id, text: 'Adding 60 of 60 nodes…', status: 'ended' })
    // Cleared once: a second call changes nothing.
    clearStatus()
    expect(told).toBe(3)
    off()
  })

  it('gives way to nothing: a toast that came meanwhile is replaced by the next count, and stays when the status ends without one', () => {
    showStatus('Deleting 5 of 40 nodes…')
    const toast = showToast('Link copied')
    clearStatus()
    expect(currentToast()).toMatchObject({ id: toast, text: 'Link copied' })
    expect(present(currentToast()).status).toBeUndefined()
    showStatus('Deleting 9 of 40 nodes…')
    expect(currentToast()).toMatchObject({ text: 'Deleting 9 of 40 nodes…', status: 'holding' })
    expect(present(currentToast()).id).not.toBe(toast)
  })

  it('carries its bar while it holds, changed in place with the count, and leaves without it (EA15d)', () => {
    let told = 0
    const off = subscribeToast(() => told++)
    showStatus('Adding 10 of 60 nodes…')
    const first = currentToast()
    expect(first?.bar).toBeUndefined()
    showStatus('Adding 30 of 60 nodes…', { done: 30, total: 60 })
    expect(currentToast()).toMatchObject({ id: first?.id, status: 'holding', bar: { done: 30, total: 60 } })
    // The same words and the same bar: nothing to tell.
    showStatus('Adding 30 of 60 nodes…', { done: 30, total: 60 })
    expect(told).toBe(2)
    clearStatus('Added 60 nodes')
    expect(currentToast()).toMatchObject({ id: first?.id, text: 'Added 60 nodes', status: 'ended' })
    expect(currentToast()?.bar).toBeUndefined()
    off()
  })

  it('says a failure in place and holds it as a toast of its own kind, 8 s, with no bar (EA15d)', () => {
    showStatus('Removing the tag from 300 of 5,110 nodes…', { done: 300, total: 5110 })
    const first = currentToast()
    clearStatus('Couldn’t remove the tag from 5,110 nodes. Nothing changed. If it happens again, quit Aleph and open it again.', 'failed')
    const failed = currentToast()
    expect(failed).toMatchObject({ id: first?.id, failed: true, actions: [] })
    expect(failed?.status).toBeUndefined()
    expect(failed?.bar).toBeUndefined()
    expect(failed?.text).toMatch(/^Couldn’t remove the tag from 5,110 nodes\. Nothing changed\./)
    expect(TOAST_FAILURE_HOLD_MS).toBe(8000)
  })

  // EA15d part 4: a large write's Cancel rides on its status.
  it('carries its actions while it holds, changed in place only when what they show changes, and leaves without them', () => {
    let told = 0
    const off = subscribeToast(() => {
      told++
    })
    const run = vi.fn()
    showStatus('Removing the tag from 30 of 400 nodes…', undefined, [{ label: 'Cancel', keys: 'Escape', run }])
    const first = currentToast()
    expect(first?.actions.map((a) => a.label)).toEqual(['Cancel'])
    expect(told).toBe(1)
    // The same words and the same button, with a new closure: nothing to tell.
    showStatus('Removing the tag from 30 of 400 nodes…', undefined, [{ label: 'Cancel', keys: 'Escape', run: vi.fn() }])
    expect(told).toBe(1)
    // The button gone, past the last slice: told, in place.
    showStatus('Removing the tag from 400 of 400 nodes…', undefined, [{ label: 'Cancel', keys: 'Escape', run, gone: true }])
    expect(told).toBe(2)
    expect(currentToast()).toMatchObject({ id: first?.id, status: 'holding' })
    expect(currentToast()?.actions[0]?.gone).toBe(true)
    clearStatus('Removed the tag from 400 nodes')
    expect(currentToast()?.actions).toEqual([])
    off()
  })

  it('says a cancel in place and holds it as a toast, with no status, no bar and no action', () => {
    showStatus('Putting everything back…', { done: 30, total: 400 }, [{ label: 'Cancel', keys: 'Escape', run: () => {}, gone: true }])
    const first = currentToast()
    clearStatus('Cancelled. Nothing changed.', 'cancelled')
    const cancelled = currentToast()
    expect(cancelled).toMatchObject({ id: first?.id, text: 'Cancelled. Nothing changed.', actions: [] })
    expect(cancelled?.status).toBeUndefined()
    expect(cancelled?.failed).toBeUndefined()
    expect(cancelled?.bar).toBeUndefined()
  })
})

describe('a failure toast', () => {
  it('carries failed when asked, and a plain toast does not', () => {
    showToast('x', [], { failed: true })
    expect(currentToast()).toMatchObject({ text: 'x', actions: [], failed: true })
    showToast('x')
    expect(currentToast()).not.toHaveProperty('failed')
  })
})

describe('a toast that hears when it leaves (the Undo notice of a held stop)', () => {
  it('hears it once when its time ends, and once when another toast takes its place, a status among them', () => {
    const left = vi.fn()
    const notice = showToast('Stopped sharing Trip plan', [], { left })
    expect(present(currentToast())).not.toHaveProperty('answered')
    dismissToast(notice)
    dismissToast(notice)
    expect(left).toHaveBeenCalledTimes(1)
    const again = vi.fn()
    showToast('Deleted Trip plan and stopped sharing it', [], { left: again })
    showToast('Link copied')
    expect(again).toHaveBeenCalledTimes(1)
    const third = vi.fn()
    showToast('Stopped sharing Trip plan', [], { left: third })
    showStatus('Adding 10 of 60 nodes…')
    expect(third).toHaveBeenCalledTimes(1)
  })

  it('hears nothing while it shows, also when it took the place of a status', () => {
    showStatus('Adding 10 of 60 nodes…')
    const left = vi.fn()
    showToast('Stopped sharing Trip plan', [], { left })
    expect(left).not.toHaveBeenCalled()
    expect(currentToast()).toMatchObject({ text: 'Stopped sharing Trip plan' })
  })
})
