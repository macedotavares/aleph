import { useCallback, useEffect, useRef, useState } from 'react'
import { workspaceDisplayName } from '@aleph/shared'
import { ContextMenu } from './ContextMenu.js'
import { RecentWorkspaceRow } from './RecentWorkspaceRow.js'
import { useWorkspaceSwitcher } from '../hooks/useWorkspaceSwitcher.js'
import { useWorkspaceSettings } from '../hooks/useWorkspaceSettings.js'
import { Icon } from './Icon.js'

const ITEM = '[role="menuitem"]'

/**
 * The sidebar's workspace trigger and its switcher menu: recent workspaces,
 * then New and Open.
 *
 * Reuses `ContextMenu` for the portal, clamping and dismissal: a parallel
 * popup would drift from those behaviours. `ContextMenu` owns no semantics,
 * so the menu role, focus hand-off and roving arrow keys live here. Each is
 * needed: the popup portals to the end of <body>, far from the
 * button in tab order, and without moving focus a keyboard user would tab
 * through the whole document to reach what they just opened.
 */
export function WorkspaceMenu({ path }: { path: string | null }) {
  const [isOpen, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const { recents, busy, error, reload, switchTo, openExisting, createNew, forget, reveal } =
    useWorkspaceSwitcher()
  // The workspace's own name and emoji (docs/plans/workspace-settings.md).
  const { settings } = useWorkspaceSettings()

  const open = useCallback(() => {
    reload()
    setOpen(true)
  }, [reload])

  const close = useCallback(() => { setOpen(false) }, [])

  // A failed switch happens after the menu has closed. Reopening it is what
  // puts the error in front of the user.
  useEffect(() => {
    if (error !== null && !isOpen) open()
    // Only a new error should reopen; the menu closing must not.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new error reopens the menu, its closing does not
  }, [error])

  // Pressing the button while the menu is open shuts it. The button is the
  // menu's `anchorRef`, so `ContextMenu` leaves that press alone and the
  // click decides.
  const onTriggerClick = useCallback(() => {
    if (isOpen) close()
    else open()
  }, [isOpen, open, close])

  const items = (): HTMLButtonElement[] => [
    ...(menuRef.current?.querySelectorAll<HTMLButtonElement>(ITEM) ?? []),
  ]

  const wasOpen = useRef(false)
  useEffect(() => {
    if (isOpen && !wasOpen.current) {
      items()[0]?.focus()
    } else if (!isOpen && wasOpen.current) {
      buttonRef.current?.focus()
    }
    wasOpen.current = isOpen
  }, [isOpen])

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
        className={isOpen ? 'sidebar-workspace-trigger is-open' : 'sidebar-workspace-trigger'}
        onClick={onTriggerClick}
        disabled={busy}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        title={path ? undefined : 'Pick a workspace'}
      >
        {!busy && path && settings.emoji !== null && (
          <span className="sidebar-workspace-trigger-emoji" aria-hidden="true">{settings.emoji}</span>
        )}
        <span className="sidebar-workspace-trigger-name">
          {busy ? 'Opening…' : path ? workspaceDisplayName(path, settings) : 'No workspace open'}
        </span>
        <Icon name="chevron_up_down" size={16} className="sidebar-workspace-trigger-icon" />
      </button>

      {isOpen && (
        <ContextMenu onClose={close} anchorRef={buttonRef} className="app-menu workspace-menu">
          <div ref={menuRef} role="menu" aria-label="Workspaces" onKeyDown={onMenuKeyDown}>
            <div className="app-menu-label" aria-hidden="true">
              Workspaces
            </div>
            {recents.map(w => (
              <RecentWorkspaceRow
                key={w.path}
                workspace={w}
                role="menuitem"
                onOpen={p => { act(() => void switchTo(p)) }}
                onForget={onForget}
                onReveal={p => { act(() => void reveal(p)) }}
              />
            ))}
            <div className="app-menu-separator" role="separator" />
            <button
              type="button"
              role="menuitem"
              className="app-menu-item"
              onClick={() => { act(() => void createNew()) }}
            >
              <Icon name="add" size={16} className="app-menu-icon" />
              New workspace…
            </button>
            <button
              type="button"
              role="menuitem"
              className="app-menu-item"
              onClick={() => { act(() => void openExisting()) }}
            >
              <Icon name="folder_open" size={16} className="app-menu-icon" />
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
