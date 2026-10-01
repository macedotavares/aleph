import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { DEFAULT_APPEARANCE, type AppearanceSettings } from '@aleph/shared'
import { THEME_LABELS, useTheme, type ThemePreference } from '../../hooks/useTheme.js'
import { useAppearance } from '../../hooks/useAppearance.js'
import {
  accentCeiling,
  oklchToRgb,
  validAccentSatRange,
} from '../../lib/appearance-color.js'
import { useOverlayLeave } from '../../hooks/useOverlayLeave.js'
import { SegmentedControl } from '../buttons/SegmentedControl.js'
import { ColorPad } from './ColorPad.js'
import { Icon } from '../Icon.js'

/**
 * The Settings pane (docs/plans/appearance-settings.md): a floating panel
 * with a section list, Appearance first and alone for now. It casts no
 * scrim on purpose — the app behind it IS the preview, and every change
 * lands on the live chrome as the pointer moves.
 */

const THEME_ORDER: ThemePreference[] = ['system', 'light', 'dark']

/* The dark accent's placement against the light one; keep in step with
   tokens.css and appearance-color.ts. */
const DARK_ACCENT_SCALE = 0.749
const DARK_ACCENT_ROTATE = 6

function sameAppearance(a: AppearanceSettings, b: AppearanceSettings): boolean {
  return (
    a.chromeHue === b.chromeHue &&
    a.chromeSat === b.chromeSat &&
    a.accentHue === b.accentHue &&
    a.accentSat === b.accentSat
  )
}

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

export function SettingsPane({ onClose }: { onClose: () => void }) {
  const paneRef = useRef<HTMLDivElement>(null)
  useOverlayLeave(paneRef)
  const { preference, setPreference } = useTheme()
  const { appearance, setAppearance } = useAppearance()
  const theme = useEffectiveTheme(preference)

  /* What the pane opened with, for Revert. A ref: it must not move when the
     pads do. */
  const baseline = useRef<AppearanceSettings>({ ...appearance })

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [onClose])

  /* A click anywhere outside closes the pane, like every popover
     (TASKS.md, App & settings). mousedown, so a drag that starts outside
     doesn't read as a click on the outline first. */
  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (paneRef.current && !paneRef.current.contains(e.target as Node)) onClose()
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [onClose])

  /* The tint pad draws at a readable lightness per theme — the real chrome
     is far too subtle to pick from — and the live app shows the truth. */
  const tintColorAt = useMemo(() => {
    const l = theme === 'light' ? 0.8 : 0.45
    return (h: number, s: number): [number, number, number] => oklchToRgb(l, s * 0.13, h)
  }, [theme])

  /* The accent pad draws the accent itself, at the active theme's fixed
     lightness, chroma normalized to the two-theme gamut ceiling per hue. */
  const accentColorAt = useMemo(() => {
    return (h: number, s: number): [number, number, number] => {
      const c = s * accentCeiling(h)
      return theme === 'light'
        ? oklchToRgb(0.475, c, h)
        : oklchToRgb(0.7008, c * DARK_ACCENT_SCALE, h + DARK_ACCENT_ROTATE)
    }
  }, [theme])

  const accentMinValidSat = useMemo(() => {
    return (h: number): number | null => validAccentSatRange(h, appearance)?.[0] ?? null
  }, [appearance])

  const onTint = useCallback(
    (hue: number, sat: number) => {
      setAppearance({ ...appearance, chromeHue: hue, chromeSat: sat }, 'chrome')
    },
    [appearance, setAppearance],
  )

  const onAccent = useCallback(
    (hue: number, sat: number) => {
      setAppearance({ ...appearance, accentHue: hue, accentSat: sat }, 'accent')
    },
    [appearance, setAppearance],
  )

  const isDefault = sameAppearance(appearance, DEFAULT_APPEARANCE)
  const isBaseline = sameAppearance(appearance, baseline.current)

  return createPortal(
    <div
      ref={paneRef}
      className="overlay-surface settings-pane"
      role="dialog"
      aria-label="Settings"
    >
      <nav className="settings-pane-nav" aria-label="Settings sections">
        <button type="button" className="app-menu-item is-selected" aria-current="page">
          <Icon name="dark_theme" size={20} className="app-menu-icon" />
          Appearance
        </button>
      </nav>
      <div className="settings-pane-content">
        <button
          type="button"
          className="btn btn--icon settings-pane-close"
          onClick={onClose}
          aria-label="Close settings"
          title="Close (Esc)"
        >
          <Icon name="dismiss" size={16} />
        </button>
        <div className="settings-pane-section-title">Appearance</div>

        <div className="settings-field">
          <div className="settings-field-label">Theme</div>
          <SegmentedControl
            segments={THEME_ORDER.map(id => ({ id, label: THEME_LABELS[id] }))}
            value={preference}
            onChange={setPreference}
            label="Theme"
          />
        </div>

        <div className="settings-field">
          <div className="settings-field-label">
            Chrome tint
            <span className="settings-field-value">
              {Math.round(appearance.chromeHue)}° · {Math.round(appearance.chromeSat * 100)}%
            </span>
          </div>
          <ColorPad
            hue={appearance.chromeHue}
            sat={appearance.chromeSat}
            onChange={onTint}
            colorAt={tintColorAt}
            label="Chrome tint: hue and saturation"
          />
        </div>

        <div className="settings-field">
          <div className="settings-field-label">
            Accent
            <span className="settings-field-value">
              {Math.round(appearance.accentHue)}° · {Math.round(appearance.accentSat * 100)}%
            </span>
          </div>
          <ColorPad
            hue={appearance.accentHue}
            sat={appearance.accentSat}
            onChange={onAccent}
            colorAt={accentColorAt}
            minValidSat={accentMinValidSat}
            label="Accent: hue and saturation"
          />
        </div>

        <div className="settings-pane-actions">
          <button
            type="button"
            className="btn"
            disabled={isBaseline}
            onClick={() => setAppearance({ ...baseline.current }, 'chrome')}
          >
            Revert
          </button>
          <button
            type="button"
            className="btn"
            disabled={isDefault}
            onClick={() => setAppearance({ ...DEFAULT_APPEARANCE }, 'chrome')}
          >
            Use defaults
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
