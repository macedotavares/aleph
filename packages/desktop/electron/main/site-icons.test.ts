// A site's icon (docs/plans/web-link-pill.md, `site-icons.ts`): the icon
// links a site's front page names, the one nearest 64 px first, and none
// read for a site no preview has shown from while previews aren't added
// automatically, or for a site switched off.

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn<(url: string) => Promise<Response>>() }))

vi.mock('electron', () => ({ net: { fetch: fetchMock }, nativeImage: {} }))

const { iconLinks, keptSiteIcons, siteIcon } = await import('./site-icons.js')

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
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('a site’s icon, read and kept', () => {
  const ON = { on: true, sites: {} }
  let dir: string
  let sites = 0
  const site = () => `site-${String(++sites)}.example.com`
  const front = (name: string) => `https://${name}/`

  /** A fetch answering each address from `pages`; an address not listed answers 404. */
  function web(pages: Record<string, { type?: string; body: string }>): void {
    fetchMock.mockImplementation((input) => {
      const page = pages[input]
      if (page === undefined) return Promise.resolve(new Response('', { status: 404 }))
      return Promise.resolve(new Response(Buffer.from(page.body), { status: 200, headers: page.type === undefined ? {} : { 'content-type': page.type } }))
    })
  }
  const dataUrl = (type: string, body: string) => `data:${type};base64,${Buffer.from(body).toString('base64')}`

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'aleph-site-icons-'))
    fetchMock.mockReset()
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
    vi.unstubAllEnvs()
  })

  it('takes the icon the front page names, as the data URL of its bytes, and keeps it in app data', async () => {
    const name = site()
    web({
      [front(name)]: { type: 'text/html; charset=utf-8', body: `<head><link rel="icon" href="/logo.svg" type="image/svg+xml"></head>` },
      [`${front(name)}logo.svg`]: { type: 'image/svg+xml', body: '<svg/>' },
    })
    expect(await siteIcon(dir, ON, name)).toBe(dataUrl('image/svg+xml', '<svg/>'))
    expect(JSON.parse(readFileSync(join(dir, 'site-icons.json'), 'utf8'))).toEqual({ [name]: dataUrl('image/svg+xml', '<svg/>') })
    expect(existsSync(join(dir, 'site-icons.json.tmp'))).toBe(false)
  })

  it('leaves out an icon named at a file or a private address, and loads a public https one', async () => {
    const name = site()
    web({
      [front(name)]: {
        type: 'text/html',
        body: '<link rel="icon" href="file:///etc/hosts" sizes="64x64"><link rel="icon" href="http://192.168.1.1/f.png" sizes="64x64"><link rel="icon" href="https://cdn.example.org/f.svg">',
      },
      'http://192.168.1.1/f.png': { type: 'image/svg+xml', body: '<svg id="lan"/>' },
      'https://cdn.example.org/f.svg': { type: 'image/svg+xml', body: '<svg/>' },
    })
    expect(await siteIcon(dir, ON, name)).toBe(dataUrl('image/svg+xml', '<svg/>'))
    const asked = fetchMock.mock.calls.map((c) => c[0])
    expect(asked).not.toContain('file:///etc/hosts')
    expect(asked).not.toContain('http://192.168.1.1/f.png')
  })

  it('reads a site once: the next ask answers from what is kept', async () => {
    const name = site()
    web({
      [front(name)]: { type: 'text/html', body: '<link rel="icon" href="/a.svg">' },
      [`${front(name)}a.svg`]: { type: 'image/svg+xml', body: '<svg/>' },
    })
    await siteIcon(dir, ON, name)
    const asked = fetchMock.mock.calls.length
    expect(await siteIcon(dir, ON, name)).toBe(dataUrl('image/svg+xml', '<svg/>'))
    expect(fetchMock.mock.calls.length).toBe(asked)
  })

  it('shares one read between asks that come while it runs', async () => {
    const name = site()
    web({ [front(name)]: { type: 'text/html', body: '<link rel="icon" href="/a.svg">' }, [`${front(name)}a.svg`]: { type: 'image/svg+xml', body: '<svg/>' } })
    const [a, b] = await Promise.all([siteIcon(dir, ON, name), siteIcon(dir, ON, name)])
    expect(a).toBe(b)
    expect(fetchMock.mock.calls.filter(([url]) => url === front(name))).toHaveLength(1)
  })

  it('falls back to /favicon.ico, an icon though the server names no type', async () => {
    const name = site()
    web({ [front(name)]: { type: 'text/html', body: '<p>no icon links</p>' }, [`${front(name)}favicon.ico`]: { body: 'ICO' } })
    expect(await siteIcon(dir, ON, name)).toBe(dataUrl('image/x-icon', 'ICO'))
  })

  it('names a drawing by its address when the server names no type', async () => {
    const name = site()
    web({
      [front(name)]: { type: 'text/html', body: '<link rel="icon" href="/mark.svg">' },
      [`${front(name)}mark.svg`]: { type: 'application/octet-stream', body: '<svg/>' },
    })
    expect(await siteIcon(dir, ON, name)).toBe(dataUrl('image/svg+xml', '<svg/>'))
  })

  it('goes on to the next link when one answers an error or no image, and keeps none for a site whose links all fail', async () => {
    const name = site()
    web({
      [front(name)]: { type: 'text/html', body: '<link rel="icon" href="/gone.svg"><link rel="icon" href="/a.svg"><link rel="icon" href="/b.svg">' },
      [`${front(name)}a.svg`]: { type: 'text/html', body: '<p>an error page</p>' },
      [`${front(name)}b.svg`]: { type: 'image/svg+xml', body: '<svg/>' },
    })
    expect(await siteIcon(dir, ON, name)).toBe(dataUrl('image/svg+xml', '<svg/>'))
    const none = site()
    web({ [front(none)]: { type: 'text/html', body: '<link rel="icon" href="/a.svg">' } })
    expect(await siteIcon(dir, ON, none)).toBeNull()
    expect(JSON.parse(readFileSync(join(dir, 'site-icons.json'), 'utf8'))).not.toHaveProperty(none)
  })

  it('keeps a drawing past 24 KB out, and asks a site with none once a session', async () => {
    const name = site()
    web({
      [front(name)]: { type: 'text/html', body: '<link rel="icon" href="/big.svg">' },
      [`${front(name)}big.svg`]: { type: 'image/svg+xml', body: 'x'.repeat(24_001) },
    })
    expect(await siteIcon(dir, ON, name)).toBeNull()
    const asked = fetchMock.mock.calls.length
    expect(await siteIcon(dir, ON, name)).toBeNull()
    expect(fetchMock.mock.calls.length).toBe(asked)
  })

  it('reads a site’s front page at the stand-in address a test names', async () => {
    const name = site()
    vi.stubEnv('ALEPH_SITE_ICON_URL', 'http://127.0.0.1:9')
    web({
      [`http://127.0.0.1:9/site/${name}/`]: { type: 'text/html', body: '<link rel="icon" href="logo.svg">' },
      [`http://127.0.0.1:9/site/${name}/logo.svg`]: { type: 'image/svg+xml', body: '<svg/>' },
    })
    expect(await siteIcon(dir, ON, name)).toBe(dataUrl('image/svg+xml', '<svg/>'))
  })

  it('lists the icons kept, of the sites whose icon shows', () => {
    const shown = site()
    const off = site()
    const unnamed = site()
    writeFileSync(join(dir, 'site-icons.json'), JSON.stringify({ [shown]: 'data:a', [off]: 'data:b', [unnamed]: 'data:c' }))
    expect(keptSiteIcons(dir, { on: true, sites: { [off]: false } })).toEqual({ [shown]: 'data:a', [unnamed]: 'data:c' })
    expect(keptSiteIcons(dir, { on: false, sites: { [shown]: true } })).toEqual({ [shown]: 'data:a' })
    expect(keptSiteIcons(dir, null)).toEqual({})
  })

  it('starts from none when the kept file cannot be read', () => {
    writeFileSync(join(dir, 'site-icons.json'), '{ not json')
    expect(keptSiteIcons(dir, ON)).toEqual({})
  })
})
