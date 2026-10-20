// Web embeds' URL rules (MD3, docs/plans/media-figures.md): which site a
// link asks about, and which links are a video site's player.

import { describe, expect, it } from 'vitest'
import { playerUrlOf, previewSiteOf, readPreviewSettings } from './link-preview.js'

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
    expect(readPreviewSettings({ sites: { 'youtube.com': true, 'x.com': false, 'odd.org': 'maybe' }, readAhead: false })).toEqual({
      sites: { 'youtube.com': true, 'x.com': false },
      readAhead: false,
    })
    expect(readPreviewSettings({ sites: ['youtube.com'], readAhead: 0 })).toEqual({ sites: {}, readAhead: true })
    expect(readPreviewSettings(undefined)).toEqual({ sites: {}, readAhead: true })
  })
})
