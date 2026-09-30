import type { RecentWorkspace, WorkspaceStatus } from '@aleph/shared'
import * as tauri from '../lib/ipc.js'

export interface WorkspaceService {
  getStatus(): Promise<WorkspaceStatus>
  /** Switch to an existing workspace. Reloads the window on success. */
  setPath(path: string): Promise<void>
  /** Create an empty workspace at a full `.org` path. Reloads the window on success. */
  create(path: string): Promise<void>
  listRecent(): Promise<RecentWorkspace[]>
  forgetRecent(path: string): Promise<void>
  /** Show a recent workspace's file in the system's file manager. */
  reveal(path: string): Promise<void>
  pickExisting(): Promise<string | null>
  pickNewFile(): Promise<string | null>
}

class ElectronWorkspaceService implements WorkspaceService {
  getStatus() {
    return tauri.getWorkspaceStatus()
  }
  setPath(path: string) {
    return tauri.setWorkspacePath(path)
  }
  create(path: string) {
    return tauri.createWorkspace(path)
  }
  listRecent() {
    return tauri.listRecentWorkspaces()
  }
  forgetRecent(path: string) {
    return tauri.forgetRecentWorkspace(path)
  }
  reveal(path: string) {
    return tauri.revealWorkspace(path)
  }
  // The native dialogs live in the main process; a sandboxed renderer cannot
  // open one itself.
  pickExisting(): Promise<string | null> {
    return window.aleph.pickExistingWorkspace()
  }
  pickNewFile(): Promise<string | null> {
    return window.aleph.pickNewWorkspaceFile()
  }
}

export const workspaceService: WorkspaceService = new ElectronWorkspaceService()
