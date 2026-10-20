// IPC registration.
//
// One generic `aleph:invoke` channel dispatches through the handler registry,
// plus a handful of app-level channels that do not touch the database.
//
// A handler throw is wrapped so it names the operation and its arguments —
// see `failure.ts`. The service's own text stays at the front of the message,
// so the `NotFound:` / `Database error:` prefixes the Rust produced are
// unchanged.

import { overCapture, refreshCaptureKey } from '../capture-window.js'
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } from 'electron'
import { takeOpenUrl } from '../url-scheme.js'
import { DEFAULT_WORKSPACE_SETTINGS, isThemePreference, type CopyRowsRequest, type Keymap, type RenamedAsset, type WorkspaceSettings } from '@aleph/shared'
import { linkOffer, linkPreview } from '../link-preview.js'
import { asWindow } from './graph-changed.js'
import type { Ctx } from '../services/context.js'
import { HANDLERS } from './registry.js'
import { CHANNELS, READ, UPKEEP } from '../services/activity-channels.js'
import { ipcFailure, summariseArgs } from './failure.js'
import { assetStorageStats, copyAssetIntoWorkspace, renameAsset, resolveAssetPath, saveAsset, unusedAssetFiles } from '../services/assets.js'
import { relinkAsset } from '../services/asset-links.js'
import { copyRows } from '../services/rows-clipboard.js'
import { AppError } from '../services/context.js'
import type { PreferenceStore } from '../preferences.js'
import { readWorkspaceSettings, writeWorkspaceSettings } from '../workspace-settings.js'
import {
  createWorkspace,
  forgetRecentWorkspace,
  listRecentWorkspaces,
  openUrl,
  openWorkspaceDir,
  pickExistingWorkspace,
  pickNewWorkspaceFolder,
  revealWorkspace,
  type WorkspaceStatus,
} from '../workspace.js'

export interface IpcDeps {
  /** Null until a workspace is open — the setup screen runs without one. */
  getCtx: () => Ctx | null
  appDataDir: string
  getWorkspaceStatus: () => WorkspaceStatus
  /** The open workspace's folder; null while none is open. */
  getWorkspaceDir: () => string | null
  getOrgPath: () => string
  /** Open another workspace folder in place of the current one. */
  switchWorkspace: (dir: string) => void
  /** The app's preferences, the custom shortcuts among them (K2). */
  preferences?: PreferenceStore
  /** File › New Window's, for the palette (W1). */
  newWindow?: () => void
}

/** The absolute file a renderer-supplied relPath may touch: inside the
 *  open workspace's assets/, or refused. */
function requireAsset(deps: IpcDeps, relPath: string): string {
  const dir = deps.getWorkspaceDir()
  if (dir === null) throw AppError.invalidInput('No workspace is open')
  const file = resolveAssetPath(dir, relPath)
  if (file === null) throw AppError.invalidInput(`Not an attachment path: ${relPath}`)
  return file
}

/**
 * The context a call answers from. A call made while a node's history is in
 * view carries its scope (H2, docs/plans/history.md): a read answers from
 * that version's scratch index, Aleph's upkeep runs there too, and a write
 * is refused. History's own calls always answer from the live workspace.
 */
function scoped(
  ctx: Ctx,
  channel: string,
  args: Record<string, unknown>,
  reads = CHANNELS[channel] === READ || CHANNELS[channel] === UPKEEP,
): { ctx: Ctx; args: Record<string, unknown> } {
  const scope = args['atVersion']
  if (typeof scope !== 'string') return { ctx, args }
  const { atVersion: _scope, ...rest } = args
  if (channel.startsWith('history_')) return { ctx, args: rest }
  if (!reads) throw AppError.invalidInput(`A past version is read-only: ${channel}`)
  if (ctx.versions === undefined) throw AppError.invalidInput('No history in this session')
  return { ctx: ctx.versions.ctx(scope), args: rest }
}

export function registerIpc(deps: IpcDeps): void {
  ipcMain.handle('aleph:invoke', (event, channel: string, given: Record<string, unknown>) =>
    // Its writes name its window (W1): the others refresh what they show.
    asWindow(event.sender.id, () => invokeChannel(channel, given)))

  // Several calls in one round trip (2026-10-16): what a page asks in one
  // tick, each row's reads as it mounts, crosses once. Each call runs as
  // `aleph:invoke` runs it, in order and under its window; the answers come
  // back together, each failure its call's own.
  ipcMain.handle('aleph:invoke_many', async (event, calls: Array<[string, Record<string, unknown>]>) => {
    const started = calls.map(([channel, given]) => {
      try {
        return Promise.resolve(asWindow(event.sender.id, () => invokeChannel(channel, given)))
      } catch (err) {
        return Promise.reject(err)
      }
    })
    const settled = await Promise.allSettled(started)
    return settled.map((s) =>
      s.status === 'fulfilled'
        ? { ok: true, value: s.value }
        : { ok: false, error: s.reason instanceof Error ? s.reason.message : String(s.reason) },
    )
  })

  const invokeChannel = (channel: string, given: Record<string, unknown>): unknown => {
    const handler = HANDLERS[channel]
    if (handler === undefined) throw new Error(`Unknown channel: ${channel}`)

    const live = deps.getCtx()
    if (live === null) {
      throw new Error(`No workspace is open; cannot handle ${channel}`)
    }
    const { ctx, args } = scoped(live, channel, given ?? {})
    try {
      // A write is logged for the activity log once it returns; a read, or a
      // call that fails, is not.
      const logged = ctx.activity?.beforeCall(ctx.db, channel, args ?? {}) ?? null
      const out = handler(ctx, args ?? {})
      // An async handler fails later, past this try: its failure gets the
      // same wrapping and logging.
      if (out instanceof Promise) {
        return out.then(
          (value: unknown) => {
            logged?.(value)
            return value
          },
          (err: unknown) => {
            console.error(`[ipc] ${channel}(${summariseArgs(args)}) failed:`, err)
            throw ipcFailure(channel, args, err)
          },
        )
      }
      logged?.(out)
      return out
    } catch (err) {
      // Logged here as well as thrown: the renderer may swallow a rejection
      // (several call sites are fire-and-forget `.then()` chains with no
      // catch), and a write that silently fails is the worst case this
      // exists to prevent.
      console.error(`[ipc] ${channel}(${summariseArgs(args)}) failed:`, err)
      throw ipcFailure(channel, args, err)
    }
  }

  // Windows (W1, docs/plans/tabs-and-windows.md): a window's own id, which
  // the graph-changed message names; and closing it, when its last tab goes.
  ipcMain.handle('aleph:window_id', event => event.sender.id)
  ipcMain.handle('aleph:close_window', event => {
    BrowserWindow.fromWebContents(event.sender)?.close()
  })
  ipcMain.handle('aleph:new_window', () => deps.newWindow?.())
  // The aleph:// link the app was launched with, or one that came before a
  // window could hear it (../url-scheme.ts); the window asks once on mount.
  ipcMain.handle('aleph:take_open_url', () => takeOpenUrl())

  // A copy of rows (docs/plans/rows-on-the-clipboard.md): synchronous, the
  // only channel that is, since the copy event sets its data before it
  // returns. A failure travels back as a value; a throw here would leave
  // the renderer waiting.
  ipcMain.on('aleph:copy-rows-sync', (event, request: CopyRowsRequest & { atVersion?: string }) => {
    const live = deps.getCtx()
    try {
      if (live === null) throw new Error('No workspace is open; cannot copy rows')
      // Rows copied from a past version are its rows (H2).
      const { ctx, args } = scoped(live, 'copy_rows', request as unknown as Record<string, unknown>, true)
      event.returnValue = { ok: true, value: copyRows(ctx, args as unknown as CopyRowsRequest) }
    } catch (err) {
      console.error('[ipc] copy-rows-sync failed:', err)
      event.returnValue = { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })
  // The window's own paste, as the Edit menu's Paste runs it: Paste as
  // Clones marks the next paste, then asks for it.
  ipcMain.handle('aleph:trigger-paste', event => event.sender.paste())

  ipcMain.handle('aleph:get_org_path', () => deps.getOrgPath())
  ipcMain.handle('aleph:get_workspace_status', () => deps.getWorkspaceStatus())
  ipcMain.handle('aleph:open_workspace_dir', (_e, dir: string) =>
    openWorkspaceDir(deps.appDataDir, dir, deps.switchWorkspace),
  )
  ipcMain.handle('aleph:create_workspace', (_e, dir: string) =>
    createWorkspace(deps.appDataDir, dir, deps.switchWorkspace),
  )
  ipcMain.handle('aleph:list_recent_workspaces', () => listRecentWorkspaces(deps.appDataDir))
  // The workspace's own settings, in its folder (docs/plans/workspace-settings.md),
  // read from the file each time, so a sync's change is read at the next ask.
  ipcMain.handle('aleph:get_workspace_settings', () => {
    const dir = deps.getWorkspaceStatus().dir
    return dir === null ? { ...DEFAULT_WORKSPACE_SETTINGS } : readWorkspaceSettings(dir)
  })
  ipcMain.handle('aleph:set_workspace_settings', (_e, patch: Partial<WorkspaceSettings>) => {
    const dir = deps.getWorkspaceStatus().dir
    if (dir === null || patch === null || typeof patch !== 'object') return { ...DEFAULT_WORKSPACE_SETTINGS }
    const next = writeWorkspaceSettings(dir, patch)
    // Every window shows the workspace's name: all of them take the change.
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send('aleph:workspace-settings-changed', next)
    return next
  })
  ipcMain.handle('aleph:show_emoji_panel', () => app.showEmojiPanel())
  ipcMain.handle('aleph:forget_recent_workspace', (_e, path: string) =>
    forgetRecentWorkspace(deps.appDataDir, path),
  )
  ipcMain.handle('aleph:reveal_workspace', (_e, path: string) =>
    revealWorkspace(deps.appDataDir, path),
  )
  ipcMain.handle('aleph:open_url', (_e, url: string) => openUrl(url))
  // Attachments (A1, docs/plans/attachments.md): the bytes land in the
  // workspace folder's assets/, and the link the caller inserts is an
  // ordinary text edit, so this writes no SQLite and asks for no sync.
  ipcMain.handle('aleph:save_asset', (_e, name: string, bytes: ArrayBuffer) => {
    const dir = deps.getWorkspaceDir()
    if (dir === null) throw AppError.invalidInput('No workspace is open')
    return saveAsset(dir, name, new Uint8Array(bytes))
  })
  // A2 (docs/plans/attachments.md): the row menu's "Attach file…" picks
  // files and copies each into assets/; open and reveal act on a link's
  // relPath, resolved through the same gate as the aleph-asset: protocol.
  ipcMain.handle('aleph:pick_attachments', async (e) => {
    const dir = deps.getWorkspaceDir()
    if (dir === null) throw AppError.invalidInput('No workspace is open')
    // From quick capture's window, which would go at the dialog's focus.
    const result = await overCapture(e.sender, () => dialog.showOpenDialog({
      title: 'Attach a file',
      buttonLabel: 'Attach',
      properties: ['openFile', 'multiSelections'],
    }))
    if (result.canceled) return []
    return result.filePaths.map(p => copyAssetIntoWorkspace(dir, p))
  })
  // The Storage section (A3): what assets/ holds, and the one deleter —
  // unused files recomputed at action time and moved to the OS trash.
  ipcMain.handle('aleph:asset_storage_stats', () => {
    const dir = deps.getWorkspaceDir()
    const ctx = deps.getCtx()
    if (dir === null || ctx === null) return { files: 0, bytes: 0, unused: [] }
    return assetStorageStats(dir, ctx.db)
  })
  ipcMain.handle('aleph:trash_unused_assets', async () => {
    const dir = deps.getWorkspaceDir()
    const ctx = deps.getCtx()
    if (dir === null || ctx === null) throw AppError.invalidInput('No workspace is open')
    const files = unusedAssetFiles(dir, ctx.db)
    for (const file of files) await shell.trashItem(file)
    return files.length
  })
  ipcMain.handle('aleph:rename_asset', (_e, relPath: string, newName: string): RenamedAsset => {
    const dir = deps.getWorkspaceDir()
    if (dir === null) throw AppError.invalidInput('No workspace is open')
    const renamed = renameAsset(dir, relPath, newName)
    // Every link to the file follows it, and its widths (./services/asset-links.ts).
    const ctx = deps.getCtx()
    const touched = ctx !== null ? relinkAsset(ctx, relPath, renamed.relPath) : []
    return { ...renamed, touched }
  })
  ipcMain.handle('aleph:open_asset', (_e, relPath: string) => {
    const file = requireAsset(deps, relPath)
    return shell.openPath(file)
  })
  ipcMain.handle('aleph:reveal_asset', (_e, relPath: string) => {
    shell.showItemInFolder(requireAsset(deps, relPath))
  })
  ipcMain.handle('aleph:pick_existing_workspace', () => pickExistingWorkspace())
  ipcMain.handle('aleph:pick_new_workspace_folder', () => pickNewWorkspaceFolder())

  // Appearance. The renderer paints itself from a `data-theme` attribute, but
  // the surfaces Chromium draws natively — scrollbars, and the popup a native
  // <select> opens — follow `nativeTheme` alone. Without this, choosing Dark
  // on a light desktop leaves a white scrollbar down the side of a dark app.
  // The theme is one setting for the app (W1, your answer of 2026-10-09:
  // every window takes the new theme at once, sidebar and page): a change
  // goes to every window, which applies it as its own switch would. The
  // same value again, which each window sends back as it applies, goes
  // nowhere, so the round ends there.
  ipcMain.handle('aleph:set_theme', (_e, preference: string) => {
    if (!isThemePreference(preference)) throw new Error(`Unknown theme: ${preference}`)
    if (nativeTheme.themeSource === preference) return
    nativeTheme.themeSource = preference
    // The preload listens on the same name.
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send('aleph:theme-changed', preference)
  })

  // Custom shortcuts (K2, docs/plans/custom-shortcuts.md): the person's, in
  // app data, read by every window.
  ipcMain.handle('aleph:get_keymap', () => deps.preferences?.get().keymap ?? {})
  ipcMain.handle('aleph:set_keymap', (event, keymap: Keymap) => {
    const clean: Keymap = {}
    for (const [id, keys] of Object.entries(keymap ?? {})) if (typeof keys === 'string' || keys === null) clean[id] = keys
    deps.preferences?.set({ keymap: clean })
    // Every other window keeps its own copy, read as it loaded: quick
    // capture and a second window take the new keys at once (2026-10-11).
    for (const win of BrowserWindow.getAllWindows()) {
      if (win.webContents !== event.sender) win.webContents.send('aleph:keymap-changed', clean)
    }
    // Quick capture's key is a global one, which the main process holds (W2).
    refreshCaptureKey()
  })

  // Web embeds (MD3, docs/plans/media-figures.md): each site's answer, a
  // link's preview, shown only for a site said yes to, and whether to ask
  // about a link, its page read first unless that is turned off.
  ipcMain.handle('aleph:get_preview_sites', () => deps.preferences?.get().previewSites ?? {})
  ipcMain.handle('aleph:set_preview_site', (_e, site: string, answer: boolean | null) => {
    if (typeof site !== 'string' || site === '') return
    const next = { ...(deps.preferences?.get().previewSites ?? {}) }
    if (answer === null) delete next[site]
    else next[site] = answer === true
    deps.preferences?.set({ previewSites: next })
    // Every window keeps its own copy: an answer given in one, quick
    // capture's included, shows in all (2026-10-11).
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send('aleph:preview-sites-changed', next)
  })
  ipcMain.handle('aleph:link_preview', (_e, url: string) => linkPreview(deps.preferences ?? null, String(url)))
  ipcMain.handle('aleph:link_offer', (_e, url: string) => linkOffer(deps.preferences ?? null, String(url)))
  ipcMain.handle('aleph:get_preview_read_ahead', () => deps.preferences?.get().previewReadAhead ?? true)
  ipcMain.handle('aleph:set_preview_read_ahead', (_e, on: boolean) => {
    deps.preferences?.set({ previewReadAhead: on === true })
  })
}
