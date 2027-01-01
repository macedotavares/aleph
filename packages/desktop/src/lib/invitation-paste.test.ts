import { describe, expect, it, vi } from 'vitest'
import { formatInviteLink } from '@aleph/shared'

const opened = vi.hoisted(() => ({ links: [] as string[], heard: true }))
vi.mock('./sharing-dialogs.js', () => ({
  openJoin: (link: string) => {
    opened.links.push(link)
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

  it('still lands nothing where no Join window can open', () => {
    opened.links = []
    opened.heard = false
    const e = pasteOf(LINK)
    expect(takeInvitationPaste(e)).toBe(true)
    expect(e.preventDefault).toHaveBeenCalled()
    expect(opened.links).toEqual([])
    opened.heard = true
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
