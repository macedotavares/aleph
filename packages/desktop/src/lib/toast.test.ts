import { afterEach, describe, expect, it } from 'vitest'
import { clearStatus, currentToast, dismissToast, showStatus, showToast, subscribeToast } from './toast.js'

afterEach(() => {
  const left = currentToast()
  if (left !== null) dismissToast(left.id)
})

describe('a status line in the toast', () => {
  it('holds one line whose text changes in place, and leaves when its work ends, with its last words', () => {
    let told = 0
    const off = subscribeToast(() => told++)
    showStatus('Adding 10 of 60 nodes…')
    const first = currentToast()!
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
    expect(currentToast()!.status).toBeUndefined()
    showStatus('Deleting 9 of 40 nodes…')
    expect(currentToast()).toMatchObject({ text: 'Deleting 9 of 40 nodes…', status: 'holding' })
    expect(currentToast()!.id).not.toBe(toast)
  })
})
