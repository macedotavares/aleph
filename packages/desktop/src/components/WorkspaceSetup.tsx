import { useState } from 'react'
import type { WorkspaceStatus } from '@aleph/shared'
import { workspaceService } from '../services/workspace-service.js'
import { startWindowDrag } from '../lib/tauri.js'

interface WorkspaceSetupProps {
  status: WorkspaceStatus
}

export function WorkspaceSetup({ status }: WorkspaceSetupProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isMissing = status.status === 'missing'

  async function handleOpenExisting() {
    setError(null)
    try {
      const path = await workspaceService.pickExisting()
      if (!path) return
      setBusy(true)
      await workspaceService.setPath(path)
      // setPath restarts the app; if we get here without restart, surface as error.
    } catch (e) {
      setBusy(false)
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  async function handleCreateNew() {
    setError(null)
    try {
      const dir = await workspaceService.pickFolder()
      if (!dir) return
      setBusy(true)
      await workspaceService.create(dir)
    } catch (e) {
      setBusy(false)
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  function onBgMouseDown(e: React.MouseEvent) {
    if (e.button !== 0) return
    if (e.target !== e.currentTarget) return
    e.preventDefault()
    void startWindowDrag()
  }

  return (
    <div className="workspace-setup" onMouseDown={onBgMouseDown}>
      <div className="workspace-setup-card">
        <h1 className="workspace-setup-title">
          {isMissing ? 'Workspace not found' : 'Welcome to Aleph'}
        </h1>
        <p className="workspace-setup-sub">
          {isMissing ? (
            <>
              The workspace at <code>{status.path}</code> couldn't be found.
              Locate it on disk, or create a new one.
            </>
          ) : (
            <>
              Your workspace is a single <code>.org</code> file. Pick where you'd
              like it to live — anywhere on your disk, including a synced folder
              like iCloud, Dropbox, or a git repo.
            </>
          )}
        </p>

        <div className="workspace-setup-actions">
          <button
            className="workspace-setup-btn workspace-setup-btn--primary"
            onClick={handleCreateNew}
            disabled={busy}
          >
            <span className="material-symbols-rounded">create_new_folder</span>
            <span>
              <span className="workspace-setup-btn-title">Create new workspace</span>
              <span className="workspace-setup-btn-sub">Pick a folder — we'll create workspace.org inside</span>
            </span>
          </button>

          <button
            className="workspace-setup-btn"
            onClick={handleOpenExisting}
            disabled={busy}
          >
            <span className="material-symbols-rounded">folder_open</span>
            <span>
              <span className="workspace-setup-btn-title">Open existing workspace</span>
              <span className="workspace-setup-btn-sub">Select a .org file you already have</span>
            </span>
          </button>
        </div>

        {error && <div className="workspace-setup-error">{error}</div>}
        {busy && <div className="workspace-setup-busy">Loading workspace…</div>}
      </div>
    </div>
  )
}
