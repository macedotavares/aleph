import { afterEach, describe, expect, it, vi } from 'vitest'
import { bridgeBump, setBumpBridge } from './data-version-bridge.js'

// Reset the bridge between tests so leakage from one test doesn't
// silently make a later test pass with someone else's spy.
afterEach(() => {
  setBumpBridge(() => {})
})

describe('data-version-bridge', () => {
  it('forwards topic bumps to the registered fn', () => {
    const spy = vi.fn()
    setBumpBridge(spy)

    bridgeBump(['block:abc'])

    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith(['block:abc'], undefined, undefined)
  })

  // A write's side effect on a list that may be off screen asks for a lazy
  // bump (cff2771, the Library's filing), and the bridge passes it on.
  it('forwards a lazy bump with its option', () => {
    const spy = vi.fn()
    setBumpBridge(spy)

    bridgeBump(['children:lib'], { lazy: true })

    expect(spy).toHaveBeenCalledWith(['children:lib'], undefined, { lazy: true })
  })

  it('forwards no-arg bumps as a global bump', () => {
    const spy = vi.fn()
    setBumpBridge(spy)

    bridgeBump()

    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith(undefined, undefined, undefined)
  })

  it('replaces the previously-registered fn on re-register', () => {
    const first = vi.fn()
    const second = vi.fn()
    setBumpBridge(first)
    setBumpBridge(second)

    bridgeBump(['t1'])

    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledOnce()
  })

  it('is a safe no-op before any Provider has mounted', () => {
    // Module-init state: no bridge registered yet (the afterEach reset
    // installs a noop, but the very first bridgeBump from a service
    // could fire before the Provider's effect runs). The test asserts
    // we don't throw.
    setBumpBridge(undefined as unknown as (topics?: string[]) => void)
    expect(() => bridgeBump(['anything'])).not.toThrow()
  })
})
