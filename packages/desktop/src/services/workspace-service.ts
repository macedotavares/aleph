import type { WorkspaceStatus } from '@aleph/shared'
import * as tauri from '../lib/ipc.js'

export interface WorkspaceService {
  getStatus(): Promise<WorkspaceStatus>
  setPath(path: string): Promise<void>
  create(dir: string, filename?: string): Promise<void>
  pickExisting(): Promise<string | null>
  pickFolder(): Promise<string | null>
}

class ElectronWorkspaceService implements WorkspaceService {
  getStatus() {
    return tauri.getWorkspaceStatus()
  }
  setPath(path: string) {
    return tauri.setWorkspacePath(path)
  }
  create(dir: string, filename?: string) {
    return tauri.createWorkspace(dir, filename)
  }
  // The native dialogs live in the main process; a sandboxed renderer cannot
  // open one itself.
  pickExisting(): Promise<string | null> {
    return window.aleph.pickExistingWorkspace()
  }
  pickFolder(): Promise<string | null> {
    return window.aleph.pickWorkspaceFolder()
  }
}

export const workspaceService: WorkspaceService = new ElectronWorkspaceService()
