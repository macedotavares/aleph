import { describe, expect, it } from 'vitest'
import { formatInviteLink, invitationIn, invitationsIn, invitationTagFormsIn, isRelayUrl, parseInviteLink } from './shared-node-link.js'
import { canonicalTagName } from './tag-name.js'
import type { InviteLink } from './types/shared-node.js'

// Ana invites Bea to her trip plan. Every key, id and secret is invented.
const LINK: InviteLink = {
  relay: 'wss://relay.example/v1/relay',
  node: 'a1'.repeat(32),
  invite: 'b2'.repeat(16),
  secret: 'c3'.repeat(32),
}
const PARTS = { r: LINK.relay, n: LINK.node, i: LINK.invite, s: LINK.secret }

/** A link with these parts, a part set to null left out. */
function linkWith(parts: Record<string, string | null>, head = 'aleph://join'): string {
  const params = new URLSearchParams()
  for (const [name, value] of Object.entries(parts)) if (value !== null) params.append(name, value)
  return `${head}?${params.toString()}`
}

describe('an invitation link', () => {
  it('reads back what it was written from', () => {
    const url = formatInviteLink(LINK)
    expect(url.startsWith('aleph://join?r=wss%3A%2F%2Frelay.example%2Fv1%2Frelay&n=')).toBe(true)
    expect(parseInviteLink(url)).toEqual(LINK)
  })

  it('reads a relay on this computer or the local network, a trailing slash, the host in any case and spaces around it', () => {
    for (const relay of ['ws://localhost:8787/v1/relay', 'ws://127.0.0.1:8787', 'ws://anas-mac.local:8787/v1/relay']) {
      expect(parseInviteLink(formatInviteLink({ ...LINK, relay }))).toEqual({ ...LINK, relay })
    }
    expect(parseInviteLink(linkWith(PARTS, 'aleph://join/'))).toEqual(LINK)
    expect(parseInviteLink(linkWith(PARTS, 'ALEPH://JOIN'))).toEqual(LINK)
    expect(parseInviteLink(`  ${formatInviteLink(LINK)}\n`)).toEqual(LINK)
  })

  it('lets a part it does not know through', () => {
    expect(parseInviteLink(linkWith({ ...PARTS, x: 'later' }))).toEqual(LINK)
  })

  it.each(['r', 'n', 'i', 's'])('refuses a link with no %s', (name) => {
    expect(parseInviteLink(linkWith({ ...PARTS, [name]: null }))).toBeNull()
  })

  it.each(['r', 'n', 'i', 's'])('refuses a link that gives %s twice', (name) => {
    expect(parseInviteLink(`${linkWith(PARTS)}&${name}=${encodeURIComponent(PARTS[name as keyof typeof PARTS])}`)).toBeNull()
  })

  it.each([
    ['a relay over plain ws:// on the internet', { r: 'ws://relay.example/v1/relay' }],
    ['a relay over https://', { r: 'https://relay.example/v1/relay' }],
    ['a relay with a password', { r: 'wss://ana:pw@relay.example' }],
    ['a relay with a query', { r: 'wss://relay.example/v1/relay?x=1' }],
    ['a relay that is no address', { r: 'not a relay' }],
    ['a node key in capitals', { n: 'A1'.repeat(32) }],
    ['a node key too short', { n: 'a1'.repeat(31) }],
    ['an id that is not hex', { i: 'zz'.repeat(16) }],
    ['an id too long', { i: 'b2'.repeat(17) }],
    ['a secret too short', { s: 'c3'.repeat(31) }],
    ['an empty secret', { s: '' }],
  ])('refuses %s', (_name, change) => {
    expect(parseInviteLink(linkWith({ ...PARTS, ...change }))).toBeNull()
  })

  it.each([
    ['another scheme', 'https://join'],
    ['another host', 'aleph://id'],
    ['a path', 'aleph://join/more'],
  ])('refuses %s', (_name, head) => {
    expect(parseInviteLink(linkWith(PARTS, head))).toBeNull()
  })

  it('refuses text that is no link', () => {
    expect(parseInviteLink('Join my trip plan')).toBeNull()
    expect(parseInviteLink('')).toBeNull()
  })

  it('writes no link with a part out of its form', () => {
    expect(() => formatInviteLink({ ...LINK, relay: 'ws://relay.example' })).toThrow('in its form')
    expect(() => formatInviteLink({ ...LINK, secret: 'short' })).toThrow('in its form')
  })
})

describe('isRelayUrl', () => {
  it.each([
    ['wss://relay.example', true],
    ['wss://relay.example:8443/v1/relay', true],
    ['ws://localhost', true],
    ['ws://LOCALHOST:1', true],
    ['ws://127.0.0.1:8787', true],
    ['ws://bea.local', true],
    ['ws://.local', false],
    ['ws://relay.example', false],
    ['ws://10.0.0.2', false],
    ['http://localhost', false],
    ['wss://relay.example/#top', false],
  ])('%s is %s', (url, ok) => {
    expect(isRelayUrl(url)).toBe(ok)
  })
})

describe('an invitation link in a text (#2303, #2413)', () => {
  const link = formatInviteLink({ relay: 'ws://localhost:4010/v1/relay', node: 'a'.repeat(64), invite: 'b'.repeat(32), secret: 'c'.repeat(64) })
  const other = formatInviteLink({ relay: 'ws://localhost:4010/v1/relay', node: 'd'.repeat(64), invite: 'e'.repeat(32), secret: 'f'.repeat(64) })

  it('finds the link alone, in a sentence, among lines and with space around it', () => {
    expect(invitationIn(link)).toBe(link)
    expect(invitationIn(`Ana sent this: ${link} for the Trip plan`)).toBe(link)
    expect(invitationIn(`Join here: ${link}.`)).toBe(link)
    expect(invitationIn(`Trip plan\n\t${link}\nBook the ferry`)).toBe(link)
    expect(invitationIn(`  \n${link}  \n`)).toBe(link)
    expect(invitationIn(`[[${link}][the Trip plan]]`)).toBe(link)
  })

  it('finds none in text without one, or in an aleph address that is no invitation', () => {
    expect(invitationIn('Book the ferry for Bea')).toBeNull()
    expect(invitationIn('aleph://id/7a000000-0000-4000-8000-000000000001')).toBeNull()
    expect(invitationIn('aleph://join?r=nowhere')).toBeNull()
    expect(invitationIn('')).toBeNull()
    expect(invitationsIn('Book the ferry')).toEqual([])
  })

  it('finds every link a text holds, in order', () => {
    expect(invitationsIn(`${link} and then ${other}.`)).toEqual([link, other])
  })
  it('finds a link written as a tag’s name, its marks made `_`, and no other tag', () => {
    const name = canonicalTagName(link)
    expect(invitationTagFormsIn(name)).toEqual([name])
    expect(invitationTagFormsIn(`trip_${name}`)).toHaveLength(1)
    expect(invitationTagFormsIn('aleph_join_the_club')).toEqual([])
    expect(invitationTagFormsIn('book_the_ferry')).toEqual([])
  })
})
