// Preload — the ONLY bridge between the renderer and the main process.
//
// The window runs with contextIsolation on, nodeIntegration off and sandbox
// on, so this is the entire surface the renderer can reach. It is deliberately
// thin: one generic invoke plus the app-level calls, with no logic of its own.
// Everything typed lives in `src/lib/ipc.ts` on the renderer side.

import { contextBridge, ipcRenderer } from 'electron'

const api = {
  /**
   * Call a data-layer channel. `channel` is validated against the handler
   * registry in the main process; an unknown one rejects rather than
   * silently resolving.
   */
  invoke<T>(channel: string, args?: Record<string, unknown>): Promise<T> {
    return ipcRenderer.invoke('aleph:invoke', channel, args ?? {}) as Promise<T>
  },

  /**
   * Hear about every write the main process makes, whoever made it (see
   * `main/ipc/graph-changed.ts`). Returns the unsubscribe.
   */
  onGraphChanged(callback: () => void): () => void {
    const listener = () => callback()
    ipcRenderer.on('aleph:graph-changed', listener)
    return () => ipcRenderer.removeListener('aleph:graph-changed', listener)
  },

  /**
   * Hear the app menu's "Settings…" (main/menu.ts), whose Cmd+, accelerator
   * the OS handles before the window sees the key. Returns the unsubscribe.
   */
  onOpenSettings(callback: () => void): () => void {
    const listener = () => callback()
    ipcRenderer.on('aleph:open-settings', listener)
    return () => ipcRenderer.removeListener('aleph:open-settings', listener)
  },

  getOrgPath: (): Promise<string> => ipcRenderer.invoke('aleph:get_org_path'),
  getWorkspaceStatus: (): Promise<{ path: string | null; status: string }> =>
    ipcRenderer.invoke('aleph:get_workspace_status'),
  setWorkspacePath: (path: string): Promise<void> =>
    ipcRenderer.invoke('aleph:set_workspace_path', path),
  createWorkspace: (path: string): Promise<void> =>
    ipcRenderer.invoke('aleph:create_workspace', path),
  listRecentWorkspaces: (): Promise<unknown[]> => ipcRenderer.invoke('aleph:list_recent_workspaces'),
  forgetRecentWorkspace: (path: string): Promise<void> =>
    ipcRenderer.invoke('aleph:forget_recent_workspace', path),
  revealWorkspace: (path: string): Promise<void> =>
    ipcRenderer.invoke('aleph:reveal_workspace', path),
  openUrl: (url: string): Promise<void> => ipcRenderer.invoke('aleph:open_url', url),
  pickExistingWorkspace: (): Promise<string | null> =>
    ipcRenderer.invoke('aleph:pick_existing_workspace'),
  pickNewWorkspaceFile: (): Promise<string | null> =>
    ipcRenderer.invoke('aleph:pick_new_workspace_file'),

  /**
   * Hand the appearance choice to Electron, so the surfaces it draws natively
   * match the ones the renderer paints. Takes the same three values the UI
   * offers, `system` included — that one returns control to the OS rather
   * than freezing whatever it currently reports.
   */
  setTheme: (preference: string): Promise<void> =>
    ipcRenderer.invoke('aleph:set_theme', preference),
}

contextBridge.exposeInMainWorld('aleph', api)

export type AlephBridge = typeof api
