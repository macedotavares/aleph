// Electron main process — application bootstrap.
//
// A0 scaffold. This file currently only creates the window; the workspace
// resolution, SQLite index, org pipeline and IPC handlers land in A2-A5.
// See docs/plans/electron-port.md.

import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Vite injects these at build time. In dev the renderer is served by Vite;
// in production it is a file on disk next to the main bundle.
const RENDERER_DEV_URL = process.env['ELECTRON_RENDERER_URL']

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    show: false,

    // Window chrome — mirrors the Tauri config this port replaces.
    // `hidden` (not `frame: false`) keeps the macOS traffic lights visible.
    // See decision D4 in docs/plans/electron-port.md.
    titleBarStyle: 'hidden',
    trafficLightPosition: { x: 24, y: 32 },

    webPreferences: {
      preload: path.join(__dirname, '../preload/index.cjs'),
      // Security posture required by the port plan (A4). Set here from the
      // start so nothing downstream is built against weaker assumptions.
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  // Avoid the white flash before first paint.
  win.once('ready-to-show', () => win.show())

  // Anything that tries to open a new window goes to the OS browser instead.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  if (RENDERER_DEV_URL) {
    void win.loadURL(RENDERER_DEV_URL)
  } else {
    void win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  return win
}

// A0 smoke test only — proves main <-> preload <-> renderer round-trips.
// Removed in A4 when the real channel surface lands.
ipcMain.handle('aleph:ping', () => `pong from Electron ${process.versions.electron}`)

void app.whenReady().then(() => {
  createWindow()

  // macOS: re-create a window when the dock icon is clicked and none are open.
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// macOS keeps the app alive with no windows; every other platform quits.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
