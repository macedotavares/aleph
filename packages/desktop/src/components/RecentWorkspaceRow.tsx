import type { RecentWorkspace } from '@aleph/shared'

interface RecentWorkspaceRowProps {
  workspace: RecentWorkspace
  onOpen: (path: string) => void
  onForget: (path: string) => void
  /** `menuitem` inside the switcher menu; omitted on the setup screen. */
  role?: 'menuitem'
  disabled?: boolean
}

/**
 * One recent workspace: name over folder, a tick on the open one, and a
 * remove button on the others. The same row serves the switcher menu and the
 * "Workspace not found" screen.
 *
 * The remove button sits outside the tab and arrow-key order; Delete or
 * Backspace on the focused row does the same thing from the keyboard.
 */
export function RecentWorkspaceRow({
  workspace,
  onOpen,
  onForget,
  role,
  disabled = false,
}: RecentWorkspaceRowProps) {
  const { path, name, displayDir, exists, current } = workspace
  const inert = current || !exists || disabled
  const forgettable = !current && !disabled

  const classes = ['recent-workspace']
  if (current) classes.push('is-current')
  if (!exists) classes.push('is-missing')

  return (
    <div className={classes.join(' ')}>
      <button
        type="button"
        role={role}
        className="app-menu-item recent-workspace-main"
        // Stays focusable when inert, so a missing entry can still be reached
        // and removed from the keyboard.
        aria-disabled={inert || undefined}
        aria-current={current || undefined}
        title={path}
        onClick={() => {
          if (!inert) onOpen(path)
        }}
        onKeyDown={e => {
          if ((e.key === 'Delete' || e.key === 'Backspace') && forgettable) {
            e.preventDefault()
            onForget(path)
          }
        }}
      >
        <span className="recent-workspace-text">
          <span className="recent-workspace-name">
            {name}
            {!exists && <span className="recent-workspace-missing"> · Not found</span>}
          </span>
          <span className="recent-workspace-dir">{displayDir}</span>
        </span>
        {current && (
          <span className="material-symbols-rounded app-menu-check" aria-hidden="true">
            check
          </span>
        )}
      </button>
      {forgettable && (
        <button
          type="button"
          tabIndex={-1}
          className="recent-workspace-forget material-symbols-rounded"
          aria-label={`Remove ${name} from recent workspaces`}
          title="Remove from recent workspaces"
          onClick={() => onForget(path)}
        >
          close
        </button>
      )}
    </div>
  )
}
