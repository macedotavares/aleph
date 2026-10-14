import { describe, expect, it } from 'vitest'
import { escapeLinkTarget, formatOrgWebLink, readWebLinkAt, unescapeLinkTarget } from './org-web-link.js'

const Z = '​'

describe('web links', () => {
  it('escapes an address as org-link-escape does (Org 9.8.7)', () => {
    expect(escapeLinkTarget('https://x.com/?a[0]=1')).toBe('https://x.com/?a\\[0\\]=1')
    expect(escapeLinkTarget('https://x.com/a\\]b')).toBe('https://x.com/a\\\\\\]b')
    expect(escapeLinkTarget('https://x.com/a\\')).toBe('https://x.com/a\\\\')
    expect(escapeLinkTarget('https://x.com/p')).toBe('https://x.com/p')
    for (const href of ['https://x.com/?a[0]=1', 'https://x.com/a\\]b', 'https://x.com/a\\', 'https://x.com/p\\q']) {
      expect(unescapeLinkTarget(escapeLinkTarget(href))).toBe(href)
    }
  })

  it('reads a link with a label, and one written as its address', () => {
    const s = 'see [[https://x.com/a][the site]] and [[http://y.org]] now'
    expect(readWebLinkAt(s, 4)).toEqual({ href: 'https://x.com/a', label: 'the site', end: 33 })
    expect(readWebLinkAt(s, 38)).toEqual({ href: 'http://y.org', label: null, end: 54 })
    expect(readWebLinkAt(s, 0)).toBeNull()
  })

  it('reads an escaped address and label back', () => {
    const link = formatOrgWebLink('https://x.com/?a[0]=1', 'Q1 [draft]')
    expect(link).toBe(`[[https://x.com/?a\\[0\\]=1][Q1 [draft]${Z}]]`)
    expect(readWebLinkAt(link, 0)).toEqual({ href: 'https://x.com/?a[0]=1', label: 'Q1 [draft]', end: link.length })
  })

  it('writes a link whose label is its address as the address alone', () => {
    expect(formatOrgWebLink('https://x.com', 'https://x.com')).toBe('[[https://x.com]]')
    expect(formatOrgWebLink('https://x.com', '')).toBe('[[https://x.com]]')
  })

  it('leaves what is not a web link', () => {
    for (const s of ['[[id:abc][Foo]]', '[[file:a.png][a]]', '[[https://]]', '[[https://x.com', '[[https://x.com][open', '[[https://x.com]x', '[[https://x\n.com]]', '[[https://x.com/a[b][c]]']) {
      expect(readWebLinkAt(s, 0)).toBeNull()
    }
  })
})
