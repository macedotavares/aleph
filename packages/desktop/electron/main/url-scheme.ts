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
//
// aleph://join?… is an invitation to a shared node (shared-node-link.ts;
// docs/plans/shared-node.md, D32). It goes to the front window too, which
// offers to join, and it is a secret: nothing here logs a link. Where sharing
// is off the link is dropped. The same link pasted in quick capture, which
// draws no Join window, takes this path too (`openPastedInvitation`, #2414).
//
// aleph://link?to=… is a node's private link (packages/shared/src/node-link.ts;
// docs/plans/network-2-links.md, 2b), which its page opens. It is as much a
// secret, and takes the same way.

import { app, type BrowserWindow } from 'electron'
import { isReleaseName } from './channel.js'
import { parseBlockUrl, parseInviteLink, parsePrivateLink, URL_SCHEME } from '@aleph/shared'

/** Whether `url` leads to a shared node: an invitation, or a node's private link. */
const leadsToShared = (url: string): boolean => parseInviteLink(url) !== null || parsePrivateLink(url) !== null

let pending: string | null = null

/** What a link needs of a window: whether its page can hear yet, whatever a frame inside it still loads (backlog #2429), and a way to be sent the link. */
interface UrlWindow {
  webContents: { isLoadingMainFrame: () => boolean; send: (channel: string, ...args: unknown[]) => void }
}

export interface UrlSchemeHost<W extends UrlWindow = BrowserWindow> {
  /** The window to open the node in, when there is one. */
  frontWindow: () => W | undefined
  /** Brings the window to the user, where the app shows windows at all. */
  reveal: (win: W) => void
  /** Whether this run takes invitations to shared nodes (`sharing/gate.ts`). */
  joins: () => boolean
}

/** The channel an invitation link reaches the front window on. */
const JOIN_LINK_CHANNEL = 'sharing:join-link'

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
export function openUrl<W extends UrlWindow>(url: string, host: UrlSchemeHost<W>): void {
  const blockId = parseBlockUrl(url)
  if (blockId === null && !(host.joins() && leadsToShared(url))) return
  const win = host.frontWindow()
  if (win === undefined || win.webContents.isLoadingMainFrame()) {
    pending = url
    return
  }
  host.reveal(win)
  if (blockId !== null) win.webContents.send('aleph:open-block', blockId)
  else win.webContents.send(JOIN_LINK_CHANNEL, url)
}

/** What a link pasted in quick capture needs besides (#2414): its panel never brought Aleph forward, and every window may be shut. */
export interface PastedLinkHost<W extends UrlWindow = BrowserWindow> extends UrlSchemeHost<W> {
  /** Whether a workspace is open: a window draws no Join window until then. */
  opened: () => boolean
  /** Makes a window, which takes the kept link as it mounts. */
  openWindow: () => void
  /** Puts Aleph in front of the other apps. */
  activate: () => void
}

/**
 * An invitation pasted in quick capture: the front window offers to join, as
 * with one from outside, or the link is kept in memory for the window that
 * will. A node's private link goes the same way. False where nothing takes it:
 * sharing is off, or it is neither.
 */
export function openPastedInvitation<W extends UrlWindow>(url: string, host: PastedLinkHost<W>): boolean {
  if (!host.joins() || !leadsToShared(url)) return false
  const win = host.frontWindow()
  if (host.opened()) openUrl(url, host)
  else pending = url
  if (win === undefined) host.openWindow()
  else if (!host.opened()) host.reveal(win)
  host.activate()
  return true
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
