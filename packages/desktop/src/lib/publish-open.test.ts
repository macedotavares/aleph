import { describe, expect, it, vi } from 'vitest'
import { onPublishOpen, openPublish } from './publish-open.js'

describe('openPublish', () => {
  it('tells the listener the node, and where to open, until it stops hearing', () => {
    const listener = vi.fn()
    const stop = onPublishOpen(listener)
    openPublish('a', 'share')
    openPublish('b', 'take-down')
    openPublish('c', 'share', { domain: 'instance.test', askHandle: true })
    stop()
    openPublish('d', 'share')
    expect(listener.mock.calls).toEqual([
      [{ blockId: 'a', at: 'share' }],
      [{ blockId: 'b', at: 'take-down' }],
      [{ blockId: 'c', at: 'share', domain: 'instance.test', askHandle: true }],
    ])
  })
})
