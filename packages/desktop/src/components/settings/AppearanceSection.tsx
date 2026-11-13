import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react'
import { DEFAULT_APPEARANCE, type AppearanceSettings } from '@aleph/shared'
import { useTheme, type ThemePreference } from '../../hooks/useTheme.js'
import { sameAppearance, type useAppearance } from '../../hooks/useAppearance.js'
import { accentColour, chromeSurface, oklchToRgb, warmAccentCeilings, type Oklch } from '../../lib/appearance-color.js'
import { useTextSettings } from '../../hooks/useTextSettings.js'
import { setSpellcheck, useSpellcheck } from '../../lib/spellcheck.js'
import { SegmentedControl } from '../buttons/SegmentedControl.js'
import { Switch } from '../buttons/Switch.js'
import { Icon } from '../Icon.js'
import { ColorStrip, STRIP_VALUES } from './ColorStrip.js'
import { SettingsGroup, SettingsPage, SettingsRow } from './SettingsLayout.js'
import { SETTINGS } from '../../lib/settings-catalog.js'

// Settings › Appearance (docs/plans/appearance-settings.md, text-settings.md).
// The theme, the text settings, spellcheck and the colours apply at once and
// stay (the colours since 2026-10-24, your Inbox: they waited for Save), a
// strip's change kept when its press, drag or key step ends.
// Revert takes the colours back to what they were when the pane opened,
// which the pane keeps, so it outlasts a visit to another section. The
// colours are five strips (docs/plans/appearance-settings.md, Five strips).

// The text settings' steps (E2), named in `lib/settings-catalog.ts`, which
// Cmd+K's actions read too.
// Fluent has no 16px drawing of the half-filled circle, so System takes the
// 20px one; Icon draws at 1em either way.
const THEME_ICONS: Record<ThemePreference, ReactElement> = {
  system: <Icon name="dark_theme" size={20} />,
  light: <Icon name="weather_sunny" size={16} />,
  dark: <Icon name="weather_moon" size={16} />,
}

const rgb = (o: Oklch): [number, number, number] => oklchToRgb(o.l, o.c, o.h)
const degrees = (hue: number) => `${Math.round(hue)}°`
const percent = (t: number) => `${Math.round(t * 100)}%`
const toHue = (t: number) => Math.min(359.99, t * 360)

/** Warm the accent strip's colours after launch, so Settings' first opening paints at once (`warmAccentCeilings`). */
export function warmAccentStrip(): () => void {
  return warmAccentCeilings(STRIP_VALUES.map(toHue))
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

export function AppearanceSection({ draft }: { draft: ReturnType<typeof useAppearance> }) {
  const { preference, setPreference } = useTheme()
  const text = useTextSettings()
  const spellcheck = useSpellcheck()
  const { appearance, changed, show, keep, set: setColours, revert } = draft
  const theme = useEffectiveTheme(preference)

  /* The chrome's hue and vividness strips draw at a readable lightness per
     theme (the real chrome is far too subtle to pick from, and the live app
     shows the truth); the hue strip keeps a floor of chroma, so its hues
     read with the chrome at grey. The depth strip draws the page itself, from
     white (or the designed dark) to its deepest, in the theme on screen. */
  const { chromeHue, chromeSat, accentHue, accentSat } = appearance
  const readableL = theme === 'light' ? 0.8 : 0.45
  const chromeHueAt = useCallback(
    (t: number) => oklchToRgb(readableL, Math.max(0.04, chromeSat * 0.13), toHue(t)),
    [readableL, chromeSat],
  )
  const chromeSatAt = useCallback((t: number) => oklchToRgb(readableL, t * 0.13, chromeHue), [readableL, chromeHue])
  const chromeDepthAt = useCallback(
    (t: number) => rgb(chromeSurface('surface', theme, { ...DEFAULT_APPEARANCE, chromeHue, chromeSat, chromeDepth: t })),
    [theme, chromeHue, chromeSat],
  )
  /* The accent strips draw the accent itself, in the theme on screen, its
     lightness yielding where its chroma needs (lib/appearance-color.ts). */
  const accentHueAt = useCallback((t: number) => rgb(accentColour(toHue(t), accentSat, theme)), [accentSat, theme])
  const accentSatAt = useCallback((t: number) => rgb(accentColour(accentHue, t, theme)), [accentHue, theme])

  const set = useCallback(
    (patch: Partial<AppearanceSettings>) => show({ ...appearance, ...patch }),
    [appearance, show],
  )

  const isDefault = sameAppearance(appearance, DEFAULT_APPEARANCE)

  return (
    <SettingsPage>
      <SettingsGroup>
        <SettingsRow label={SETTINGS.theme.label} setting={SETTINGS.theme.id}>
          <SegmentedControl
            segments={SETTINGS.theme.steps.map(({ id, label }) => ({ id, label, icon: THEME_ICONS[id] }))}
            value={preference}
            onChange={setPreference}
            label={SETTINGS.theme.label}
          />
        </SettingsRow>
      </SettingsGroup>

      {/* Text settings (E2, docs/plans/text-settings.md): each applies at once. */}
      <SettingsGroup title="Text">
        <SettingsRow label={SETTINGS.face.label} setting={SETTINGS.face.id} description="The face of what you write: rows, titles and notes.">
          <SegmentedControl
            segments={SETTINGS.face.steps}
            value={text.settings.face}
            onChange={(face) => text.change({ face })}
            label={SETTINGS.face.label}
          />
        </SettingsRow>
        <SettingsRow label={SETTINGS.size.label} setting={SETTINGS.size.id}>
          <SegmentedControl
            segments={SETTINGS.size.steps}
            value={text.settings.size}
            onChange={(size) => text.change({ size })}
            label={SETTINGS.size.label}
          />
        </SettingsRow>
        <SettingsRow label={SETTINGS.width.label} setting={SETTINGS.width.id}>
          <SegmentedControl
            segments={SETTINGS.width.steps}
            value={text.settings.width}
            onChange={(width) => text.change({ width })}
            label={SETTINGS.width.label}
          />
        </SettingsRow>
        {/* Spellcheck (lib/spellcheck.ts): off by default. */}
        <SettingsRow
          label={SETTINGS.spellcheck.label}
          setting={SETTINGS.spellcheck.id}
          description="Marks misspelled words in what you write. The system's text replacements apply either way."
        >
          <Switch checked={spellcheck} onChange={setSpellcheck} label={SETTINGS.spellcheck.label} />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup
        title="Colours"
        note="The tint and the accent apply as you pick them; Revert takes them back to how they were when Settings opened."
        actions={
          <>
            <button
              type="button"
              className="btn"
              disabled={isDefault}
              onClick={() => setColours({ ...DEFAULT_APPEARANCE })}
            >
              Use defaults
            </button>
            <span className="settings-group-actions-gap" />
            <button type="button" className="btn" disabled={!changed} onClick={revert}>
              Revert
            </button>
          </>
        }
      >
        <SettingsRow label={SETTINGS.chromeHue.label} setting={SETTINGS.chromeHue.id}>
          <ColorStrip
            value={chromeHue / 360}
            onChange={(t) => set({ chromeHue: toHue(t) })}
            onCommit={keep}
            colorAt={chromeHueAt}
            label="Chrome hue"
            valueText={degrees(chromeHue)}
          />
        </SettingsRow>
        <SettingsRow label={SETTINGS.chromeVividness.label} setting={SETTINGS.chromeVividness.id}>
          <ColorStrip
            value={chromeSat}
            onChange={(t) => set({ chromeSat: t })}
            onCommit={keep}
            colorAt={chromeSatAt}
            label="Chrome vividness"
            valueText={percent(chromeSat)}
          />
        </SettingsRow>
        <SettingsRow label={SETTINGS.chromeDepth.label} setting={SETTINGS.chromeDepth.id} description="How far the chrome steps from white, or how deep its greys go in the dark.">
          <ColorStrip
            value={appearance.chromeDepth}
            onChange={(t) => set({ chromeDepth: t })}
            onCommit={keep}
            colorAt={chromeDepthAt}
            label="Chrome depth"
            valueText={percent(appearance.chromeDepth)}
          />
        </SettingsRow>
        <SettingsRow label={SETTINGS.accentHue.label} setting={SETTINGS.accentHue.id}>
          <ColorStrip
            value={accentHue / 360}
            onChange={(t) => set({ accentHue: toHue(t) })}
            onCommit={keep}
            colorAt={accentHueAt}
            label="Accent hue"
            valueText={degrees(accentHue)}
          />
        </SettingsRow>
        <SettingsRow label={SETTINGS.accentVividness.label} setting={SETTINGS.accentVividness.id}>
          <ColorStrip
            value={accentSat}
            onChange={(t) => set({ accentSat: t })}
            onCommit={keep}
            colorAt={accentSatAt}
            label="Accent vividness"
            valueText={percent(accentSat)}
          />
        </SettingsRow>
      </SettingsGroup>
    </SettingsPage>
  )
}
