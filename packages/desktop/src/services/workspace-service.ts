import type { WorkspaceStatus } from '@aleph/shared'
import * as tauri from '../lib/tauri.js'

export interface WorkspaceService {
  getStatus(): Promise<WorkspaceStatus>
  setPath(path: string): Promise<void>
  create(dir: string, filename?: string): Promise<void>
  pickExisting(): Promise<string | null>
  pickFolder(): Promise<string | null>
}

class TauriWorkspaceService implements WorkspaceService {
  getStatus() {
    return tauri.getWorkspaceStatus()
  }
  setPath(path: string) {
    return tauri.setWorkspacePath(path)
  }
  create(dir: string, filename?: string) {
    return tauri.createWorkspace(dir, filename)
  }
  async pickExisting(): Promise<string | null> {
    const { open } = await import('@tauri-apps/plugin-dialog')
    const result = await open({
      multiple: false,
      directory: false,
      filters: [{ name: 'Org file', extensions: ['org'] }],
      title: 'Select your Aleph workspace',
    })
    if (result == null) return null
    return Array.isArray(result) ? (result[0] ?? null) : result
  }
  async pickFolder(): Promise<string | null> {
    const { open } = await import('@tauri-apps/plugin-dialog')
    const result = await open({
      multiple: false,
      directory: true,
      title: 'Pick a folder for your new Aleph workspace',
    })
    if (result == null) return null
    return Array.isArray(result) ? (result[0] ?? null) : result
  }
}

export const workspaceService: WorkspaceService = new TauriWorkspaceService()
