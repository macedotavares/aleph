import type { RecentWorkspace, WorkspaceStatus } from '@aleph/shared'
import * as tauri from '../lib/ipc.js'

export interface WorkspaceService {
  getStatus(): Promise<WorkspaceStatus>
  /**
   * Hear the status change: an opening workspace's progress, and its landing
   * (EA15b part 8a). Returns the unsubscribe.
   */
  onStatusChanged(callback: (status: WorkspaceStatus) => void): () => void
  /** Switch to an existing workspace folder. Reloads the window on success. */
  open(dir: string): Promise<void>
  /** Create an empty workspace: the folder at `dir`, its `.org` inside. Reloads the window on success. */
  create(dir: string): Promise<void>
  listRecent(): Promise<RecentWorkspace[]>
  forgetRecent(dir: string): Promise<void>
  /** Show a recent workspace's folder in the system's file manager. */
  reveal(dir: string): Promise<void>
  /** Show the last failed open's log in the system's file manager. */
  revealStartupLog(): Promise<void>
  pickExisting(): Promise<string | null>
  pickNewFolder(): Promise<string | null>
}

class ElectronWorkspaceService implements WorkspaceService {
  getStatus() {
    return tauri.getWorkspaceStatus()
  }
  onStatusChanged(callback: (status: WorkspaceStatus) => void) {
    return tauri.onWorkspaceStatusChanged(callback)
  }
  open(dir: string) {
    return tauri.openWorkspaceDir(dir)
  }
  create(dir: string) {
    return tauri.createWorkspace(dir)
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
  revealStartupLog() {
    return tauri.revealStartupLog()
  }
  // The native dialogs live in the main process; a sandboxed renderer cannot
  // open one itself.
  pickExisting(): Promise<string | null> {
    return window.aleph.pickExistingWorkspace()
  }
  pickNewFolder(): Promise<string | null> {
    return window.aleph.pickNewWorkspaceFolder()
  }
}

export const workspaceService: WorkspaceService = new ElectronWorkspaceService()
