import { useCallback, useEffect, useRef, useState } from 'react'
import { ContextMenu } from './ContextMenu.js'
import { THEME_LABELS, useTheme, type ThemePreference } from '../hooks/useTheme.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { MENU_SECTIONS, SECTION_LABELS } from '../lib/sections.js'
import { SectionIcon } from './SectionIcon.js'

const ORDER: ThemePreference[] = ['system', 'light', 'dark']

const ICONS: Record<ThemePreference, string> = {
  system: 'contrast',
  light: 'light_mode',
  dark: 'dark_mode',
}

// Keep in step with `.app-menu`'s min-width in primitives.css. The menu is
// anchored by its top-left corner, so lining its right edge up with the
// button's means subtracting its own width.
const MENU_WIDTH = 188

/** Every entry the arrow keys walk: the sections, then the appearances. */
const ITEM = '[role="menuitem"], [role="menuitemradio"]'

/**
 * The titlebar's profile button and its menu: the Library and Schema, which
 * the sidebar leaves out (`lib/sections.ts`), then the appearance.
 *
 * Reuses `ContextMenu` rather than introducing a second popup: it already
 * portals, clamps to the viewport, and closes on outside-click, scroll and
 * Escape, and a parallel implementation would drift from those behaviours.
 *
 * `ContextMenu` deliberately owns no semantics either, so the menu role and
 * keyboard handling live here. They are not decoration: the popup portals to
 * the end of <body>, which puts it far from the button in tab order, and
 * without moving focus a keyboard user would have to tab through the whole
 * document to reach what they just opened.
 */
export function ProfileMenu() {
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const { preference, setPreference } = useTheme()
  const { activeSection, navigateToSection } = useNavigationContext()

  const open = useCallback(() => {
    const rect = buttonRef.current?.getBoundingClientRect()
    if (!rect) return
    // ContextMenu reflows this back inside the window if it would overflow.
    setAnchor({ x: rect.right - MENU_WIDTH, y: rect.bottom + 6 })
  }, [])

  const close = useCallback(() => setAnchor(null), [])

  // Pressing the button while the menu is open shuts it. The button is the
  // menu's `anchorRef`, so `ContextMenu` leaves that press alone and the
  // click decides.
  const onTriggerClick = useCallback(() => {
    if (anchor !== null) close()
    else open()
  }, [anchor, open, close])

  // Send focus into the menu on open and hand it back on close. Without the
  // second half, dismissing with Escape drops focus onto <body> and the next
  // Tab starts over from the top of the document. Back on the button, an
  // arrow key still resumes the outline (`useFocusKeeper`).
  const wasOpen = useRef(false)
  useEffect(() => {
    if (anchor !== null) {
      menuRef.current?.querySelector<HTMLButtonElement>(ITEM)?.focus()
    } else if (wasOpen.current) {
      buttonRef.current?.focus()
    }
    wasOpen.current = anchor !== null
  }, [anchor])

  /** Roving focus. Escape and outside clicks are already ContextMenu's job. */
  const onMenuKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End']
    if (!keys.includes(e.key)) return
    const items = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>(ITEM) ?? [])]
    if (items.length === 0) return
    e.preventDefault()
    const here = items.indexOf(document.activeElement as HTMLButtonElement)
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? items.length - 1
          : e.key === 'ArrowDown'
            ? (here + 1) % items.length
            : (here - 1 + items.length) % items.length
    items[next]?.focus()
  }, [])

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={
          anchor ? 'titlebar-btn titlebar-profile is-open' : 'titlebar-btn titlebar-profile'
        }
        onClick={onTriggerClick}
        aria-label="Profile and settings"
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        title="Profile and settings"
      >
        <span className="material-symbols-rounded" aria-hidden="true">
          account_circle
        </span>
      </button>

      {anchor && (
        <ContextMenu x={anchor.x} y={anchor.y} onClose={close} anchorRef={buttonRef} className="app-menu">
          <div ref={menuRef} role="menu" aria-label="Profile and settings" onKeyDown={onMenuKeyDown}>
            {MENU_SECTIONS.map(section => (
              <button
                key={section}
                type="button"
                role="menuitem"
                aria-current={activeSection === section ? 'page' : undefined}
                className={activeSection === section ? 'app-menu-item is-selected' : 'app-menu-item'}
                onClick={() => {
                  navigateToSection(section)
                  close()
                }}
              >
                <SectionIcon section={section} className="app-menu-icon" />
                {SECTION_LABELS[section]}
              </button>
            ))}
            <div className="app-menu-separator" role="separator" />
            {/* The heading is the group's accessible name, so it is announced
                once as the name and skipped as content. */}
            <div role="group" aria-label="Appearance">
              <div className="app-menu-label" aria-hidden="true">
                Appearance
              </div>
              {ORDER.map(option => (
                <button
                  key={option}
                  type="button"
                  role="menuitemradio"
                  aria-checked={preference === option}
                  className={preference === option ? 'app-menu-item is-selected' : 'app-menu-item'}
                  onClick={() => {
                    setPreference(option)
                    close()
                  }}
                >
                  {/* Icons are ligatures: left visible to assistive tech they
                      are announced as the words "contrast" and "light_mode".
                      aria-checked already carries the state the tick shows. */}
                  <span className="material-symbols-rounded app-menu-icon" aria-hidden="true">
                    {ICONS[option]}
                  </span>
                  {THEME_LABELS[option]}
                  {preference === option && (
                    <span className="material-symbols-rounded app-menu-check" aria-hidden="true">
                      check
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </ContextMenu>
      )}
    </>
  )
}
