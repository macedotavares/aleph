import { describe, expect, it } from 'vitest'
import { formatOrgWebLink } from './org-web-link.js'
import { contentToPlainText } from './row-text.js'
import { withoutLinkSecrets } from './link-secrets.js'
import { sharedLinkLabel, withNodeLinks } from './shared-link-text.js'
import { formatInviteLink, formatNodeLink } from './shared-node-link.js'

const ID = '7c000000-0000-4000-8000-000000000001'
const PAGE = `https://pub.example/@ana/${ID}`
const SECRET = 'e'.repeat(64)
const PARTS = { relay: 'wss://relay.example', node: 'c'.repeat(64), invite: 'd'.repeat(32), secret: SECRET }
const LINK = formatNodeLink(PARTS, PAGE)
const INVITATION = formatInviteLink(PARTS)

describe('sharedLinkLabel', () => {
  it('says whose node it is, and nothing of the address', () => {
    expect(sharedLinkLabel(LINK)).toBe('@ana’s node')
    expect(sharedLinkLabel(INVITATION)).toBe('A shared node')
    expect(sharedLinkLabel(PAGE)).toBeNull()
  })
})

describe('withoutLinkSecrets', () => {
  it.each([
    ['a link with a label', `See ${formatOrgWebLink(LINK, '@ana’s node')} first`, `See [[${PAGE}][@ana’s node]] first`],
    ['a link with none', formatOrgWebLink(LINK, ''), `[[${PAGE}]]`],
    ['a bare link in a sentence', `See ${LINK}. Then rest`, `See ${PAGE}. Then rest`],
    ['an invitation', `Join ${INVITATION} now`, 'Join aleph://join now'],
    ['two at once', `${LINK} ${LINK}`, `${PAGE} ${PAGE}`],
    ['a link in code', `~${LINK}~`, `~${PAGE}~`],
  ])('takes what opens the node out of %s', (_what, text, out) => {
    expect(withoutLinkSecrets(text)).toBe(out)
    expect(withoutLinkSecrets(text)).not.toContain(SECRET)
  })

  it('holds for a row’s plain text, which names it elsewhere', () => {
    expect(contentToPlainText(`See ${LINK}`)).toBe(`See ${PAGE}`)
  })

  it('leaves every other text as it is', () => {
    for (const text of ['A plain row', 'https://example.org/a?s=1#top', `[[${PAGE}][@ana’s node]]`]) expect(withoutLinkSecrets(text)).toBe(text)
  })
})

describe('withNodeLinks', () => {
  it('makes the links to the node ordinary links, named as the node is', () => {
    const text = `See ${formatOrgWebLink(LINK, '@ana’s node')} and ${LINK}`
    expect(withNodeLinks(text, PARTS.node, ID, 'Trip plan')).toBe(`See [[id:${ID}][Trip plan]] and [[id:${ID}][Trip plan]]`)
  })

  it('keeps a label the person wrote, and a link to another node', () => {
    expect(withNodeLinks(formatOrgWebLink(LINK, 'our plan'), PARTS.node, ID, 'Trip plan')).toBe(`[[id:${ID}][our plan]]`)
    expect(withNodeLinks(LINK, 'a'.repeat(64), ID, 'Trip plan')).toBe(LINK)
  })
})
