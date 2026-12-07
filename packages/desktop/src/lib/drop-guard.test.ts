// A drag let go where nothing takes it does nothing (S1, ./drop-guard.ts).

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { guardDrops } from './drop-guard.js'
import { present } from '@aleph/shared'

const fire = (target: Element, type: string, dataTransfer: { dropEffect: string } | null = { dropEffect: 'copy' }) => {
  const event = new Event(type, { bubbles: true, cancelable: true }) as Event & { dataTransfer: unknown }
  Object.defineProperty(event, 'dataTransfer', { value: dataTransfer })
  target.dispatchEvent(event)
  return event
}

let remove: () => void
beforeEach(() => {
  document.body.innerHTML = `
    <nav class="sidebar"><span class="label">Home</span></nav>
    <div class="taker"></div>
    <div contenteditable="true"><span class="typed">words</span></div>
    <textarea></textarea>`
  remove = guardDrops(window)
})
afterEach(() => {
  remove()
  document.body.innerHTML = ''
})

describe('guardDrops', () => {
  it('cancels a drag over a place that takes nothing, its drop too, with the no-drop cursor', () => {
    const label = present(document.querySelector('.label'))
    const data = { dropEffect: 'copy' }
    expect(fire(label, 'dragenter', data).defaultPrevented).toBe(true)
    expect(fire(label, 'dragover', data).defaultPrevented).toBe(true)
    expect(data.dropEffect).toBe('none')
    expect(fire(label, 'drop').defaultPrevented).toBe(true)
    // A drag with no data still goes nowhere.
    expect(fire(label, 'dragover', null).defaultPrevented).toBe(true)
  })

  it('leaves a place that takes the drop to say so', () => {
    const taker = present(document.querySelector('.taker'))
    taker.addEventListener('dragover', (e) => {
      e.preventDefault()
      ;(e as Event & { dataTransfer: { dropEffect: string } }).dataTransfer.dropEffect = 'copy'
    })
    const data = { dropEffect: 'move' }
    fire(taker, 'dragover', data)
    expect(data.dropEffect).toBe('copy')
  })

  it('leaves an editor to take text as typing does', () => {
    for (const editor of [present(document.querySelector('.typed')), present(document.querySelector('textarea'))]) {
      expect(fire(editor, 'dragover').defaultPrevented).toBe(false)
      expect(fire(editor, 'drop').defaultPrevented).toBe(false)
    }
  })

  it('is gone once removed', () => {
    remove()
    expect(fire(present(document.querySelector('.label')), 'dragover').defaultPrevented).toBe(false)
    remove = () => {}
  })
})
