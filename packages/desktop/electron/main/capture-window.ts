// Quick capture (W2, docs/plans/tabs-and-windows.md): the global key, and
// the small window it opens over whatever app is in front, holding one real
// row at the end of today's day node.
//
// The window is made on the first press and kept hidden after, so the next
// press shows it at once. The renderer makes the row and ends it through the
// data channels (`start_capture`, `end_capture`), which the walk log and the
// other windows hear as any write; this module only shows, sizes and hides
// the window, holds the key, and remembers the row the window is on, so a
// blank one still goes when Aleph quits with the window open.

import { app, BrowserWindow, globalShortcut, ipcMain, screen, type BrowserWindowConstructorOptions } from 'electron'
import { acceleratorOf, QUICK_CAPTURE_ACTION, QUICK_CAPTURE_KEYS, type CaptureKeyStatus } from '@aleph/shared'
import type { Ctx } from './services/context.js'
import { endCapture } from './services/quick-capture.js'
import type { PreferenceStore } from './preferences.js'

// The row's box sits at the top; the rest is clear, room for its `#` and
// `@` menus, and lets clicks through to the app below (`capture_mouse`).
const WIDTH = 600
const HEIGHT = 440

export interface QuickCaptureDeps {
  preferences: PreferenceStore | null
  getCtx: () => Ctx | null
  /** The options every window shares: its preload and sandbox. */
  windowOptions: BrowserWindowConstructorOptions
  /** Load the renderer into `win`, at `hash`. */
  load: (win: BrowserWindow, hash: string) => void
  /** No window is ever shown (`ALEPH_BACKGROUND`). */
  background: boolean
}

let deps: QuickCaptureDeps | null = null
let win: BrowserWindow | null = null
/** A capture is open: the key was pressed and the window hasn't gone. */
let capturing = false
/** The renderer is listening for the next capture. */
let listening = false
/** The row the open capture holds. */
let row: string | null = null
/** The key was pressed over another app: it gets the keys back after. */
let cameFromElsewhere = false
let status: CaptureKeyStatus = { keys: QUICK_CAPTURE_KEYS, registered: false }
let held: string | null = null

/** Whether `w` is the capture window, which no app-wide lookup should pick. */
export function isCaptureWindow(w: BrowserWindow | null | undefined): boolean {
  return w !== null && w !== undefined && w === win
}

/** Open the capture, or bring the open one forward. */
export function openCapture(): void {
  if (deps === null) return
  if (capturing && win !== null && !win.isDestroyed()) {
    if (!deps.background) win.focus()
    return
  }
  const focused = BrowserWindow.getFocusedWindow()
  cameFromElsewhere = focused === null
  capturing = true
  if (win === null || win.isDestroyed()) {
    win = makeWindow(deps)
  } else if (listening) {
    win.webContents.send('aleph:capture-begin')
  }
  place(win)
  if (!deps.background && win.webContents.isLoading()) win.once('ready-to-show', () => showCapture())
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
    hasShadow: true,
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

/** A fifth of the way down the screen the pointer is on, centred. */
function place(w: BrowserWindow): void {
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  w.setBounds({
    x: Math.round(area.x + (area.width - WIDTH) / 2),
    y: Math.round(area.y + area.height / 5),
    width: WIDTH,
    height: HEIGHT,
  })
}

/** The window went: hidden for the next press, and the keys given back. */
function finish(): void {
  capturing = false
  row = null
  if (win === null || win.isDestroyed()) return
  const wasShown = win.isVisible()
  win.hide()
  // Showing the window brought Aleph forward over the app the key was
  // pressed in; hiding Aleph hands that app its keys back.
  if (wasShown && cameFromElsewhere && process.platform === 'darwin') app.hide()
}

/** Hold the key the keymap gives quick capture, letting go of the last. */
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
      registered = false
    }
    if (registered) held = accelerator
  }
  status = { keys, registered }
}

/** A blank row the open capture holds goes before Aleph quits. */
export function endOpenCapture(): void {
  const ctx = deps?.getCtx() ?? null
  if (ctx === null || row === null) return
  try {
    endCapture(ctx, row)
  } catch (err) {
    console.error('[capture] the open capture did not end', err)
  }
  row = null
}

/** Hold the key, and answer the capture window's calls. */
export function installQuickCapture(d: QuickCaptureDeps): void {
  deps = d
  refreshCaptureKey()
  app.on('will-quit', () => globalShortcut.unregisterAll())

  // The palette's "Quick capture", in any window.
  ipcMain.handle('aleph:open_capture', () => openCapture())
  // The capture window's renderer is up: whether a capture waits for it.
  ipcMain.handle('aleph:capture_ready', event => {
    if (!isCaptureWindow(BrowserWindow.fromWebContents(event.sender))) return false
    listening = true
    return capturing
  })
  ipcMain.handle('aleph:capture_row', (event, blockId: string) => {
    if (isCaptureWindow(BrowserWindow.fromWebContents(event.sender)) && typeof blockId === 'string') row = blockId
  })
  ipcMain.handle('aleph:capture_done', event => {
    if (isCaptureWindow(BrowserWindow.fromWebContents(event.sender))) finish()
  })
  // The pointer over the clear part of the window: clicks go through to the
  // app below, and moves still arrive, to say when it is back over the box.
  ipcMain.handle('aleph:capture_mouse', (event, through: boolean) => {
    const w = BrowserWindow.fromWebContents(event.sender)
    if (!isCaptureWindow(w) || w === null) return
    w.setIgnoreMouseEvents(through === true, { forward: true })
  })
  ipcMain.handle('aleph:capture_key_status', () => status)
}
