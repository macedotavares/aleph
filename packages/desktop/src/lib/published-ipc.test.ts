import { afterEach, describe, expect, it, vi } from 'vitest'
import * as wrappers from './published-ipc'

// One wrapper a channel (docs/plans/n4-publish.md, 4.11), over the bridge's
// method of the same name: a fake bridge says which was called, and with what.

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the publishing wrappers', () => {
  it('each calls the bridge’s method of its name with its arguments', () => {
    const calls: unknown[][] = []
    const aleph = new Proxy(
      {},
      {
        get:
          (_target, name) =>
          (...args: unknown[]) =>
            calls.push([name, ...args]),
      },
    )
    vi.stubGlobal('window', { aleph })
    // `publishingOfferedHere` reads a flag the main process handed over and calls no channel; the next case holds it.
    const names = Object.keys(wrappers)
      .filter((name) => name !== 'publishingOfferedHere')
      .sort()
    expect(names).toHaveLength(16)
    for (const name of names) {
      const wrapper = wrappers[name as keyof typeof wrappers] as (...args: unknown[]) => unknown
      const args = Array.from({ length: wrapper.length }, (_, i) => `argument ${i}`)
      wrapper(...args)
      expect(calls.at(-1)).toEqual([name, ...args])
    }
  })

  it('says publishing is offered only when the bridge says so, and asks nothing', () => {
    vi.stubGlobal('window', { aleph: { publishing: true } })
    expect(wrappers.publishingOfferedHere()).toBe(true)
    vi.stubGlobal('window', { aleph: { publishing: false } })
    expect(wrappers.publishingOfferedHere()).toBe(false)
    vi.stubGlobal('window', {})
    expect(wrappers.publishingOfferedHere()).toBe(false)
  })
})
