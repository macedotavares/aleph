import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react'
import { DEFAULT_APPEARANCE } from '@aleph/shared'
import { THEME_LABELS, useTheme, type ThemePreference } from '../../hooks/useTheme.js'
import { sameAppearance, type useAppearance } from '../../hooks/useAppearance.js'
import { accentChroma, oklchToRgb } from '../../lib/appearance-color.js'
import { useTextSettings } from '../../hooks/useTextSettings.js'
import { setSpellcheck, useSpellcheck } from '../../lib/spellcheck.js'
import { SegmentedControl } from '../buttons/SegmentedControl.js'
import { Switch } from '../buttons/Switch.js'
import { Icon } from '../Icon.js'
import { ColorPad } from './ColorPad.js'
import { SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'

// Settings › Appearance (docs/plans/appearance-settings.md, text-settings.md).
// The theme, the text settings and spellcheck apply at once and stay; the
// chrome tint and the accent preview live and wait for Save, their group's
// own buttons. The draft lives in the pane, so it outlasts a visit to
// another section and goes when the pane closes unsaved.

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
const WIDTHS = [
  { id: 'standard', label: 'Standard' },
  { id: 'wide', label: 'Wide' },
  { id: 'full', label: 'Full' },
] as const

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

export function AppearanceSection({ draft }: { draft: ReturnType<typeof useAppearance> }) {
  const { preference, setPreference } = useTheme()
  const text = useTextSettings()
  const spellcheck = useSpellcheck()
  const { appearance, dirty, preview, save, discard } = draft
  const theme = useEffectiveTheme(preference)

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

  return (
    <SettingsPage title="Appearance">
      <SettingsGroup>
        <SettingsRow label="Theme">
          <SegmentedControl
            segments={THEME_ORDER.map(id => ({ id, label: THEME_LABELS[id], icon: THEME_ICONS[id] }))}
            value={preference}
            onChange={setPreference}
            label="Theme"
          />
        </SettingsRow>
      </SettingsGroup>

      {/* Text settings (E2, docs/plans/text-settings.md): each applies at once. */}
      <SettingsGroup title="Text">
        <SettingsRow label="Font" description="The face of what you write: rows, titles and notes.">
          <SegmentedControl
            segments={FACES}
            value={text.settings.face}
            onChange={(face) => text.change({ face })}
            label="Font"
          />
        </SettingsRow>
        <SettingsRow label="Text size">
          <SegmentedControl
            segments={SIZES}
            value={text.settings.size}
            onChange={(size) => text.change({ size })}
            label="Text size"
          />
        </SettingsRow>
        <SettingsRow label="Page width">
          <SegmentedControl
            segments={WIDTHS}
            value={text.settings.width}
            onChange={(width) => text.change({ width })}
            label="Page width"
          />
        </SettingsRow>
        {/* Spellcheck (lib/spellcheck.ts): off by default. */}
        <SettingsRow
          label="Spellcheck"
          description="Marks misspelled words in what you write. The system's text replacements apply either way."
        >
          <Switch checked={spellcheck} onChange={setSpellcheck} label="Spellcheck" />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup
        title="Colours"
        note="The tint and the accent show as you pick them; Save keeps them."
        actions={
          <>
            <button
              type="button"
              className="btn"
              disabled={isDefault}
              onClick={() => preview({ ...DEFAULT_APPEARANCE })}
            >
              Use defaults
            </button>
            <span className="settings-group-actions-gap" />
            <button type="button" className="btn" disabled={!dirty} onClick={discard}>
              Revert
            </button>
            <button type="button" className="btn btn--primary" disabled={!dirty} onClick={save}>
              Save
            </button>
          </>
        }
      >
        <SettingsRow label="Chrome tint" stacked>
          <ColorPad
            hue={appearance.chromeHue}
            sat={appearance.chromeSat}
            onChange={onTint}
            colorAt={tintColorAt}
            label="Chrome tint: hue and saturation"
          />
        </SettingsRow>
        <SettingsRow label="Accent" stacked>
          <ColorPad
            hue={appearance.accentHue}
            sat={appearance.accentSat}
            onChange={onAccent}
            colorAt={accentColorAt}
            label="Accent: hue and saturation"
          />
        </SettingsRow>
      </SettingsGroup>
    </SettingsPage>
  )
}
