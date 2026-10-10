import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { createPortal } from 'react-dom'
import { DEFAULT_APPEARANCE } from '@aleph/shared'
import { THEME_LABELS, useTheme, type ThemePreference } from '../../hooks/useTheme.js'
import { sameAppearance, useAppearance } from '../../hooks/useAppearance.js'
import { accentChroma, oklchToRgb } from '../../lib/appearance-color.js'
import { useOverlayLeave } from '../../hooks/useOverlayLeave.js'
import { SegmentedControl } from '../buttons/SegmentedControl.js'
import { ColorPad } from './ColorPad.js'
import { Icon } from '../Icon.js'
import { StorageSection } from './StorageSection.js'
import { TrailsSection } from './TrailsSection.js'
import { ShortcutsSection } from './ShortcutsSection.js'
import { PreviewsSection } from './PreviewsSection.js'
import { useTextSettings } from '../../hooks/useTextSettings.js'
import { setSpellcheck, useSpellcheck } from '../../lib/spellcheck.js'

// The text settings' steps (E2): the faces by name, as the user named them.
const FACES = [
  { id: 'default', label: 'Default' },
  { id: 'serif', label: 'Serif' },
  { id: 'mono', label: 'Mono' },
] as const
const SIZES = [
  { id: 'small', label: 'Small' },
  { id: 'default', label: 'Default' },
  { id: 'large', label: 'Large' },
] as const
// Spellcheck (lib/spellcheck.ts): off by default; the system's text
// replacements apply either way.
const SPELLCHECK = [
  { id: 'on', label: 'On' },
  { id: 'off', label: 'Off' },
] as const

const WIDTHS = [
  { id: 'standard', label: 'Standard' },
  { id: 'wide', label: 'Wide' },
  { id: 'full', label: 'Full' },
] as const

/**
 * The Settings pane (docs/plans/appearance-settings.md): a floating window
 * with a section rail: Appearance, Storage, and Trails. It casts no
 * scrim on purpose — the app behind it IS the preview — and it behaves as a
 * window: a click outside does nothing, its header drags it, its corner
 * resizes it, and only Esc or the close button dismiss it.
 *
 * Edits preview live and commit on Save. Closing without saving discards
 * them (the user's rule, 2026-10-01: closing must not commit), which the
 * unmount cleanup guarantees whichever way the pane goes — Esc, the close
 * button, or Cmd+, toggling it away. The theme is the exception: a discrete
 * setting, applied and kept the moment it is chosen, as it was in the menu.
 */

const THEME_ORDER: ThemePreference[] = ['system', 'light', 'dark']

// Fluent has no 16px drawing of the half-filled circle, so System takes the
// 20px one; Icon draws at 1em either way.
const THEME_ICONS: Record<ThemePreference, ReactElement> = {
  system: <Icon name="dark_theme" size={20} />,
  light: <Icon name="weather_sunny" size={16} />,
  dark: <Icon name="weather_moon" size={16} />,
}

/* The dark accent's placement against the light one; keep in step with
   tokens.css and appearance-color.ts. */
const DARK_ACCENT_SCALE = 0.749
const DARK_ACCENT_ROTATE = 6

/** Which palette the window is drawing right now, following the OS when asked to. */
function useEffectiveTheme(preference: ThemePreference): 'light' | 'dark' {
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches,
  )
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setSystemDark(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])
  return preference === 'system' ? (systemDark ? 'dark' : 'light') : preference
}

type SettingsSection = 'appearance' | 'storage' | 'trails' | 'shortcuts' | 'previews'

export function SettingsPane({ onClose }: { onClose: () => void }) {
  const [section, setSection] = useState<SettingsSection>('appearance')
  const paneRef = useRef<HTMLDivElement>(null)
  useOverlayLeave(paneRef)
  const { preference, setPreference } = useTheme()
  const text = useTextSettings()
  const spellcheck = useSpellcheck()
  const { appearance, dirty, preview, save, discard } = useAppearance()
  const theme = useEffectiveTheme(preference)

  /* Whatever closes the pane — Esc, the close button, or Cmd+, toggling it
     away in App.tsx — an unsaved preview must not outlive it. */
  const discardRef = useRef(discard)
  discardRef.current = discard
  useEffect(() => () => discardRef.current(), [])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      // A popover the pane opened (the trail tag's picker) takes its own
      // Escape first: the pane's listener runs before it, and closed both.
      if ('popoverOpen' in document.documentElement.dataset) return
      e.stopPropagation()
      onClose()
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [onClose])

  /* The header drags the window. Position starts from the CSS-centred spot
     and becomes explicit on the first move; the title bar always stays
     reachable, so the window cannot be lost off screen. */
  const onHeaderPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    if ((e.target as HTMLElement).closest('button')) return
    const pane = paneRef.current
    if (!pane) return
    const start = pane.getBoundingClientRect()
    const fromX = e.clientX
    const fromY = e.clientY
    const header = e.currentTarget
    header.setPointerCapture(e.pointerId)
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
      header.removeEventListener('pointermove', onMove)
      header.removeEventListener('pointerup', onUp)
    }
    header.addEventListener('pointermove', onMove)
    header.addEventListener('pointerup', onUp)
  }, [])

  /* The tint pad draws at a readable lightness per theme — the real chrome
     is far too subtle to pick from — and the live app shows the truth. */
  const tintColorAt = useMemo(() => {
    const l = theme === 'light' ? 0.8 : 0.45
    return (h: number, s: number): [number, number, number] => oklchToRgb(l, s * 0.13, h)
  }, [theme])

  /* The accent pad draws the accent itself, at the active theme's fixed
     lightness. Its saturation axis is the safe strip per hue (floor to
     two-theme gamut ceiling, lib/appearance-color.ts), so every point it
     offers is valid under every tint — the pads never constrain each
     other. */
  const accentColorAt = useMemo(() => {
    return (h: number, s: number): [number, number, number] => {
      const c = accentChroma(h, s)
      return theme === 'light'
        ? oklchToRgb(0.475, c, h)
        : oklchToRgb(0.7008, c * DARK_ACCENT_SCALE, h + DARK_ACCENT_ROTATE)
    }
  }, [theme])

  const onTint = useCallback(
    (hue: number, sat: number) => preview({ ...appearance, chromeHue: hue, chromeSat: sat }),
    [appearance, preview],
  )

  const onAccent = useCallback(
    (hue: number, sat: number) => preview({ ...appearance, accentHue: hue, accentSat: sat }),
    [appearance, preview],
  )

  const isDefault = sameAppearance(appearance, DEFAULT_APPEARANCE)

  return createPortal(
    <div
      ref={paneRef}
      className="overlay-surface settings-pane"
      role="dialog"
      aria-label="Settings"
    >
      <div className="settings-pane-header" onPointerDown={onHeaderPointerDown}>
        <div className="settings-pane-title">Settings</div>
        <button
          type="button"
          className="btn btn--icon settings-pane-close"
          onClick={onClose}
          aria-label="Close settings"
          title="Close (Esc)"
        >
          <Icon name="dismiss" size={16} />
        </button>
      </div>
      <div className="settings-pane-body">
        <nav className="settings-pane-nav" aria-label="Settings sections">
          <button
            type="button"
            className={section === 'appearance' ? 'app-menu-item is-selected' : 'app-menu-item'}
            aria-current={section === 'appearance' ? 'page' : undefined}
            onClick={() => setSection('appearance')}
          >
            <Icon name="dark_theme" size={20} className="app-menu-icon" />
            Appearance
          </button>
          <button
            type="button"
            className={section === 'storage' ? 'app-menu-item is-selected' : 'app-menu-item'}
            aria-current={section === 'storage' ? 'page' : undefined}
            onClick={() => setSection('storage')}
          >
            <Icon name="folder_open" size={24} className="app-menu-icon" />
            Storage
          </button>
          <button
            type="button"
            className={section === 'trails' ? 'app-menu-item is-selected' : 'app-menu-item'}
            aria-current={section === 'trails' ? 'page' : undefined}
            onClick={() => setSection('trails')}
          >
            <Icon name="directions" size={20} className="app-menu-icon" />
            Trails
          </button>
          <button
            type="button"
            className={section === 'shortcuts' ? 'app-menu-item is-selected' : 'app-menu-item'}
            aria-current={section === 'shortcuts' ? 'page' : undefined}
            onClick={() => setSection('shortcuts')}
          >
            <Icon name="keyboard" size={20} className="app-menu-icon" />
            Shortcuts
          </button>
          <button
            type="button"
            className={section === 'previews' ? 'app-menu-item is-selected' : 'app-menu-item'}
            aria-current={section === 'previews' ? 'page' : undefined}
            onClick={() => setSection('previews')}
          >
            <Icon name="globe" size={20} className="app-menu-icon" />
            Previews
          </button>
        </nav>
        {section === 'storage' ? (
          <div className="settings-pane-content">
            <StorageSection />
          </div>
        ) : section === 'trails' ? (
          <div className="settings-pane-content">
            <TrailsSection />
          </div>
        ) : section === 'shortcuts' ? (
          <div className="settings-pane-content">
            <ShortcutsSection />
          </div>
        ) : section === 'previews' ? (
          <div className="settings-pane-content">
            <PreviewsSection />
          </div>
        ) : (
        <div className="settings-pane-content">
          <div className="settings-pane-section-title">Appearance</div>

          <div className="settings-field">
            <div className="settings-field-label">Theme</div>
            <SegmentedControl
              segments={THEME_ORDER.map(id => ({ id, label: THEME_LABELS[id], icon: THEME_ICONS[id] }))}
              value={preference}
              onChange={setPreference}
              label="Theme"
            />
          </div>

          {/* Text settings (E2, docs/plans/text-settings.md): each applies at once. */}
          <div className="settings-field">
            <div className="settings-field-label">Font</div>
            <SegmentedControl
              segments={FACES}
              value={text.settings.face}
              onChange={(face) => text.change({ face })}
              label="Font"
            />
          </div>
          <div className="settings-field">
            <div className="settings-field-label">Text size</div>
            <SegmentedControl
              segments={SIZES}
              value={text.settings.size}
              onChange={(size) => text.change({ size })}
              label="Text size"
            />
          </div>
          <div className="settings-field">
            <div className="settings-field-label">Page width</div>
            <SegmentedControl
              segments={WIDTHS}
              value={text.settings.width}
              onChange={(width) => text.change({ width })}
              label="Page width"
            />
          </div>

          <div className="settings-field">
            <div className="settings-field-label">Spellcheck</div>
            <SegmentedControl
              segments={SPELLCHECK}
              value={spellcheck ? 'on' : 'off'}
              onChange={(v) => setSpellcheck(v === 'on')}
              label="Spellcheck"
            />
            <span className="settings-storage-note">
              Marks misspelled words in what you write. The system's text replacements apply either way.
            </span>
          </div>

          <div className="settings-field">
            <div className="settings-field-label">Chrome tint</div>
            <ColorPad
              hue={appearance.chromeHue}
              sat={appearance.chromeSat}
              onChange={onTint}
              colorAt={tintColorAt}
              label="Chrome tint: hue and saturation"
            />
          </div>

          <div className="settings-field">
            <div className="settings-field-label">Accent</div>
            <ColorPad
              hue={appearance.accentHue}
              sat={appearance.accentSat}
              onChange={onAccent}
              colorAt={accentColorAt}
              label="Accent: hue and saturation"
            />
          </div>

          <div className="settings-pane-actions">
            <button
              type="button"
              className="btn"
              disabled={isDefault}
              onClick={() => preview({ ...DEFAULT_APPEARANCE })}
            >
              Use defaults
            </button>
            <span className="settings-pane-actions-gap" />
            <button type="button" className="btn" disabled={!dirty} onClick={discard}>
              Revert
            </button>
            <button type="button" className="btn btn--primary" disabled={!dirty} onClick={save}>
              Save
            </button>
          </div>
        </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
