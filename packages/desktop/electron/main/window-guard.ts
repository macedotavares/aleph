// Every Aleph window stays on Aleph's page (S1, ./app-page.ts): a link it
// follows, a redirect, a new window it asks for. Installed once at start.

import { app, session, shell, type WebContents } from 'electron'
import { isWebAddress, navigationVerdict } from './app-page.js'

function guard(contents: WebContents): void {
  // Keep page's windows (./keep-page.ts) load the web by design, each in a
  // session of its own with no preload.
  if (contents.session !== session.defaultSession) return
  contents.on('will-navigate', (event) => {
    const verdict = navigationVerdict(event.url)
    if (verdict === 'stay') return
    event.preventDefault()
    if (verdict === 'browser') void shell.openExternal(event.url)
  })
  contents.on('will-redirect', (event) => {
    if (event.isMainFrame && navigationVerdict(event.url) !== 'stay') event.preventDefault()
  })
  contents.setWindowOpenHandler(({ url }) => {
    if (isWebAddress(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
}

/** Guard every window made from now on, the first included. */
export function guardWindows(): void {
  app.on('web-contents-created', (_event, contents) => {
    guard(contents)
  })
}
