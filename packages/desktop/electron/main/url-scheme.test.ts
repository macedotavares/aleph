import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { format } from 'node:util'
import { formatInviteLink } from '@aleph/shared'

// The links the OS hands the app (./url-scheme.ts): a node's link opens the
// node, and an invitation to a shared node goes to the front window where
// sharing is on. An invitation is a secret, so nothing here may log one.

vi.mock('electron', () => ({ app: { on: () => undefined, isPackaged: false, getName: () => 'Aleph Dev', setAsDefaultProtocolClient: () => true } }))

import { openUrl, takeOpenUrl, urlInArgv, type UrlSchemeHost } from './url-scheme'

const BLOCK = '019b5a10-0000-7000-8000-00000000b001'
const INVITATION = formatInviteLink({ relay: 'wss://relay.example/v1/relay', node: 'ab'.repeat(32), invite: 'cd'.repeat(16), secret: 'ef'.repeat(32) })

let lines: string[] = []

beforeEach(() => {
  lines = []
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      lines.push(format(...args))
    })
  }
})

afterEach(() => {
  takeOpenUrl()
  vi.restoreAllMocks()
})

interface TestWindow {
  webContents: { isLoading: () => boolean; send: (channel: string, ...args: unknown[]) => void }
}

/** A host with one window, or none, and what the window was sent. */
function host(options: { window?: 'ready' | 'loading' | 'none'; joins?: boolean } = {}) {
  const sent: Array<[string, unknown]> = []
  const revealed: TestWindow[] = []
  const win: TestWindow = {
    webContents: {
      isLoading: () => options.window === 'loading',
      send: (channel, value) => {
        sent.push([channel, value])
      },
    },
  }
  const made: UrlSchemeHost<TestWindow> = {
    frontWindow: () => (options.window === 'none' ? undefined : win),
    reveal: (shown) => revealed.push(shown),
    joins: () => options.joins ?? true,
  }
  return { made, sent, revealed }
}

describe('a link from the OS', () => {
  it('a node’s link opens the node in the front window', () => {
    const { made, sent, revealed } = host()
    openUrl(`aleph://id/${BLOCK}`, made)
    expect(sent).toEqual([['aleph:open-block', BLOCK]])
    expect(revealed).toHaveLength(1)
  })

  it('an invitation goes to the front window whole, on a channel of its own', () => {
    const { made, sent, revealed } = host()
    openUrl(INVITATION, made)
    expect(sent).toEqual([['sharing:join-link', INVITATION]])
    expect(revealed).toHaveLength(1)
  })

  it('an invitation is dropped where sharing is off, and a node’s link still opens', () => {
    const { made, sent } = host({ joins: false })
    openUrl(INVITATION, made)
    expect(sent).toEqual([])
    expect(takeOpenUrl()).toBeNull()
    openUrl(`aleph://id/${BLOCK}`, made)
    expect(sent).toEqual([['aleph:open-block', BLOCK]])
  })

  it('a link that came before a window could hear it waits for the window, once', () => {
    for (const window of ['none', 'loading'] as const) {
      const { made, sent } = host({ window })
      openUrl(INVITATION, made)
      expect(sent).toEqual([])
      expect(takeOpenUrl()).toBe(INVITATION)
      expect(takeOpenUrl()).toBeNull()
    }
  })

  it('anything else is dropped: another scheme, a link out of its form, an invitation with a part missing', () => {
    const { made, sent } = host()
    for (const url of ['https://example.org/', 'aleph://id/one/two', 'aleph://join?r=wss%3A%2F%2Frelay.example', INVITATION.slice(0, -1)]) openUrl(url, made)
    expect(sent).toEqual([])
    expect(takeOpenUrl()).toBeNull()
  })

  it('logs no link, whatever comes of it', () => {
    openUrl(INVITATION, host().made)
    openUrl(INVITATION, host({ joins: false }).made)
    openUrl(INVITATION, host({ window: 'none' }).made)
    openUrl(INVITATION.slice(0, -1), host().made)
    expect(lines).toEqual([])
  })

  it('is found among a second launch’s arguments', () => {
    expect(urlInArgv(['/Applications/Aleph.app', '--flag', INVITATION])).toBe(INVITATION)
    expect(urlInArgv(['/Applications/Aleph.app'])).toBeNull()
  })
})
