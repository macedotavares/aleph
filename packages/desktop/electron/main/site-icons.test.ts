// A site's icon (docs/plans/web-link-pill.md, `site-icons.ts`): the icon
// links a site's front page names, the one nearest 64 px first, and none
// read for a site no preview has shown from while previews aren't added
// automatically, or for a site switched off.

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

  it('reads nothing for a site switched off, or one no preview has shown from while none is added automatically', async () => {
    expect(await siteIcon('/nowhere', { on: true, sites: { 'example.com': false } }, 'example.com')).toBeNull()
    expect(await siteIcon('/nowhere', { on: false, sites: {} }, 'example.com')).toBeNull()
    expect(await siteIcon('/nowhere', null, 'example.com')).toBeNull()
    expect(net.fetch).not.toHaveBeenCalled()
  })
})
