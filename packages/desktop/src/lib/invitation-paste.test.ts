import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { formatInviteLink, formatLinkPart } from '@aleph/shared'

const opened = vi.hoisted(() => ({ links: [] as string[], heard: true, handed: [] as string[], taken: true, on: true }))
vi.mock('./shared-ipc.js', () => ({
  joinFromCapture: (link: string) => {
    opened.handed.push(link)
    return Promise.resolve(opened.taken)
  },
}))
vi.mock('../services/identity-service.js', () => ({ identityAvailable: () => opened.on }))
vi.mock('./sharing-dialogs.js', () => ({
  arriveByLink: (link: string) => {
    opened.links.push(link)
    return Promise.resolve()
  },
  joinCanOpen: () => opened.heard,
}))

const { guardInvitations, takeInvitationPaste } = await import('./invitation-paste.js')

// An invented invitation: a relay on this computer, and keys of hex.
const LINK = formatInviteLink({
  relay: 'ws://localhost:4010/v1/relay',
  node: 'a'.repeat(64),
  invite: 'b'.repeat(32),
  secret: 'c'.repeat(64),
})

/** A paste event holding `text`, as the window hands one to a surface. */
function pasteOf(text: string, type = 'text/plain') {
  const data = new Map([[type, text]])
  return {
    clipboardData: { getData: (type: string) => data.get(type) ?? '' },
    target: document.body,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  }
}

describe('an invitation link in a paste (#2303)', () => {
  it('takes a paste that holds one: the Join window opens with it, and nothing lands', () => {
    opened.links = []
    const e = pasteOf(`Ana sent this: ${LINK}`)
    expect(takeInvitationPaste(e)).toBe(true)
    expect(e.preventDefault).toHaveBeenCalled()
    expect(opened.links).toEqual([LINK])
  })

  it('leaves any other paste to its surface', () => {
    opened.links = []
    const e = pasteOf('Book the ferry')
    expect(takeInvitationPaste(e)).toBe(false)
    expect(e.preventDefault).not.toHaveBeenCalled()
    expect(opened.links).toEqual([])
  })

  /** A paste of `LINK` on a row of a window that draws no Join window, as quick capture's; the row, once the main process has answered. */
  async function pasteWithNoJoinHere(taken: boolean): Promise<HTMLElement> {
    Object.assign(opened, { links: [], handed: [], heard: false, taken })
    const row = document.body.appendChild(document.createElement('div'))
    row.className = 'outline-item-row'
    const e = { ...pasteOf(LINK), target: row }
    expect(takeInvitationPaste(e)).toBe(true)
    expect(e.preventDefault).toHaveBeenCalled()
    await Promise.resolve()
    opened.heard = true
    row.remove()
    return row
  }

  it('hands the link to the main window where this one draws no Join window, and lands nothing (#2414)', async () => {
    const row = await pasteWithNoJoinHere(true)
    expect(opened.handed).toEqual([LINK])
    expect(opened.links).toEqual([])
    expect(row.hasAttribute('data-bell')).toBe(false)
  })

  it('rings the row’s bell where no window takes the link, as with sharing off', async () => {
    const row = await pasteWithNoJoinHere(false)
    expect(opened.links).toEqual([])
    expect(row.hasAttribute('data-bell')).toBe(true)
  })
})

describe('an invitation link anywhere in the window (#2413)', () => {
  /** A real event of `type` at `target`, its data holding `text` as `mime`. */
  function fire(target: Element, type: 'paste' | 'drop', text: string, mime = 'text/plain') {
    const data = new Map([[mime, text]])
    const e = new Event(type, { bubbles: true, cancelable: true })
    const transfer = { getData: (t: string) => data.get(t) ?? '' }
    Object.defineProperty(e, type === 'paste' ? 'clipboardData' : 'dataTransfer', { value: transfer })
    const reached = vi.fn()
    target.addEventListener(type, reached)
    target.dispatchEvent(e)
    return { e, reached }
  }

  it('takes a paste into a plain field, a tag picker’s or a rename field’s, and the field hears nothing', () => {
    opened.links = []
    const stop = guardInvitations(window)
    const input = document.body.appendChild(document.createElement('input'))
    const { e, reached } = fire(input, 'paste', `Ana sent this: ${LINK}`)
    expect(e.defaultPrevented).toBe(true)
    expect(reached).not.toHaveBeenCalled()
    expect(opened.links).toEqual([LINK])
    stop()
    input.remove()
  })

  it('leaves the Join window’s own field a link to take, and any other paste to its field', () => {
    opened.links = []
    const stop = guardInvitations(window)
    const label = document.body.appendChild(document.createElement('label'))
    label.setAttribute('data-takes-invitation', '')
    const field = label.appendChild(document.createElement('input'))
    expect(fire(field, 'paste', LINK).e.defaultPrevented).toBe(false)
    const input = document.body.appendChild(document.createElement('input'))
    expect(fire(input, 'paste', 'Book the ferry').e.defaultPrevented).toBe(false)
    expect(opened.links).toEqual([])
    stop()
    label.remove()
    input.remove()
  })

  it('takes a drop of text holding a link onto a row, as plain text or HTML, and drops nothing', () => {
    opened.links = []
    const stop = guardInvitations(window)
    const row = document.body.appendChild(document.createElement('div'))
    row.contentEditable = 'true'
    const plain = fire(row, 'drop', `Trip plan ${LINK}`)
    expect(plain.e.defaultPrevented).toBe(true)
    expect(plain.reached).not.toHaveBeenCalled()
    const html = fire(row, 'drop', `<a href="${LINK.replaceAll('&', '&amp;')}">the Trip plan</a>`, 'text/html')
    expect(html.e.defaultPrevented).toBe(true)
    expect(fire(row, 'drop', 'Book the ferry').e.defaultPrevented).toBe(false)
    expect(opened.links).toEqual([LINK, LINK])
    stop()
    row.remove()
  })

  it('reads a paste that carries HTML alone', () => {
    opened.links = []
    const e = pasteOf(`<p>Ana sent <a href="${LINK.replaceAll('&', '&amp;')}">this</a></p>`, 'text/html')
    expect(takeInvitationPaste(e)).toBe(true)
    expect(opened.links).toEqual([LINK])
  })
})

describe('a node’s private link (network 2b)', () => {
  const PRIVATE = `https://aleph.example/@ana/ab000000-0000-4000-a000-000000000001#${formatLinkPart({ secret: new Uint8Array(32).fill(7), fingerprint: new Uint8Array(16).fill(8) })}`
  let stop: () => void = () => undefined

  beforeEach(() => {
    Object.assign(opened, { links: [], handed: [], heard: true, on: true })
    stop = guardInvitations(window)
  })
  afterEach(() => {
    stop()
    document.body.replaceChildren()
  })

  /** A paste or a drop of `text` at `html`'s element marked `id="at"`; whether its surface was left to take it. */
  function lands(html: string, type: 'paste' | 'drop', text: string, mime = 'text/plain'): boolean {
    document.body.replaceChildren(...new DOMParser().parseFromString(html, 'text/html').body.children)
    const e = new Event(type, { bubbles: true, cancelable: true })
    Object.defineProperty(e, type === 'paste' ? 'clipboardData' : 'dataTransfer', { value: { getData: (asked: string) => (asked === mime ? text : '') } })
    const at = document.getElementById('at')
    if (at === null) throw new Error('nothing to land on')
    at.dispatchEvent(e)
    return !e.defaultPrevented
  }
  const row = (inside = ''): string => `<div id="at" class="block-editor-input" contenteditable="true">${inside}</div>`

  it('opens the node where it is pasted or dropped alone on an empty row', () => {
    expect(lands(row(), 'paste', `${PRIVATE}\n`)).toBe(false)
    expect(lands(row('<br>'), 'paste', `aleph://link?to=${encodeURIComponent(PRIVATE)}`)).toBe(false)
    expect(lands('<div id="at" class="outline-item-row outline-item-add-row"></div>', 'paste', PRIVATE)).toBe(false)
    expect(lands(row(), 'drop', PRIVATE, 'text/uri-list')).toBe(false)
    expect(opened.links).toEqual([PRIVATE, `aleph://link?to=${encodeURIComponent(PRIVATE)}`, PRIVATE, PRIVATE])
  })

  it('stays as text in a sentence, in a row that holds something, and in a field', () => {
    expect(lands(row(), 'paste', `Ana’s plan: ${PRIVATE}`)).toBe(true)
    expect(lands(row('Ana’s plan: '), 'paste', PRIVATE)).toBe(true)
    expect(lands(row('<img alt="">'), 'paste', PRIVATE)).toBe(true)
    expect(lands('<input id="at">', 'paste', PRIVATE)).toBe(true)
    expect(lands('<input id="at">', 'drop', PRIVATE)).toBe(true)
    expect(lands(row('Ana’s plan: '), 'drop', PRIVATE)).toBe(true)
    expect(lands(row(), 'paste', PRIVATE.split('#')[0] ?? '')).toBe(true)
    expect(opened.links).toEqual([])
  })

  it('opens the node from Network wherever no text is, and from any page where it is dropped', () => {
    expect(lands('<div class="network-view"></div><div id="at"></div>', 'paste', PRIVATE)).toBe(false)
    expect(lands(`<div class="network-view">${row('Trip plan')}</div>`, 'paste', PRIVATE)).toBe(true)
    expect(lands('<div id="at"></div>', 'paste', PRIVATE)).toBe(true)
    expect(lands('<div id="at"></div>', 'drop', PRIVATE)).toBe(false)
    expect(opened.links).toEqual([PRIVATE, PRIVATE])
  })

  it('goes to the Join window’s field as text, to the main window from quick capture, and nowhere with sharing off', () => {
    expect(lands('<label data-takes-invitation=""><input id="at"></label>', 'paste', PRIVATE)).toBe(true)
    opened.heard = false
    expect(lands(row(), 'paste', PRIVATE)).toBe(false)
    expect(opened.handed).toEqual([PRIVATE])
    opened.on = false
    expect(lands(row(), 'paste', PRIVATE)).toBe(true)
    expect(opened.links).toEqual([])
  })
})
