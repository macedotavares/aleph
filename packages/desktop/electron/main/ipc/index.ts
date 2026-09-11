// IPC registration.
//
// One generic `aleph:invoke` channel dispatches through the handler registry,
// plus a handful of app-level channels that do not touch the database.
//
// Errors are re-thrown as plain strings. The renderer already handles the
// stringified `AppError` the Rust produced, so keeping that shape means no
// error-handling code in the renderer had to change.

import { BrowserWindow, ipcMain } from 'electron'
import type { Ctx } from '../services/context.js'
import { HANDLERS } from './registry.js'
import {
  createWorkspace,
  openUrl,
  pickExistingWorkspace,
  pickWorkspaceFolder,
  setWorkspacePath,
  type WorkspaceStatus,
} from '../workspace.js'

export interface IpcDeps {
  /** Null until a workspace is open — the setup screen runs without one. */
  getCtx: () => Ctx | null
  appDataDir: string
  getWorkspaceStatus: () => WorkspaceStatus
  getOrgPath: () => string
}

export function registerIpc(deps: IpcDeps): void {
  ipcMain.handle('aleph:invoke', (_event, channel: string, args: Record<string, unknown>) => {
    const handler = HANDLERS[channel]
    if (handler === undefined) throw new Error(`Unknown channel: ${channel}`)

    const ctx = deps.getCtx()
    if (ctx === null) {
      throw new Error(`No workspace is open; cannot handle ${channel}`)
    }
    try {
      return handler(ctx, args ?? {})
    } catch (err) {
      // Preserve the message shape the renderer already parses.
      throw new Error(err instanceof Error ? err.message : String(err))
    }
  })

  ipcMain.handle('aleph:get_org_path', () => deps.getOrgPath())
  ipcMain.handle('aleph:get_workspace_status', () => deps.getWorkspaceStatus())
  ipcMain.handle('aleph:set_workspace_path', (_e, path: string) =>
    setWorkspacePath(deps.appDataDir, path),
  )
  ipcMain.handle('aleph:create_workspace', (_e, dir: string, filename: string | null) =>
    createWorkspace(deps.appDataDir, dir, filename),
  )
  ipcMain.handle('aleph:open_url', (_e, url: string) => openUrl(url))
  ipcMain.handle('aleph:pick_existing_workspace', () => pickExistingWorkspace())
  ipcMain.handle('aleph:pick_workspace_folder', () => pickWorkspaceFolder())

  // Window controls. Dragging is CSS `-webkit-app-region` (decision D4), so
  // there is no start-drag channel — Electron has no such API at all.
  ipcMain.handle('aleph:toggle_maximize', event => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (win === null) return
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
  })
}
