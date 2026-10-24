import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChangeSet } from '@aleph/shared'
import { bridgeBump, bridgeHear, bridgeNotify, bridgeRefresh, heardSeq, resetHeard, setBumpBridge, whenHeard, type LandingBridge } from './data-version-bridge.js'

function spyBridge(): LandingBridge & { bump: ReturnType<typeof vi.fn>; hear: ReturnType<typeof vi.fn>; notify: ReturnType<typeof vi.fn> } {
  return { bump: vi.fn(), hear: vi.fn(), notify: vi.fn() }
}

const changeSet = (seq: number): ChangeSet => ({
  seq, from: [], blocks: [], lists: [], places: [], tags: [], tagNames: [], fields: [], refs: [], queries: [], globals: [],
})

// Reset the bridge between tests so leakage from one test doesn't
// silently make a later test pass with someone else's spy.
afterEach(() => {
  setBumpBridge(null)
  resetHeard()
})

describe('data-version-bridge', () => {
  it('forwards topic bumps to the registered bridge', () => {
    const spy = spyBridge()
    setBumpBridge(spy)

    bridgeBump(['block:abc'])

    expect(spy.bump).toHaveBeenCalledTimes(1)
    expect(spy.bump).toHaveBeenCalledWith(['block:abc'], undefined, undefined)
  })

  // A write's side effect on a list that may be off screen asks for a lazy
  // bump (cff2771, the Library's filing), and the bridge passes it on.
  it('forwards a lazy bump with its option', () => {
    const spy = spyBridge()
    setBumpBridge(spy)

    bridgeBump(['children:lib'], { lazy: true })

    expect(spy.bump).toHaveBeenCalledWith(['children:lib'], undefined, { lazy: true })
  })

  // The service layer's side effects refresh their topics and leave the
  // change sets to the edit's own bump (EA6).
  it('forwards a refresh as a bump alongside the edit', () => {
    const spy = spyBridge()
    setBumpBridge(spy)

    bridgeRefresh(['children:lib'], { lazy: true })

    expect(spy.bump).toHaveBeenCalledWith(['children:lib'], undefined, { lazy: true, alongside: true })
  })

  it('forwards a no-arg bump: an edit landing what it changed', () => {
    const spy = spyBridge()
    setBumpBridge(spy)

    bridgeBump()

    expect(spy.bump).toHaveBeenCalledTimes(1)
    expect(spy.bump).toHaveBeenCalledWith(undefined, undefined, undefined)
  })

  it('notifies without landing', () => {
    const spy = spyBridge()
    setBumpBridge(spy)

    bridgeNotify(['graph-changed'])

    expect(spy.notify).toHaveBeenCalledWith(['graph-changed'])
    expect(spy.bump).not.toHaveBeenCalled()
  })

  it('replaces the previously-registered bridge on re-register', () => {
    const first = spyBridge()
    const second = spyBridge()
    setBumpBridge(first)
    setBumpBridge(second)

    bridgeBump(['t1'])

    expect(first.bump).not.toHaveBeenCalled()
    expect(second.bump).toHaveBeenCalledOnce()
  })

  it('is a safe no-op before any Provider has mounted', () => {
    // Module-init state: no bridge registered yet (a service's first
    // bridgeBump could fire before the Provider's effect runs).
    setBumpBridge(null)
    expect(() => bridgeBump(['anything'])).not.toThrow()
    expect(() => bridgeHear(changeSet(1), true)).not.toThrow()
  })

  it('hears change sets before a provider mounts, and a bump waiting for one goes once it is heard', async () => {
    bridgeHear(changeSet(3), true)
    expect(heardSeq()).toBe(3)
    let waited = false
    const wait = whenHeard(5).then(() => { waited = true })
    await Promise.resolve()
    expect(waited).toBe(false)

    const spy = spyBridge()
    setBumpBridge(spy)
    // The provider queues the change set before the bump waiting for it lands.
    spy.hear.mockImplementation(() => expect(waited).toBe(false))
    bridgeHear(changeSet(5), false)
    await wait
    expect(waited).toBe(true)
    expect(spy.hear).toHaveBeenCalledWith(changeSet(5), false)
    // One heard already goes at once.
    await whenHeard(4)
  })
})
