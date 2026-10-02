import type { WorkspaceStatus } from '@aleph/shared'
import { RecentWorkspaceRow } from './RecentWorkspaceRow.js'
import { useWorkspaceSwitcher } from '../hooks/useWorkspaceSwitcher.js'
import { Icon } from './Icon.js'

interface WorkspaceSetupProps {
  status: WorkspaceStatus
}

export function WorkspaceSetup({ status }: WorkspaceSetupProps) {
  const { recents, busy, error, switchTo, openExisting, createNew, adopt, forget, reveal } =
    useWorkspaceSwitcher()

  const isMissing = status.status === 'missing'
  const isInUse = status.status === 'in_use'
  const isUnreadable = status.status === 'unreadable'
  const isAmbiguous = status.status === 'ambiguous'
  const needsAdoption = status.status === 'needs_adoption'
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
                : isAmbiguous
                  ? 'Several .org files in one workspace'
                  : needsAdoption
                    ? 'Your workspace becomes a folder'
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
              left the file exactly as it was. The details are in
              startup-error.log, in Aleph’s data folder.
            </>
          ) : isAmbiguous ? (
            <>
              The workspace folder <code>{place}</code> holds several{' '}
              <code>.org</code> files, and a workspace holds one. Move the
              others out, or give each file its own folder, then open it
              again.
            </>
          ) : needsAdoption ? (
            <>
              Aleph now keeps each workspace in a folder of its own: your
              notes file, its attachments, and whatever comes next, in one
              place you can move, sync and back up whole. Your file at{' '}
              <code>{status.path}</code> will move into a new folder named
              after it.
            </>
          ) : (
            <>
              Your workspace is a folder Aleph manages: your notes in a single{' '}
              <code>.org</code> file, with their attachments beside it. Put it
              anywhere on your disk, including a synced folder like iCloud or
              Dropbox.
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
          {needsAdoption && status.path !== null && (
            <>
              <button
                className="workspace-setup-btn workspace-setup-btn--primary"
                onClick={() => void adopt(status.path!, false)}
                disabled={busy}
              >
                <Icon name="folder_arrow_right" size={24} />
                <span>
                  <span className="workspace-setup-btn-title">Move it into a folder</span>
                  <span className="workspace-setup-btn-sub">Beside where the file is now</span>
                </span>
              </button>
              <button
                className="workspace-setup-btn"
                onClick={() => void adopt(status.path!, true)}
                disabled={busy}
              >
                <Icon name="folder_open" size={24} />
                <span>
                  <span className="workspace-setup-btn-title">Choose where…</span>
                  <span className="workspace-setup-btn-sub">Pick the folder's place yourself</span>
                </span>
              </button>
            </>
          )}
          {!needsAdoption && (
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
          )}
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
