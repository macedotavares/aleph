import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { format } from 'node:util'
import { alephLinkTo, formatInviteLink, formatLinkPart } from '@aleph/shared'

// The links the OS hands the app (./url-scheme.ts): a node's link opens the
// node, and an invitation to a shared node goes to the front window where
// sharing is on. An invitation is a secret, so nothing here may log one.

vi.mock('electron', () => ({ app: { on: () => undefined, isPackaged: false, getName: () => 'Aleph Dev', setAsDefaultProtocolClient: () => true } }))

import { openPastedInvitation, openUrl, takeOpenUrl, urlInArgv, type PastedLinkHost, type UrlSchemeHost } from './url-scheme'

const BLOCK = '019b5a10-0000-7000-8000-00000000b001'
const INVITATION = formatInviteLink({ relay: 'wss://relay.example/v1/relay', node: 'ab'.repeat(32), invite: 'cd'.repeat(16), secret: 'ef'.repeat(32) })

/** The address a private link's page gives Aleph, its part invented. */
const PRIVATE = alephLinkTo(
  `https://aleph.example/@ana/${BLOCK}#${formatLinkPart({ secret: new Uint8Array(32).fill(7), fingerprint: new Uint8Array(16).fill(8) })}`,
)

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
  webContents: { isLoading: () => boolean; isLoadingMainFrame: () => boolean; send: (channel: string, ...args: unknown[]) => void }
}

/** A host with one window, or none, and what the window was sent. `embed`: the page is up, and a frame inside it is loading. */
function host(options: { window?: 'ready' | 'loading' | 'embed' | 'none'; joins?: boolean } = {}) {
  const sent: Array<[string, unknown]> = []
  const revealed: TestWindow[] = []
  const win: TestWindow = {
    webContents: {
      isLoading: () => options.window === 'loading' || options.window === 'embed',
      isLoadingMainFrame: () => options.window === 'loading',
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

/** The host a link pasted in quick capture takes, and what was asked of it. */
function pasteHost(options: Parameters<typeof host>[0] & { opened?: boolean } = {}) {
  const base = host(options)
  const asked = { window: 0, activate: 0 }
  const made: PastedLinkHost<TestWindow> = {
    ...base.made,
    opened: () => options.opened ?? true,
    openWindow: () => {
      asked.window++
    },
    activate: () => {
      asked.activate++
    },
  }
  return { ...base, made, asked }
}

describe('an invitation pasted in quick capture (#2414)', () => {
  it('goes to the front window, which is revealed and Aleph put in front', () => {
    const { made, sent, revealed, asked } = pasteHost()
    expect(openPastedInvitation(INVITATION, made)).toBe(true)
    expect(sent).toEqual([['sharing:join-link', INVITATION]])
    expect(revealed).toHaveLength(1)
    expect(asked).toEqual({ window: 0, activate: 1 })
    expect(takeOpenUrl()).toBeNull()
  })

  it('with every window shut, is kept for the window it opens', () => {
    const { made, sent, asked } = pasteHost({ window: 'none' })
    expect(openPastedInvitation(INVITATION, made)).toBe(true)
    expect(sent).toEqual([])
    expect(asked).toEqual({ window: 1, activate: 1 })
    expect(takeOpenUrl()).toBe(INVITATION)
  })

  it('waits for a window still loading, and for a workspace still opening, whose window comes forward', () => {
    const loading = pasteHost({ window: 'loading' })
    expect(openPastedInvitation(INVITATION, loading.made)).toBe(true)
    expect(loading.sent).toEqual([])
    expect(takeOpenUrl()).toBe(INVITATION)

    const opening = pasteHost({ opened: false })
    expect(openPastedInvitation(INVITATION, opening.made)).toBe(true)
    expect(opening.sent).toEqual([])
    expect(opening.revealed).toHaveLength(1)
    expect(takeOpenUrl()).toBe(INVITATION)
  })

  it('is refused where sharing is off, and so is any link but an invitation; nothing is kept, shown or logged', () => {
    const off = pasteHost({ joins: false, window: 'none' })
    expect(openPastedInvitation(INVITATION, off.made)).toBe(false)
    const other = pasteHost()
    for (const url of [`aleph://id/${BLOCK}`, 'https://example.org/']) expect(openPastedInvitation(url, other.made)).toBe(false)
    for (const { sent, revealed, asked } of [off, other]) expect([sent, revealed, asked]).toEqual([[], [], { window: 0, activate: 0 }])
    expect(takeOpenUrl()).toBeNull()
    openPastedInvitation(INVITATION, pasteHost().made)
    openPastedInvitation(INVITATION, pasteHost({ window: 'none' }).made)
    expect(lines).toEqual([])
  })
})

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

  it('a node’s private link goes the way an invitation does, from its page and from quick capture, and is logged nowhere', () => {
    const { made, sent } = host()
    openUrl(PRIVATE, made)
    const pasted = pasteHost()
    expect(openPastedInvitation(PRIVATE, pasted.made)).toBe(true)
    for (const heard of [sent, pasted.sent]) expect(heard).toEqual([['sharing:join-link', PRIVATE]])
    openUrl(PRIVATE, host({ window: 'loading' }).made)
    expect(takeOpenUrl()).toBe(PRIVATE)
    openUrl(PRIVATE, host({ joins: false }).made)
    openUrl(PRIVATE.slice(0, -1), host({ window: 'none' }).made)
    expect(takeOpenUrl()).toBeNull()
    expect(lines).toEqual([])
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

  it('opens at once while a web embed on the page is still loading, and nothing is kept (#2429)', () => {
    const { made, sent } = host({ window: 'embed' })
    openUrl(INVITATION, made)
    openUrl(`aleph://id/${BLOCK}`, made)
    expect(sent).toEqual([
      ['sharing:join-link', INVITATION],
      ['aleph:open-block', BLOCK],
    ])
    expect(takeOpenUrl()).toBeNull()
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
