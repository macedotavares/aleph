// A site's icon (docs/plans/web-link-pill.md, `site-icons.ts`): the icon
// links a site's front page names, the one nearest 64 px first, and none
// read for a site not said yes to.

import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ net: { fetch: vi.fn() }, nativeImage: {} }))

const { iconLinks, siteIcon } = await import('./site-icons.js')
const { net } = await import('electron')

describe("a site's icon", () => {
  it('is the icon link nearest 64 px, a drawing or one of any size first among equals', () => {
    const html = `<head>
      <link rel="icon" href="/favicon-16.png" sizes="16x16">
      <link rel="stylesheet" href="/x.css">
      <link rel="apple-touch-icon" href="/touch.png">
      <link rel="icon" href="/favicon-96.png" sizes="96x96">
      <link rel="shortcut icon" href="https://cdn.example.com/f.ico">
      <link rel="icon" href="/icon.svg" type="image/svg+xml">
    </head>`
    expect(iconLinks(html, 'https://example.com/')).toEqual([
      'https://example.com/icon.svg',
      'https://example.com/favicon-96.png',
      'https://example.com/touch.png',
      'https://cdn.example.com/f.ico',
      'https://example.com/favicon-16.png',
    ])
  })

  it('reads nothing for a site not said yes to', async () => {
    expect(await siteIcon('/nowhere', { sites: { 'example.com': false }, readAhead: true }, 'example.com')).toBeNull()
    expect(await siteIcon('/nowhere', null, 'example.com')).toBeNull()
    expect(net.fetch).not.toHaveBeenCalled()
  })
})
