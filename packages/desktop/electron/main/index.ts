// Electron main process — application bootstrap.
//
// Port of the Rust `run()` in src-tauri/src/lib.rs: resolve the workspace,
// open the derived index, load the org file into it, start the debounced
// background flusher, register IPC, and open the window.

import { app, BrowserWindow, screen, shell } from 'electron'
import type { Database } from 'better-sqlite3'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { openReadonlyConnection } from './db/index.js'
import { loadWorkspace } from './org-sync/load.js'
import { syncWorkspace } from './org-sync/sync.js'
import { syncTagTemplate } from './services/blocks.js'
import type { Ctx } from './services/context.js'
import { registerIpc } from './ipc/index.js'
import { notifyGraphChanged } from './ipc/graph-changed.js'
import { buildAppMenu } from './menu.js'
import { resolveWorkspace, type WorkspaceStatus } from './workspace.js'
import { acquireWorkspaceLock } from './workspace-lock.js'
import { openWorkspaceIndex } from './open-workspace.js'
import { DEFAULT_WINDOW_SIZE, placeOnDisplays, readWindowState, writeWindowState } from './window-state.js'

// Must run before anything reads the app name, including the default menu and
// `app.getPath('userData')`. In a packaged build the name comes from the
// bundle; in development Electron falls back to its own, which is why the menu
// bar and the About box would otherwise say "Electron".
app.setName('Aleph')

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const RENDERER_DEV_URL = process.env['ELECTRON_RENDERER_URL']

/** How long the flusher waits for quiet before writing the org file. */
const ORG_FLUSH_DEBOUNCE_MS = 1000

let ctx: Ctx | null = null
let orgPath = ''
let workspaceStatus: WorkspaceStatus = { path: null, status: 'not_configured' }
let releaseWorkspaceLock: (() => void) | null = null

/**
 * Debounced org writer.
 *
 * Write commands return as soon as SQLite is updated and only signal here, so
 * file I/O never sits on the keystroke path. Worst case on a crash is the last
 * second of edits, and since the org file is the source of truth the index
 * rebuilds from it on the next launch anyway.
 */
function makeFlusher(readDb: Database, file: string): () => void {
  let timer: NodeJS.Timeout | null = null
  return () => {
    if (timer !== null) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      try {
        // A separate read-only connection, so serializing never blocks a
        // write arriving from the UI. WAL makes that safe.
        syncWorkspace(readDb, file)
      } catch (err) {
        console.error('[org] background sync failed:', err)
      }
    }, ORG_FLUSH_DEBOUNCE_MS)
  }
}

function flushNow(): void {
  if (ctx === null || orgPath === '') return
  try {
    syncWorkspace(ctx.db, orgPath)
  } catch (err) {
    console.error('[org] final sync on exit failed:', err)
  }
}

// The sidebar is a translucent strip, and what shows through it is the
// desktop behind the window, blurred by macOS itself — CSS cannot reach
// outside the window to do that. It costs two window options: the native
// material, and a transparent background colour so the web layer is not an
// opaque sheet in front of it. Everything the renderer does NOT want to see
// through is painted opaque by `.app-layout::before` (see outliner.css).
//
// Both are macOS-only. `vibrancy` is a no-op elsewhere, but the transparent
// background is not: on a platform with no material behind it, it would make
// the window itself see-through.
const MATERIAL =
  process.platform === 'darwin'
    ? { vibrancy: 'sidebar' as const, backgroundColor: '#00000000' }
    : {}

// Development affordance: run without ever showing the window.
//
//   ALEPH_BACKGROUND=1
//
// A session driven over CDP (Playwright, `_electron.launch`) needs the
// renderer, not a visible window. `show()` activates the app, and on macOS
// that takes the screen, the keyboard and the pointer away from whatever
// the user is doing — every probe run interrupts them. With this set the
// window stays hidden and input arrives through the debugger, which never
// needed OS focus in the first place.
//
// Background throttling comes off with it. A hidden page is one Chromium
// stops painting: `requestAnimationFrame` all but halts, and the animation
// clock is the thing a motion probe exists to measure. The cost is a window
// that keeps rendering while invisible, which is the point here and would
// be waste anywhere else — hence the flag rather than a default.
const BACKGROUND = process.env['ALEPH_BACKGROUND'] === '1'

function createWindow(): BrowserWindow {
  // The size and place it had last time, when they still land on a display
  // (`window-state.ts`); the default size otherwise.
  const stateDir = app.getPath('userData')
  const saved = readWindowState(stateDir)
  const bounds = saved ? placeOnDisplays(saved, screen.getAllDisplays().map(d => d.workArea)) : null
  const win = new BrowserWindow({
    ...(bounds ?? DEFAULT_WINDOW_SIZE),
    show: false,
    // `hidden` keeps the macOS traffic lights; `frame: false` would remove
    // them. See decision D4.
    titleBarStyle: 'hidden',
    // The lights are 14px, so y: 19 centres them 26px down — the centre line
    // of the renderer's titlebar row (`--titlebar-top` in outliner.css).
    // Finder's lights and toolbar buttons share one line at that height.
    trafficLightPosition: { x: 20, y: 19 },
    ...MATERIAL,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: !BACKGROUND,
    },
  })

  if (bounds !== null && saved?.maximized === true) win.maximize()
  // Kept as the user leaves it: after a move or a resize ends, and on close.
  // The normal bounds, so a maximized window reopens maximized over the
  // size it restores to.
  const keepState = () => {
    if (win.isDestroyed() || win.isFullScreen()) return
    writeWindowState(stateDir, { ...win.getNormalBounds(), maximized: win.isMaximized() })
  }
  win.on('moved', keepState)
  win.on('resized', keepState)
  win.on('close', keepState)

  if (!BACKGROUND) win.once('ready-to-show', () => win.show())

  // Development affordance: capture the window's own pixels to a file and
  // quit. Uses the renderer's compositor rather than a screen grab, so it
  // works with the display asleep or the machine locked, which is the only
  // way to review visual work on a headless session.
  //   ALEPH_SHOT=/path/out.png [ALEPH_SHOT_THEME=dark] [ALEPH_SHOT_DELAY=2500]
  const shotPath = process.env['ALEPH_SHOT']
  if (shotPath !== undefined && shotPath !== '') {
    const theme = process.env['ALEPH_SHOT_THEME']
    const delay = Number(process.env['ALEPH_SHOT_DELAY'] ?? 2500)
    win.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        void (async () => {
          if (theme === 'dark' || theme === 'light') {
            await win.webContents.executeJavaScript(
              `document.documentElement.setAttribute('data-theme', ${JSON.stringify(theme)})`,
            )
            await new Promise(r => setTimeout(r, 250))
          }
          // Optional setup script, so a capture can land on a view with real
          // content rather than whatever the app opens on.
          const setup = process.env['ALEPH_SHOT_JS']
          if (setup !== undefined && setup !== '') {
            await win.webContents.executeJavaScript(setup)
            await new Promise(r => setTimeout(r, Number(process.env['ALEPH_SHOT_SETTLE'] ?? 1200)))
          }
          const image = await win.webContents.capturePage()
          writeFileSync(shotPath, image.toPNG())
          // `app.exit` tears the process down mid-flight, and macOS reports
          // that as "Electron quit unexpectedly" — a crash dialog per capture,
          // which is alarming and indistinguishable from the app really
          // failing. Ask for a normal quit instead. The hard exit stays as a
          // backstop: on macOS closing the last window does NOT end the
          // process, so without one a capture run can sit there forever.
          win.destroy()
          app.quit()
          setTimeout(() => app.exit(0), 3000)
        })()
      }, delay)
    })
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  if (RENDERER_DEV_URL) void win.loadURL(RENDERER_DEV_URL)
  else void win.loadFile(path.join(__dirname, '../renderer/index.html'))

  return win
}

function bootstrap(): void {
  const appDataDir = app.getPath('userData')

  // Write crash detail next to the workspace config, matching the Rust panic
  // hook. Installed here rather than at process start so the path is known.
  const crashLogPath = path.join(appDataDir, 'crash.log')
  process.on('uncaughtException', err => {
    const msg = `[UNCAUGHT] ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`
    console.error(msg)
    try {
      writeFileSync(crashLogPath, msg)
    } catch {
      // Nothing useful to do if even the crash log cannot be written.
    }
  })

  workspaceStatus = resolveWorkspace(appDataDir)

  // One writer per org file: another copy of Aleph with its own data
  // directory may have this workspace open already (./workspace-lock.ts).
  if (workspaceStatus.status === 'ready' && workspaceStatus.path !== null) {
    const lock = acquireWorkspaceLock(workspaceStatus.path)
    if (lock.held) releaseWorkspaceLock = lock.release
    else workspaceStatus = { path: workspaceStatus.path, status: 'in_use' }
  }

  // Only open the index when there is a usable workspace. Otherwise the
  // renderer shows the setup screen and calls the workspace channels, which
  // do not need a database.
  let openedDb: Database | null = null
  if (workspaceStatus.status === 'ready' && workspaceStatus.path !== null) {
    const opened = openWorkspaceIndex(appDataDir, workspaceStatus.path, (d, content) =>
      loadWorkspace(d, content, {
        // The template broadcast runs inside the load, so signalling the
        // flusher from it would be redundant — the caller syncs immediately
        // afterwards.
        syncTagTemplate: (dd, tag, now) =>
          syncTagTemplate({ db: dd, requestOrgSync: () => {} }, tag, now),
      }),
    )
    if (opened.ok) {
      openedDb = opened.db
    } else {
      // Nothing is written: the file stays as it is (./open-workspace.ts).
      const detail = opened.error instanceof Error ? (opened.error.stack ?? opened.error.message) : String(opened.error)
      console.error('[org] the workspace could not be loaded:', detail)
      try {
        writeFileSync(path.join(appDataDir, 'startup-error.log'), `${detail}\n`)
      } catch {
        // Nothing further to try.
      }
      workspaceStatus = { path: workspaceStatus.path, status: 'unreadable' }
      releaseWorkspaceLock?.()
      releaseWorkspaceLock = null
    }
  }

  if (openedDb !== null && workspaceStatus.path !== null) {
    orgPath = workspaceStatus.path
    const db = openedDb

    try {
      syncWorkspace(db, orgPath)
    } catch (err) {
      console.error('[org] initial sync failed:', err)
    }

    const readDb = openReadonlyConnection(appDataDir)
    const flush = makeFlusher(readDb, orgPath)
    // A write that stales the org file changed the graph: the window hears
    // it too, so a search node on screen runs again.
    const requestOrgSync = () => {
      flush()
      notifyGraphChanged()
    }
    ctx = { db, requestOrgSync }
  }

  registerIpc({
    getCtx: () => ctx,
    appDataDir,
    getWorkspaceStatus: () => workspaceStatus,
    getOrgPath: () => orgPath,
  })
}

// A failure here leaves a window with no data and no explanation, so record
// it where it can be found. Electron's main-process stdout does not reach a
// terminal on macOS when launched from a bundle.
// A second launch with the same data directory brings the first one's window
// forward and goes. It must stop before bootstrap, whose first sync writes the
// org file.
const isFirstInstance = app.requestSingleInstanceLock()
if (!isFirstInstance) app.quit()

app.on('second-instance', () => {
  const win = BrowserWindow.getAllWindows()[0]
  if (win === undefined) return
  if (win.isMinimized()) win.restore()
  win.focus()
})

try {
  if (isFirstInstance) bootstrap()
} catch (err) {
  const detail = err instanceof Error ? (err.stack ?? err.message) : String(err)
  console.error('[bootstrap] failed:', detail)
  try {
    writeFileSync(path.join(app.getPath('userData'), 'startup-error.log'), `${detail}\n`)
  } catch {
    // Nothing further to try.
  }
}

void app.whenReady().then(() => {
  if (!isFirstInstance) return
  buildAppMenu()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// One last synchronous write before exit, so the final second of edits is not
// lost to the debounce.
app.on('before-quit', flushNow)
app.on('will-quit', () => releaseWorkspaceLock?.())

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
