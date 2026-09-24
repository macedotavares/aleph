import { useCallback, useEffect, useRef, useState } from 'react'
import { ContextMenu } from './ContextMenu.js'
import { RecentWorkspaceRow } from './RecentWorkspaceRow.js'
import { useWorkspaceSwitcher } from '../hooks/useWorkspaceSwitcher.js'

function basename(path: string): string {
  const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  return i >= 0 ? path.slice(i + 1) : path
}

const ITEM = '[role="menuitem"]'

/**
 * The sidebar's workspace trigger and its switcher menu: recent workspaces,
 * then New and Open.
 *
 * Built like `ProfileMenu` — `ContextMenu` for the portal, clamping and
 * dismissal, and the menu semantics, focus hand-off and roving arrow keys
 * here. See that file for why each of those is needed.
 */
export function WorkspaceMenu({ path }: { path: string | null }) {
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const { recents, busy, error, reload, switchTo, openExisting, createNew, forget } =
    useWorkspaceSwitcher()

  const open = useCallback(() => {
    const rect = buttonRef.current?.getBoundingClientRect()
    if (!rect) return
    reload()
    setAnchor({ x: rect.left, y: rect.bottom + 4 })
  }, [reload])

  const close = useCallback(() => setAnchor(null), [])

  // A failed switch happens after the menu has closed. Reopening it is what
  // puts the error in front of the user.
  useEffect(() => {
    if (error !== null && anchor === null) open()
    // Only a new error should reopen; `anchor` changing must not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error])

  // Same toggle fix as ProfileMenu: the press that dismisses the menu must
  // not also reopen it.
  const dismissedByThisPress = useRef(false)
  const onTriggerMouseDown = useCallback(() => {
    dismissedByThisPress.current = anchor !== null
  }, [anchor])
  const onTriggerClick = useCallback(() => {
    if (dismissedByThisPress.current) {
      dismissedByThisPress.current = false
      return
    }
    open()
  }, [open])

  const items = (): HTMLButtonElement[] => [
    ...(menuRef.current?.querySelectorAll<HTMLButtonElement>(ITEM) ?? []),
  ]

  const wasOpen = useRef(false)
  useEffect(() => {
    if (anchor !== null && !wasOpen.current) {
      items()[0]?.focus()
    } else if (anchor === null && wasOpen.current) {
      buttonRef.current?.focus()
    }
    wasOpen.current = anchor !== null
  }, [anchor])

  // Removing the focused row would drop focus onto <body>. Hand it to the row
  // that slid into its place instead.
  const refocusIndex = useRef<number | null>(null)
  const onForget = useCallback(
    (p: string) => {
      const here = items().indexOf(document.activeElement as HTMLButtonElement)
      refocusIndex.current = here >= 0 ? here : null
      void forget(p)
    },
    [forget],
  )
  useEffect(() => {
    const i = refocusIndex.current
    if (i === null) return
    refocusIndex.current = null
    const list = items()
    list[Math.min(i, list.length - 1)]?.focus()
  }, [recents])

  const onMenuKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
    const list = items()
    if (list.length === 0) return
    e.preventDefault()
    const here = list.indexOf(document.activeElement as HTMLButtonElement)
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? list.length - 1
          : e.key === 'ArrowDown'
            ? (here + 1) % list.length
            : (here - 1 + list.length) % list.length
    list[next]?.focus()
  }, [])

  const act = (fn: () => void) => {
    close()
    fn()
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={anchor ? 'sidebar-workspace-trigger is-open' : 'sidebar-workspace-trigger'}
        onMouseDown={onTriggerMouseDown}
        onClick={onTriggerClick}
        disabled={busy}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        title={path ? `Workspace: ${path}` : 'Pick a workspace'}
      >
        <span className="sidebar-workspace-trigger-name">
          {busy ? 'Loading…' : path ? basename(path) : 'No workspace'}
        </span>
        <span className="material-symbols-rounded sidebar-workspace-trigger-icon" aria-hidden="true">
          unfold_more
        </span>
      </button>

      {anchor && (
        <ContextMenu x={anchor.x} y={anchor.y} onClose={close} className="app-menu workspace-menu">
          <div ref={menuRef} role="menu" aria-label="Workspaces" onKeyDown={onMenuKeyDown}>
            <div className="app-menu-label" aria-hidden="true">
              Workspaces
            </div>
            {recents.map(w => (
              <RecentWorkspaceRow
                key={w.path}
                workspace={w}
                role="menuitem"
                onOpen={p => act(() => void switchTo(p))}
                onForget={onForget}
              />
            ))}
            <div className="app-menu-separator" role="separator" />
            <button
              type="button"
              role="menuitem"
              className="app-menu-item"
              onClick={() => act(() => void createNew())}
            >
              <span className="material-symbols-rounded app-menu-icon" aria-hidden="true">
                add
              </span>
              New workspace…
            </button>
            <button
              type="button"
              role="menuitem"
              className="app-menu-item"
              onClick={() => act(() => void openExisting())}
            >
              <span className="material-symbols-rounded app-menu-icon" aria-hidden="true">
                folder_open
              </span>
              Open…
            </button>
            {error && (
              <div className="workspace-menu-error" role="alert">
                {error}
              </div>
            )}
          </div>
        </ContextMenu>
      )}
    </>
  )
}
