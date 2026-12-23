import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from '@testing-library/react'
import type { IdentityView, IncomingRequest } from '@aleph/shared'
import { OPEN_SETTINGS_EVENT, type OpenSettingsDetail } from '../lib/open-settings.js'

// The identity view in a component, and the toast on a computer that holds
// the key (docs/plans/n1-identity.md, 4.6), on a fake bridge.

const REQUEST: IncomingRequest = {
  device: 'cd'.repeat(32),
  name: 'Bea’s laptop',
  platform: 'mac',
  requestedAt: '2026-12-23T10:00:00Z',
  expiresAt: '2026-12-23T10:30:00Z',
  triesLeft: 5,
}
const ready = (requests: IncomingRequest[]): IdentityView => ({
  available: true,
  status: 'ready',
  keyStore: 'system',
  locked: false,
  person: 'a'.repeat(64),
  holdsKey: true,
  holders: 1,
  sheetConfirmed: true,
  canShare: true,
  devices: [],
  requests,
})

let answer: IdentityView
let changed: Array<() => void>
const settle = async (): Promise<void> => {
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))
}

beforeEach(() => {
  vi.resetModules()
  answer = { available: false }
  changed = []
  vi.stubGlobal('aleph', {
    identityState: () => Promise.resolve(answer),
    onIdentityChanged: (callback: () => void) => {
      changed.push(callback)
      return () => {}
    },
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useIdentity', () => {
  it('gives the view as the main process last told it', async () => {
    // A fresh module registry gives the hook a fresh React, so the renderer comes from the same one.
    const { useIdentity } = await import('./useIdentity.js')
    const { render, act: freshAct } = await import('@testing-library/react')
    const seen: IdentityView[] = []
    function Probe() {
      seen.push(useIdentity())
      return null
    }
    answer = ready([])
    render(<Probe />)
    await freshAct(() => new Promise((resolve) => setTimeout(resolve, 0)))
    expect(seen[0]).toEqual({ available: false })
    expect(seen.at(-1)).toEqual(ready([]))
  })
})

describe('followIdentity', () => {
  // The window in front tells of a request (jsdom's document never has focus of its own).
  beforeEach(() => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows a toast for a request that appears, once, with a Review action that opens the Identity page', async () => {
    // The toast module the hook imports is the one this test reads: a fresh one with the hook.
    const toast = await import('../lib/toast.js')
    const { followIdentity } = await import('./useIdentity.js')
    const stop = followIdentity()
    await settle()
    expect(toast.currentToast()).toBeNull()
    answer = ready([REQUEST])
    act(() => {
      changed[0]?.()
    })
    await settle()
    const shown = toast.currentToast()
    expect(shown).toMatchObject({ text: 'Bea’s laptop asks to join your devices.', actions: [{ label: 'Review' }] })
    // The same request seen again is not told again.
    if (shown !== null) toast.dismissToast(shown.id)
    act(() => {
      changed[0]?.()
    })
    await settle()
    expect(toast.currentToast()).toBeNull()
    // Review opens Settings at the Identity page.
    const opened: OpenSettingsDetail[] = []
    const hear = (event: Event): void => {
      opened.push((event as CustomEvent<OpenSettingsDetail>).detail)
    }
    window.addEventListener(OPEN_SETTINGS_EVENT, hear)
    shown?.actions[0]?.run()
    window.removeEventListener(OPEN_SETTINGS_EVENT, hear)
    expect(opened).toEqual([{ section: 'identity', row: '' }])
    stop()
  })

  it('tells of a request already waiting at the first answer, and of a second one that arrives later', async () => {
    const toast = await import('../lib/toast.js')
    const { followIdentity } = await import('./useIdentity.js')
    answer = ready([REQUEST])
    const stop = followIdentity()
    await settle()
    expect(toast.currentToast()?.text).toBe('Bea’s laptop asks to join your devices.')
    const later = { ...REQUEST, device: 'ef'.repeat(32), name: 'Cai’s desktop' }
    answer = ready([REQUEST, later])
    act(() => {
      changed[0]?.()
    })
    await settle()
    expect(toast.currentToast()?.text).toBe('Cai’s desktop asks to join your devices.')
    stop()
  })

  it('shows the toast only in the window that has focus, so two open windows don’t both show it', async () => {
    const toast = await import('../lib/toast.js')
    const { followIdentity } = await import('./useIdentity.js')
    const focus = vi.mocked(document.hasFocus).mockReturnValue(false)
    answer = ready([REQUEST])
    const stop = followIdentity()
    await settle()
    expect(toast.currentToast()).toBeNull()
    // The request this window saw while in the back is not told later; a new one, with the window in front, is.
    focus.mockReturnValue(true)
    const later = { ...REQUEST, device: 'ef'.repeat(32), name: 'Cai’s desktop' }
    answer = ready([REQUEST, later])
    act(() => {
      changed[0]?.()
    })
    await settle()
    expect(toast.currentToast()?.text).toBe('Cai’s desktop asks to join your devices.')
    stop()
  })

  it('shows nothing where there is no identity, or on a computer that is not ready', async () => {
    const toast = await import('../lib/toast.js')
    const { followIdentity } = await import('./useIdentity.js')
    answer = { available: true, status: 'none', keyStore: 'system', locked: false, workspaceOpen: true, folderIdentity: null, request: null }
    const stop = followIdentity()
    await settle()
    expect(toast.currentToast()).toBeNull()
    stop()
  })
})
