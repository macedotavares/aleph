import type { WorkspaceStatus } from '@aleph/shared'
import { RecentWorkspaceRow } from './RecentWorkspaceRow.js'
import { useWorkspaceSwitcher } from '../hooks/useWorkspaceSwitcher.js'
import { Icon } from './Icon.js'

interface WorkspaceSetupProps {
  status: WorkspaceStatus
}

export function WorkspaceSetup({ status }: WorkspaceSetupProps) {
  const { recents, busy, error, switchTo, openExisting, createNew, forget, reveal } =
    useWorkspaceSwitcher()

  const isMissing = status.status === 'missing'
  const isInUse = status.status === 'in_use'
  const isUnreadable = status.status === 'unreadable'
  const canRetry = (isInUse || isUnreadable) && status.dir !== null
  // The missing workspace is already named in the text above the list.
  const others = recents.filter(r => !r.current)
  const place = status.dir ?? status.path

  return (
    <div className="workspace-setup">
      <div className="workspace-setup-card">
        <h1 className="workspace-setup-title">
          {isMissing
            ? 'Workspace not found'
            : isInUse
              ? 'Workspace already open'
              : isUnreadable
                ? 'Couldn’t read the workspace'
                : 'Welcome to Aleph'}
        </h1>
        <p className="workspace-setup-sub">
          {isMissing ? (
            <>
              The workspace at <code>{place}</code> couldn't be found. Locate
              it on disk, or create a new one.
            </>
          ) : isInUse ? (
            <>
              The workspace at <code>{place}</code> is open in another copy of
              Aleph. Close it there and try again, or open another workspace.
            </>
          ) : isUnreadable ? (
            <>
              Aleph couldn’t read the workspace at <code>{place}</code>, and
              left its files exactly as they were. The details are in
              startup-error.log, in Aleph’s data folder.
            </>
          ) : (
            <>
              Your workspace is a folder Aleph manages: your notes in{' '}
              <code>.org</code> files, Home’s and a file for each month of the
              Calendar and the Library, with their attachments beside them. Put
              it anywhere on your disk, including a synced folder like iCloud
              or Dropbox.
            </>
          )}
        </p>

        <div className="workspace-setup-actions">
          {canRetry && (
            <button
              className="workspace-setup-btn workspace-setup-btn--primary"
              onClick={() => void switchTo(status.dir!)}
              disabled={busy}
            >
              <Icon name="arrow_counterclockwise" size={24} />
              <span>
                <span className="workspace-setup-btn-title">Try again</span>
                <span className="workspace-setup-btn-sub">
                  {isInUse ? 'Once the other copy has closed it' : 'Open the same folder again'}
                </span>
              </span>
            </button>
          )}
          {isAmbiguous && status.dir !== null && (
            <button
              className="workspace-setup-btn workspace-setup-btn--primary"
              onClick={() => void switchTo(status.dir!)}
              disabled={busy}
            >
              <Icon name="arrow_counterclockwise" size={24} />
              <span>
                <span className="workspace-setup-btn-title">Try again</span>
                <span className="workspace-setup-btn-sub">Once the folder holds one .org file</span>
              </span>
            </button>
          )}
          <>
              <button
                className={
                  canRetry || isAmbiguous
                    ? 'workspace-setup-btn'
                    : 'workspace-setup-btn workspace-setup-btn--primary'
                }
                onClick={createNew}
                disabled={busy}
              >
                <Icon name="folder_add" size={24} />
                <span>
                  <span className="workspace-setup-btn-title">Create new workspace</span>
                  <span className="workspace-setup-btn-sub">Choose a name and a place for its folder</span>
                </span>
              </button>

              <button className="workspace-setup-btn" onClick={openExisting} disabled={busy}>
                <Icon name="folder_open" size={24} />
                <span>
                  <span className="workspace-setup-btn-title">Open existing workspace</span>
                  <span className="workspace-setup-btn-sub">Select a workspace folder you already have</span>
                </span>
              </button>
          </>
        </div>

        {others.length > 0 && (
          <div className="workspace-setup-recents">
            <div className="app-menu-label">Recent workspaces</div>
            {others.map(w => (
              <RecentWorkspaceRow
                key={w.path}
                workspace={w}
                disabled={busy}
                onOpen={p => void switchTo(p)}
                onForget={p => void forget(p)}
                onReveal={p => void reveal(p)}
              />
            ))}
          </div>
        )}

        {error && <div className="workspace-setup-error">{error}</div>}
        {busy && <div className="workspace-setup-busy">Loading workspace…</div>}
      </div>
    </div>
  )
}
