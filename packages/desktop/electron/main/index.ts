// Electron main process — application bootstrap.
//
// Port of the Rust `run()` in src-tauri/src/lib.rs: resolve the workspace,
// open the derived index, load the org file into it, start the debounced
// background flusher, register IPC, and open the window.

import { app, BrowserWindow, shell } from 'electron'
import type { Database } from 'better-sqlite3'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { openDatabase, openReadonlyConnection } from './db/index.js'
import { loadWorkspace } from './org-sync/load.js'
import { syncWorkspace } from './org-sync/sync.js'
import { syncTagTemplate } from './services/blocks.js'
import type { Ctx } from './services/context.js'
import { registerIpc } from './ipc/index.js'
import { buildAppMenu } from './menu.js'
import { resolveWorkspace, type WorkspaceStatus } from './workspace.js'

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

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    show: false,
    // `hidden` keeps the macOS traffic lights; `frame: false` would remove
    // them. See decision D4.
    titleBarStyle: 'hidden',
    trafficLightPosition: { x: 24, y: 32 },
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  win.once('ready-to-show', () => win.show())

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

  // Only open the index when there is a usable workspace. Otherwise the
  // renderer shows the setup screen and calls the workspace channels, which
  // do not need a database.
  if (workspaceStatus.status === 'ready' && workspaceStatus.path !== null) {
    orgPath = workspaceStatus.path
    const db = openDatabase(appDataDir)

    try {
      const content = readFileSync(orgPath, 'utf8')
      loadWorkspace(db, content, {
        // The template broadcast runs inside the load, so signalling the
        // flusher from it would be redundant — the caller syncs immediately
        // afterwards.
        syncTagTemplate: (d, tag, now) =>
          syncTagTemplate({ db: d, requestOrgSync: () => {} }, tag, now),
      })
    } catch (err) {
      console.error('[org] failed to rebuild the index from the workspace:', err)
    }

    try {
      syncWorkspace(db, orgPath)
    } catch (err) {
      console.error('[org] initial sync failed:', err)
    }

    const readDb = openReadonlyConnection(appDataDir)
    const requestOrgSync = makeFlusher(readDb, orgPath)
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
try {
  bootstrap()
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
  buildAppMenu()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// One last synchronous write before exit, so the final second of edits is not
// lost to the debounce.
app.on('before-quit', flushNow)

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
