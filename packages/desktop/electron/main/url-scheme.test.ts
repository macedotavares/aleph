// The links the OS hands Aleph (url-scheme.ts): read from a launch's
// arguments, as Windows and Linux pass them, and kept for the window when
// none can take them yet (#1685, a link that launched the app).

import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { on: () => undefined, isPackaged: false, getName: () => 'Aleph Dev' } }))

const { openUrl, takeOpenUrl, urlInArgv } = await import('./url-scheme.js')

const ID = '0193f2b4-7c1e-7a3d-8f00-2b6c9d4e5a10'
const LINK = `aleph://id/${ID}`

describe('a link the OS hands Aleph', () => {
  it('is read from a launch’s arguments, where Windows and Linux pass it', () => {
    expect(urlInArgv(['C:\\Program Files\\Aleph\\Aleph.exe', LINK])).toBe(LINK)
    expect(urlInArgv(['/opt/Aleph/aleph', '--no-sandbox', LINK])).toBe(LINK)
    expect(urlInArgv(['/opt/Aleph/aleph', '--no-sandbox'])).toBeNull()
    expect(urlInArgv(['/opt/Aleph/aleph', 'https://example.org/aleph://id/x'])).toBeNull()
  })

  it('waits for the first window when none can take it, and is taken once', () => {
    openUrl(LINK, { frontWindow: () => undefined, reveal: () => undefined })
    expect(takeOpenUrl()).toBe(LINK)
    expect(takeOpenUrl()).toBeNull()
  })

  it('is no link to keep when it names no node', () => {
    openUrl('aleph://elsewhere/nothing', { frontWindow: () => undefined, reveal: () => undefined })
    expect(takeOpenUrl()).toBeNull()
  })
})
