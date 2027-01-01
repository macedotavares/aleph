import { describe, expect, it, vi } from 'vitest'
import { formatInviteLink } from '@aleph/shared'

const opened = vi.hoisted(() => ({ links: [] as string[], heard: true }))
vi.mock('./sharing-dialogs.js', () => ({
  openJoin: (link: string) => {
    opened.links.push(link)
  },
  joinCanOpen: () => opened.heard,
}))

const { invitationIn, takeInvitationPaste } = await import('./invitation-paste.js')

// An invented invitation: a relay on this computer, and keys of hex.
const LINK = formatInviteLink({
  relay: 'ws://localhost:4010/v1/relay',
  node: 'a'.repeat(64),
  invite: 'b'.repeat(32),
  secret: 'c'.repeat(64),
})

/** A paste event holding `text`, as the window hands one to a surface. */
function pasteOf(text: string) {
  const data = new Map([['text/plain', text]])
  return {
    clipboardData: { getData: (type: string) => data.get(type) ?? '' },
    target: document.body,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  }
}

describe('an invitation link in a paste (#2303)', () => {
  it('finds the link alone, in a sentence, among lines and with space around it', () => {
    expect(invitationIn(LINK)).toBe(LINK)
    expect(invitationIn(`Ana sent this: ${LINK} for the Trip plan`)).toBe(LINK)
    expect(invitationIn(`Join here: ${LINK}.`)).toBe(LINK)
    expect(invitationIn(`Trip plan\n\t${LINK}\nBook the ferry`)).toBe(LINK)
    expect(invitationIn(`  \n${LINK}  \n`)).toBe(LINK)
    expect(invitationIn(`[[${LINK}][the Trip plan]]`)).toBe(LINK)
  })

  it('finds none in text without one, or in an aleph address that is no invitation', () => {
    expect(invitationIn('Book the ferry for Bea')).toBeNull()
    expect(invitationIn('aleph://id/7a000000-0000-4000-8000-000000000001')).toBeNull()
    expect(invitationIn('aleph://join?r=nowhere')).toBeNull()
    expect(invitationIn('')).toBeNull()
  })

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
