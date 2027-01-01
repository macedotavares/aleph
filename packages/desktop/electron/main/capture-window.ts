// Quick capture (W2, docs/plans/tabs-and-windows.md): the global key, and
// the small window it opens over whatever app is in front, holding one row,
// a draft until Enter lands it at the end of today's day node
// (docs/plans/capture-draft.md).
//
// The window is made on the first press and kept hidden after, so the next
// press shows it at once. The renderer holds the draft and lands it through
// the data channel `file_capture`, which the activity log and the other
// windows hear as any write; this module shows, sizes and hides the window,
// holds the key, and keeps the draft in a file beside the workspace's index,
// so a quit or a crash doesn't lose it.
//
// A click elsewhere puts the window away and keeps the draft: the next press
// brings it back as it was left (Miguel's ask, 2026-10-11).

import { app, BrowserWindow, globalShortcut, screen, type BrowserWindowConstructorOptions, type WebContents } from 'electron'
import { handleFromApp } from './ipc/guard.js'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import {
  acceleratorOf,
  CAPTURE_BOX_WIDTH,
  CAPTURE_SHADOW_ROOM,
  draftToSave,
  isBlankDraft,
  isCaptureDraft,
  QUICK_CAPTURE_ACTION,
  QUICK_CAPTURE_KEYS,
  type CaptureDraft,
  type CaptureKeyStatus,
} from '@aleph/shared'
import type { PreferenceStore } from './preferences.js'

// The row's box sits at the top, with clear room around it for the shadow
// the page draws; the rest is clear too, room for its `#` and `@` menus, and
// lets clicks through to the app below (`capture_mouse`).
const WIDTH = CAPTURE_BOX_WIDTH + 2 * CAPTURE_SHADOW_ROOM
const HEIGHT = 440 + CAPTURE_SHADOW_ROOM

export interface QuickCaptureDeps {
  preferences: PreferenceStore | null
  /** Where the open workspace's draft is kept: `capture-draft.json` beside its index. Null with none open. */
  draftFile: () => string | null
  /** The options every window shares: its preload and sandbox. */
  windowOptions: BrowserWindowConstructorOptions
  /** Load the renderer into `win`, at `hash`. */
  load: (win: BrowserWindow, hash: string) => void
  /** No window is ever shown (`ALEPH_BACKGROUND`). */
  background: boolean
  /** An invitation link pasted here (#2414): the main window's Join window opens with it. False where none takes it. */
  openInvitation: (link: string) => boolean
}

let deps: QuickCaptureDeps | null = null
let win: BrowserWindow | null = null
/** A capture is open: the key was pressed and the window hasn't gone. */
let capturing = false
/** Dialogs the capture window has up: its blur then doesn't put it away. */
let dialogs = 0
/** The renderer is listening for the next capture. */
let listening = false
/**
 * The Aleph window that had the keys when the capture opened, which gets them
 * back as it ends; null when another app had them. A panel never activates
 * Aleph (Electron shows and focuses one without it), so that app is still the
 * active one and takes its keys back by itself.
 */
let returnTo: Electron.BrowserWindow | null = null
let status: CaptureKeyStatus = { keys: QUICK_CAPTURE_KEYS, registered: false }
let held: string | null = null

/**
 * The capture window while a capture is open. It puts itself away as it
 * loses the keys, so open means in front: the Edit menu's Select All and
 * Paste as Clones go to it (2026-10-11: they went to the main window).
 */
export function captureInFront(): Electron.BrowserWindow | null {
  return capturing && win !== null && !win.isDestroyed() ? win : null
}

/** Whether `w` is the capture window, which no app-wide lookup should pick. */
export function isCaptureWindow(w: Electron.BrowserWindow | null | undefined): boolean {
  return w !== null && w !== undefined && w === win
}

/**
 * Open the capture, or bring the open one forward. One put away comes back
 * with its draft, which the renderer still holds.
 */
function openCapture(): void {
  if (deps === null) return
  if (capturing && win !== null && !win.isDestroyed()) {
    if (!deps.background) win.focus()
    return
  }
  const focused = BrowserWindow.getFocusedWindow()
  returnTo = focused !== null && !isCaptureWindow(focused) ? focused : null
  capturing = true
  if (win === null || win.isDestroyed()) {
    win = makeWindow(deps)
  } else if (listening) {
    win.webContents.send('aleph:capture-begin')
  }
  place(win)
  if (!deps.background && win.webContents.isLoading()) win.once('ready-to-show', () => { showCapture() })
  else if (!deps.background) showCapture()
}

function showCapture(): void {
  if (win === null || win.isDestroyed() || !capturing) return
  win.show()
  win.focus()
}

function makeWindow(d: QuickCaptureDeps): BrowserWindow {
  const w = new BrowserWindow({
    ...d.windowOptions,
    width: WIDTH,
    height: HEIGHT,
    show: false,
    // A panel floats over full-screen apps and shows on every Space.
    type: 'panel',
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    // The page draws the shadows: macOS's, for a see-through window, traced
    // the box and every menu with a hard, jagged dark rim.
    hasShadow: false,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hiddenInMissionControl: true,
  })
  // Electron's default here hides the Dock icon for good (`app.dock.hide()`,
  // its way to float a plain window over full-screen apps), and Aleph left
  // the Dock and the app switcher at the first capture. A panel floats there
  // already, so the process keeps its type.
  w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
  w.on('blur', () => {
    if (win === w) putAway()
  })
  w.on('closed', () => {
    if (win === w) {
      win = null
      listening = false
      capturing = false
    }
  })
  // A reload (a workspace switch) starts the renderer over.
  w.webContents.on('did-start-loading', () => {
    if (win === w) listening = false
  })
  d.load(w, 'capture')
  return w
}

/** The box a fifth of the way down the screen the pointer is on, centred. */
function place(w: BrowserWindow): void {
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  w.setBounds({
    x: Math.round(area.x + (area.width - WIDTH) / 2),
    y: Math.round(area.y + area.height / 5 - CAPTURE_SHADOW_ROOM),
    width: WIDTH,
    height: HEIGHT,
  })
}

/**
 * The window went: hidden for the next press, and the keys given back to the
 * Aleph window that had them. Aleph itself never hides: it hid every window
 * it had, a main window on another screen included (Miguel's report,
 * 2026-10-11).
 */
function finish(): void {
  capturing = false
  if (win === null || win.isDestroyed()) return
  const wasShown = win.isVisible()
  win.hide()
  const back = returnTo
  returnTo = null
  if (wasShown && back !== null && !back.isDestroyed() && back.isVisible()) back.focus()
}

/**
 * A click elsewhere: the window goes, and the draft stays, for the next
 * press to bring back. The window clicked keeps the keys. The renderer saves
 * the draft at once (`aleph:capture-pause`).
 */
function putAway(): void {
  if (win === null || win.isDestroyed() || !capturing || dialogs > 0) return
  capturing = false
  // The window clicked keeps the keys.
  returnTo = null
  win.hide()
  win.webContents.send('aleph:capture-pause')
}

/** A dialog the capture window opens: while it is up, the window stays. */
export async function overCapture<T>(sender: WebContents, open: () => Promise<T>): Promise<T> {
  const w = BrowserWindow.fromWebContents(sender)
  if (!isCaptureWindow(w) || w === null) return open()
  dialogs++
  try {
    return await open()
  } finally {
    dialogs--
    if (capturing && !w.isDestroyed() && deps?.background === false) w.focus()
  }
}

/**
 * Hold the key quick capture has, letting go of the last: a global action's
 * keys are this Mac's, in its preferences, never a workspace's.
 */
export function refreshCaptureKey(): void {
  if (deps === null) return
  if (held !== null) {
    globalShortcut.unregister(held)
    held = null
  }
  const keymap = deps.preferences?.get().keymap ?? {}
  const keys = Object.hasOwn(keymap, QUICK_CAPTURE_ACTION) ? (keymap[QUICK_CAPTURE_ACTION] ?? null) : QUICK_CAPTURE_KEYS
  const accelerator = keys === null ? null : acceleratorOf(keys)
  let registered = false
  if (accelerator !== null) {
    try {
      registered = globalShortcut.register(accelerator, openCapture)
    } catch {
      // why: Electron throws on a shortcut it can't read; it is reported as not registered.
      registered = false
    }
    if (registered) held = accelerator
  }
  status = { keys, registered }
}

/** The open workspace's draft, as last saved; null when there is none. */
function readDraft(): CaptureDraft | null {
  const file = deps?.draftFile() ?? null
  if (file === null) return null
  try {
    const draft: unknown = JSON.parse(readFileSync(file, 'utf8'))
    return isCaptureDraft(draft) ? draft : null
  } catch {
    // why: no draft (the file is gone, or isn't one) opens an empty capture.
    return null
  }
}

/** Keep the draft, any invitation link left out of it; a blank one, or none (landed, thrown away), removes the file. */
function writeDraft(draft: unknown): void {
  const file = deps?.draftFile() ?? null
  if (file === null) return
  try {
    const saved = isCaptureDraft(draft) ? draftToSave(draft) : null
    if (saved !== null && !isBlankDraft(saved)) writeFileSync(file, `${JSON.stringify(saved)}\n`, 'utf8')
    else rmSync(file, { force: true })
  } catch (err) {
    console.error('[capture] the draft was not saved', err)
  }
}

/** Hold the key, and answer the capture window's calls. */
export function installQuickCapture(d: QuickCaptureDeps): void {
  deps = d
  refreshCaptureKey()
  app.on('will-quit', () => { globalShortcut.unregisterAll() })

  // The palette's "Quick capture", in any window.
  handleFromApp('aleph:open_capture', () => { openCapture() })
  // The capture window's renderer is up: whether a capture waits for it.
  handleFromApp('aleph:capture_ready', event => {
    if (!isCaptureWindow(BrowserWindow.fromWebContents(event.sender))) return false
    listening = true
    return capturing
  })
  // The draft, kept beside the workspace's index between captures and launches.
  handleFromApp('aleph:capture_draft', event =>
    isCaptureWindow(BrowserWindow.fromWebContents(event.sender)) ? readDraft() : null,
  )
  handleFromApp('aleph:save_capture_draft', (event, draft: unknown) => {
    if (isCaptureWindow(BrowserWindow.fromWebContents(event.sender))) writeDraft(draft)
  })
  handleFromApp('aleph:capture_done', event => {
    if (isCaptureWindow(BrowserWindow.fromWebContents(event.sender))) finish()
  })
  // The pointer over the clear part of the window: clicks go through to the
  // app below, and moves still arrive, to say when it is back over the box.
  handleFromApp('aleph:capture_mouse', (event, through: unknown) => {
    const w = BrowserWindow.fromWebContents(event.sender)
    if (!isCaptureWindow(w) || w === null) return
    w.setIgnoreMouseEvents(through === true, { forward: true })
  })
  // This window draws no Join window, so a link pasted in it goes on to the main
  // window (#2414). It is a secret: nothing here keeps or logs it. The main
  // window coming forward takes the keys, which puts this one away.
  handleFromApp('aleph:capture_join', (event, link: unknown) =>
    isCaptureWindow(BrowserWindow.fromWebContents(event.sender)) && typeof link === 'string' && d.openInvitation(link),
  )
  handleFromApp('aleph:capture_key_status', () => status)
}
