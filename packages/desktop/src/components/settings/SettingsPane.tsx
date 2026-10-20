import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import { createPortal } from 'react-dom'
import { useAppearance } from '../../hooks/useAppearance.js'
import { useOverlayLeave } from '../../hooks/useOverlayLeave.js'
import { Icon } from '../Icon.js'
import { WindowLights } from '../WindowLights.js'
import { AppearanceSection } from './AppearanceSection.js'
import { StorageSection } from './StorageSection.js'
import { CalendarSettingsSection } from './CalendarSettingsSection.js'
import { ShortcutsSection } from './ShortcutsSection.js'
import { PreviewsSection } from './PreviewsSection.js'
import { PdfsSection } from './PdfsSection.js'
import { SidebarSettingsSection } from './SidebarSettingsSection.js'
import { WorkspaceSettingsSection } from './WorkspaceSettingsSection.js'

/**
 * The Settings pane (docs/plans/appearance-settings.md): a floating window
 * with a section rail (`SECTIONS`), each section a page built from
 * SettingsLayout's primitives (design-system D92). It casts no
 * scrim on purpose — the app behind it IS the preview — and it behaves as a
 * window: a click outside does nothing, its title bar drags it, its corner
 * resizes it, and only Esc or the close button dismiss it.
 *
 * Laid out as macOS's System Settings (design-system D98): the rail is the
 * window's glass, with the window's controls at its top; the page is solid,
 * its name in the title bar's line over it.
 *
 * Edits preview live and commit on Save. Closing without saving discards
 * them (the user's rule, 2026-10-01: closing must not commit), which the
 * unmount cleanup guarantees whichever way the pane goes — Esc, the close
 * button, or Cmd+, toggling it away. The theme is the exception: a discrete
 * setting, applied and kept the moment it is chosen, as it was in the menu.
 */

type SectionId = 'workspace' | 'appearance' | 'sidebar' | 'storage' | 'calendar' | 'pdfs' | 'shortcuts' | 'previews'

/* The rail, in order. A new section is an entry here and a component built
   from SettingsLayout's primitives (design-system D92); its icon is Fluent's,
   at the size the manifest draws it. */
// The rail's rows are the app sidebar's (your Inbox, 2026-10-17): its
// accent icons at its size, filled for the section in view, its selected
// fill and weight, no hover wash. Fluent draws no 16px dark_theme: the next
// size up.
const SECTIONS: ReadonlyArray<{ id: SectionId; label: string; icon: (active: boolean) => ReactElement }> = [
  { id: 'workspace', label: 'Workspace', icon: (on) => <Icon name="notebook" size={16} filled={on} /> },
  { id: 'appearance', label: 'Appearance', icon: (on) => <Icon name="dark_theme" size={20} filled={on} /> },
  { id: 'sidebar', label: 'Sidebar', icon: (on) => <Icon name="panel_left" size={16} filled={on} /> },
  { id: 'storage', label: 'Storage', icon: (on) => <Icon name="folder_open" size={16} filled={on} /> },
  { id: 'calendar', label: 'Calendar', icon: (on) => <Icon name="calendar_ltr" size={16} filled={on} /> },
  { id: 'pdfs', label: 'PDFs', icon: (on) => <Icon name="document_pdf" size={16} filled={on} /> },
  { id: 'shortcuts', label: 'Shortcuts', icon: (on) => <Icon name="keyboard" size={16} filled={on} /> },
  { id: 'previews', label: 'Previews', icon: (on) => <Icon name="globe" size={16} filled={on} /> },
]

export function SettingsPane({ onClose }: { onClose: () => void }) {
  const [section, setSection] = useState<SectionId>('appearance')
  const paneRef = useRef<HTMLDivElement>(null)
  useOverlayLeave(paneRef)
  // Appearance's draft lives here, so it outlasts a visit to another section.
  const draft = useAppearance()
  const { discard } = draft

  /* Whatever closes the pane — Esc, the close button, or Cmd+, toggling it
     away in App.tsx — an unsaved preview must not outlive it. */
  const discardRef = useRef(discard)
  discardRef.current = discard
  useEffect(() => () => discardRef.current(), [])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      // A popover the pane opened (the clippings tag's picker) takes its own
      // Escape first: the pane's listener runs before it, and closed both.
      if ('popoverOpen' in document.documentElement.dataset) return
      e.stopPropagation()
      onClose()
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [onClose])

  /* The title bar drags the window: the controls' line over the rail and
     the page's name over the page. Position starts from the CSS-centred
     spot and becomes explicit on the first move; the title bar always stays
     reachable, so the window cannot be lost off screen. */
  const onTitlebarPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    if ((e.target as HTMLElement).closest('button')) return
    const pane = paneRef.current
    if (!pane) return
    const start = pane.getBoundingClientRect()
    const fromX = e.clientX
    const fromY = e.clientY
    const bar = e.currentTarget
    bar.setPointerCapture(e.pointerId)
    const onMove = (ev: PointerEvent) => {
      const left = Math.min(
        Math.max(start.x + ev.clientX - fromX, 8),
        window.innerWidth - start.width - 8,
      )
      const top = Math.min(
        Math.max(start.y + ev.clientY - fromY, 8),
        window.innerHeight - 40,
      )
      pane.style.left = `${left}px`
      pane.style.top = `${top}px`
      pane.style.right = 'auto'
      pane.style.marginInline = '0'
    }
    const onUp = () => {
      bar.removeEventListener('pointermove', onMove)
      bar.removeEventListener('pointerup', onUp)
    }
    bar.addEventListener('pointermove', onMove)
    bar.addEventListener('pointerup', onUp)
  }, [])

  const title = SECTIONS.find((s) => s.id === section)?.label ?? ''

  return createPortal(
    <div
      ref={paneRef}
      className="overlay-surface settings-pane"
      role="dialog"
      aria-label="Settings"
    >
      <nav className="settings-pane-nav" aria-label="Settings sections">
        <div className="settings-pane-titlebar" onPointerDown={onTitlebarPointerDown}>
          <WindowLights onClose={onClose} closeLabel="Close settings" />
        </div>
        {SECTIONS.map(({ id, label, icon }) => (
          <button
            key={id}
            type="button"
            className={section === id ? 'sidebar-item sidebar-item--active' : 'sidebar-item'}
            aria-current={section === id ? 'page' : undefined}
            onClick={() => setSection(id)}
          >
            <span className="sidebar-item-icon">{icon(section === id)}</span>
            <span className="sidebar-item-label">{label}</span>
          </button>
        ))}
      </nav>
      <div className="settings-pane-main">
        <div className="settings-pane-titlebar settings-pane-toolbar" onPointerDown={onTitlebarPointerDown}>
          <h2 className="settings-pane-title">{title}</h2>
        </div>
        <div className="settings-pane-content">
          {section === 'workspace' ? (
            <WorkspaceSettingsSection />
          ) : section === 'appearance' ? (
            <AppearanceSection draft={draft} />
          ) : section === 'sidebar' ? (
            <SidebarSettingsSection />
          ) : section === 'storage' ? (
            <StorageSection />
          ) : section === 'calendar' ? (
            <CalendarSettingsSection />
          ) : section === 'pdfs' ? (
            <PdfsSection />
          ) : section === 'shortcuts' ? (
            <ShortcutsSection />
          ) : (
            <PreviewsSection />
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
