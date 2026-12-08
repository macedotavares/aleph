// The address a page names for a picture: http(s) only, and no loopback,
// link-local or private-network host (docs/quality/security-findings.md, S6).

import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ net: { fetch: vi.fn() } }))

const { pageNamedAddress } = await import('./web-read.js')

const PAGE = 'https://news.example.com/story'

describe('the address a page names for a picture', () => {
  it('resolves a public http or https address against the page', () => {
    expect(pageNamedAddress('/a.png', PAGE)).toBe('https://news.example.com/a.png')
    expect(pageNamedAddress('http://cdn.example.org/a.png', PAGE)).toBe('http://cdn.example.org/a.png')
  })

  it.each([
    'file:///etc/hosts',
    'data:image/png;base64,AAAA',
    'ftp://example.org/a.png',
    'http://localhost/a.png',
    'http://127.0.0.1/a.png',
    'http://10.1.2.3/a.png',
    'http://172.16.0.1/a.png',
    'http://172.31.255.1/a.png',
    'http://192.168.0.10/a.png',
    'http://169.254.169.254/a.png',
    'http://[::1]/a.png',
    'http://[fc00::1]/a.png',
    'http://[fd12::1]/a.png',
    'http://[fe80::1]/a.png',
    'http://[::ffff:192.168.1.1]/a.png',
  ])('refuses %s', (named) => {
    expect(pageNamedAddress(named, PAGE)).toBeNull()
  })

  it('allows the neighbouring public ranges and a picture on a local page’s own host', () => {
    expect(pageNamedAddress('http://172.32.0.1/a.png', PAGE)).not.toBeNull()
    expect(pageNamedAddress('http://11.0.0.1/a.png', PAGE)).not.toBeNull()
    expect(pageNamedAddress('/a.png', 'http://127.0.0.1:4000/site/x/')).toBe('http://127.0.0.1:4000/a.png')
  })
})
