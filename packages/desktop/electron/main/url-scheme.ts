// aleph://id/<uuid> opens a node (packages/shared/src/url-scheme.ts; TASKS.md,
// App & settings, "A URL scheme": the first part of the API, read-only).
//
// The bundle declares the scheme (electron-builder.yml, `protocols`), and the
// packaged app registers for it. macOS hands a link to the running app as an
// `open-url` event, before the app is ready when the link launched it;
// Windows and Linux pass it in the arguments of the launch it starts, or of
// a second launch while Aleph runs (`urlInArgv`). The block goes
// to the front window, or waits for the first window to ask for it
// (`aleph:take_open_url`, which the renderer calls once on mount), so a
// link that launched the app, or came before the window could hear it, is
// not lost. Nothing is written: the window opens the node as a link would.

import { app, type BrowserWindow } from 'electron'
import { isReleaseName } from './channel.js'
import { parseBlockUrl, URL_SCHEME } from '@aleph/shared'

let pending: string | null = null

export interface UrlSchemeHost {
  /** The window to open the node in, when there is one. */
  frontWindow: () => BrowserWindow | undefined
  /** Brings the window to the user, where the app shows windows at all. */
  reveal: (win: BrowserWindow) => void
}

/** Hears the OS's links from now on; call before the app is ready. */
export function listenForUrls(host: UrlSchemeHost): void {
  app.on('open-url', (event, url) => {
    event.preventDefault()
    openUrl(url, host)
  })
}

/**
 * Registers the release build for the scheme; once the app is ready. The dev
 * channel (channel.ts) leaves it alone, so every aleph:// link on the machine
 * opens the installed release, never a development build.
 */
export function registerUrlScheme(): void {
  if (app.isPackaged && isReleaseName(app.getName())) app.setAsDefaultProtocolClient(URL_SCHEME)
}

/** A link from the OS: given to the front window, or kept until one can take it. */
export function openUrl(url: string, host: UrlSchemeHost): void {
  const blockId = parseBlockUrl(url)
  if (blockId === null) return
  const win = host.frontWindow()
  if (win === undefined || win.webContents.isLoading()) {
    pending = url
    return
  }
  host.reveal(win)
  win.webContents.send('aleph:open-block', blockId)
}

/** The link kept for a window, once. */
export function takeOpenUrl(): string | null {
  const url = pending
  pending = null
  return url
}

/** The link among a launch's arguments, where the OS passes it so. */
export function urlInArgv(argv: readonly string[]): string | null {
  return argv.find((arg) => arg.startsWith(`${URL_SCHEME}://`)) ?? null
}
