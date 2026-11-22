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
            ? 'Can’t find the workspace'
            : isInUse
              ? 'Open in another copy of Aleph'
              : isUnreadable
                ? 'Couldn’t read the workspace'
                : 'Welcome to Aleph'}
        </h1>
        <p className="workspace-setup-sub">
          {isMissing ? (
            <>
              Aleph can’t find the workspace at <code>{place}</code>. Find its
              folder, or create a new workspace.
            </>
          ) : isInUse ? (
            <>
              The workspace at <code>{place}</code> is open in another copy of
              Aleph. Close it there and try again, or open another workspace.
            </>
          ) : isUnreadable ? (
            <>
              Aleph couldn’t read the workspace at <code>{place}</code>, and
              left its files as they were. Try again, or open another
              workspace. What went wrong is in startup-error.log, in Aleph’s
              data folder.
            </>
          ) : (
            <>
              Your workspace is a folder on your disk. Aleph keeps your notes
              in it as plain-text <code>.org</code> files, with your
              attachments beside them. Put it anywhere, including a synced
              folder such as iCloud Drive or Dropbox.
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
                  {isInUse ? 'After you close it in the other copy' : 'Open the same folder again'}
                </span>
              </span>
            </button>
          )}
          <>
              <button
                className={
                  canRetry
                    ? 'workspace-setup-btn'
                    : 'workspace-setup-btn workspace-setup-btn--primary'
                }
                onClick={createNew}
                disabled={busy}
              >
                <Icon name="folder_add" size={24} />
                <span>
                  <span className="workspace-setup-btn-title">Create new workspace</span>
                  <span className="workspace-setup-btn-sub">Choose its name and where its folder goes</span>
                </span>
              </button>

              <button className="workspace-setup-btn" onClick={openExisting} disabled={busy}>
                <Icon name="folder_open" size={24} />
                <span>
                  <span className="workspace-setup-btn-title">Open existing workspace</span>
                  <span className="workspace-setup-btn-sub">Choose a workspace folder you already have</span>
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
        {busy && <div className="workspace-setup-busy">Opening the workspace…</div>}
      </div>
    </div>
  )
}
