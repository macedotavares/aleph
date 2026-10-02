import type { RecentWorkspace, WorkspaceStatus } from '@aleph/shared'
import * as tauri from '../lib/ipc.js'

export interface WorkspaceService {
  getStatus(): Promise<WorkspaceStatus>
  /** Switch to an existing workspace folder. Reloads the window on success. */
  open(dir: string): Promise<void>
  /** Create an empty workspace: the folder at `dir`, its `.org` inside. Reloads the window on success. */
  create(dir: string): Promise<void>
  /** Move a bare `.org` file into a workspace folder and open it. */
  adopt(file: string, destParent: string | null): Promise<string>
  listRecent(): Promise<RecentWorkspace[]>
  forgetRecent(dir: string): Promise<void>
  /** Show a recent workspace's folder in the system's file manager. */
  reveal(dir: string): Promise<void>
  pickExisting(): Promise<string | null>
  pickNewFolder(): Promise<string | null>
  pickAdoptionParent(): Promise<string | null>
}

class ElectronWorkspaceService implements WorkspaceService {
  getStatus() {
    return tauri.getWorkspaceStatus()
  }
  open(dir: string) {
    return tauri.openWorkspaceDir(dir)
  }
  create(dir: string) {
    return tauri.createWorkspace(dir)
  }
  adopt(file: string, destParent: string | null) {
    return tauri.adoptWorkspace(file, destParent)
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
  pickNewFolder(): Promise<string | null> {
    return window.aleph.pickNewWorkspaceFolder()
  }
  pickAdoptionParent(): Promise<string | null> {
    return window.aleph.pickAdoptionParent()
  }
}

export const workspaceService: WorkspaceService = new ElectronWorkspaceService()
