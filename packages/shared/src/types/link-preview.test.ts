// Web embeds' URL rules (MD3, docs/plans/media-figures.md): which site a
// link asks about, and which links are a video site's player.

import { describe, expect, it } from 'vitest'
import { playerUrlOf, previewSiteOf, previewsAuto, readPreviewSettings, siteIconShows } from './link-preview.js'

describe('a link preview', () => {
  it('asks about the host, without www', () => {
    expect(previewSiteOf('https://www.youtube.com/watch?v=abc123def')).toBe('youtube.com')
    expect(previewSiteOf('http://127.0.0.1:8080/x')).toBe('127.0.0.1')
    expect(previewSiteOf('file:///etc/hosts')).toBeNull()
    expect(previewSiteOf('not a url')).toBeNull()
  })

  it("plays YouTube's and Vimeo's videos, privacy-enhanced where offered", () => {
    expect(playerUrlOf('https://www.youtube.com/watch?v=jNQXAC9IVRw')).toBe('https://www.youtube-nocookie.com/embed/jNQXAC9IVRw')
    expect(playerUrlOf('https://youtu.be/jNQXAC9IVRw?t=3')).toBe('https://www.youtube-nocookie.com/embed/jNQXAC9IVRw')
    expect(playerUrlOf('https://youtube.com/shorts/jNQXAC9IVRw')).toBe('https://www.youtube-nocookie.com/embed/jNQXAC9IVRw')
    expect(playerUrlOf('https://vimeo.com/76979871')).toBe('https://player.vimeo.com/video/76979871')
    expect(playerUrlOf('https://www.youtube.com/feed/library')).toBeNull()
    expect(playerUrlOf('https://example.com/watch?v=abc')).toBeNull()
  })

  it('reads its settings safely: an answer that is no yes or no dropped, pages read first unless turned off', () => {
    expect(readPreviewSettings({ on: true, sites: { 'youtube.com': true, 'x.com': false, 'odd.org': 'maybe' } })).toEqual({
      on: true,
      sites: { 'youtube.com': true, 'x.com': false },
      instances: {},
    })
    expect(readPreviewSettings({ sites: ['youtube.com'], on: 0 })).toEqual({ on: false, sites: {}, instances: {} })
    expect(readPreviewSettings(undefined)).toEqual({ on: false, sites: {}, instances: {} })
    // Settings from before the switch: on where a site was said yes to, its read-ahead dropped.
    expect(readPreviewSettings({ sites: { 'youtube.com': true }, readAhead: false })).toEqual({ on: true, sites: { 'youtube.com': true }, instances: {} })
    expect(readPreviewSettings({ sites: { 'x.com': false }, readAhead: true })).toEqual({ on: false, sites: { 'x.com': false }, instances: {} })
  })

  it('reads the instances other people’s nodes are read from: yes or no, by a domain an instance can have', () => {
    const instances = { 'pub.alephweb.org': true, 'localhost:4400': false, 'other.example': 'maybe', 'https://pub.example': true, 'Pub.example': true }

    expect(readPreviewSettings({ on: false, sites: {}, instances }).instances).toEqual({ 'pub.alephweb.org': true, 'localhost:4400': false })
    expect(readPreviewSettings({ on: false, sites: {}, instances: ['pub.alephweb.org'] }).instances).toEqual({})
  })
})

describe('what Settings › Previews decides', () => {
  it('adds a preview automatically with the switch on, for a site not switched off; a site never seen gets one', () => {
    expect(previewsAuto({ on: false, sites: { 'a.com': true } }, 'a.com')).toBe(false)
    expect(previewsAuto({ on: true, sites: { 'a.com': true } }, 'a.com')).toBe(true)
    expect(previewsAuto({ on: true, sites: { 'a.com': false } }, 'a.com')).toBe(false)
    expect(previewsAuto({ on: true, sites: {} }, 'new.org')).toBe(true)
    expect(previewsAuto({ on: true, sites: {} }, null)).toBe(false)
    expect(previewsAuto(null, 'a.com')).toBe(false)
  })

  it('draws the icon of a site a preview has shown from, the switch off too, and of every site while it is on', () => {
    expect(siteIconShows({ on: false, sites: { 'a.com': true } }, 'a.com')).toBe(true)
    expect(siteIconShows({ on: false, sites: {} }, 'new.org')).toBe(false)
    expect(siteIconShows({ on: true, sites: {} }, 'new.org')).toBe(true)
    expect(siteIconShows({ on: true, sites: { 'a.com': false } }, 'a.com')).toBe(false)
    expect(siteIconShows({ on: false, sites: { 'a.com': false } }, 'a.com')).toBe(false)
  })
})
