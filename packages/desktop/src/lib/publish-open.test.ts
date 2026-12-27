import { describe, expect, it, vi } from 'vitest'
import { onPublishOpen, openPublish } from './publish-open.js'

describe('openPublish', () => {
  it('tells the listener the node, and where to open, until it stops hearing', () => {
    const listener = vi.fn()
    const stop = onPublishOpen(listener)
    openPublish('a')
    openPublish('b', 'unpublish')
    openPublish('c', undefined, 'instance.test')
    stop()
    openPublish('d')
    expect(listener.mock.calls).toEqual([[{ blockId: 'a' }], [{ blockId: 'b', at: 'unpublish' }], [{ blockId: 'c', domain: 'instance.test' }]])
  })
})
