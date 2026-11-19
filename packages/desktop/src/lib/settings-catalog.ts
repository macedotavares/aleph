// Settings' switches, choices and values, named once (TASKS.md, App &
// settings, your answer of 2026-11-13): Settings' rows read their labels
// and steps from here, and Cmd+K offers each as an action of its own, so the
// two can't drift. A switch or a choice sets its value at once, one action
// per state it can take, its current one left out ("Theme: Dark", "Turn
// spellcheck off"); a value you type or slide is an action that opens
// Settings at its row ("Chrome hue…").

import type { PaletteAction } from './actions.js'

/** Settings' sections, as its rail lists them. */
export type SettingsSectionId = 'about' | 'appearance' | 'calendar' | 'connections' | 'features' | 'pdfs' | 'places' | 'previews' | 'shortcuts' | 'sidebar' | 'storage' | 'workspace'

export interface SettingStep<T extends string = string> {
  id: T
  label: string
}

interface Row {
  /** Its row in Settings (`SettingsRow`'s `setting`), and its actions' ids. */
  id: string
  section: SettingsSectionId
  /** Its row's label in Settings. */
  label: string
}

/** A row of steps: an action for each step but the one it holds. */
export interface ChoiceSetting<T extends string = string> extends Row {
  steps: readonly SettingStep<T>[]
}

/** A switch: an action for the state it doesn't hold. */
export interface SwitchSetting extends Row {
  on: string
  off: string
}

/** A value typed or slid: an action that opens Settings at its row. */
export interface ValueSetting extends Row {
  /** The action's words, before its "…". */
  palette: string
}

export const FACE_STEPS = [
  { id: 'default', label: 'Default' },
  { id: 'serif', label: 'Serif' },
  { id: 'mono', label: 'Mono' },
] as const
export const SIZE_STEPS = [
  { id: 'small', label: 'Small' },
  { id: 'default', label: 'Default' },
  { id: 'large', label: 'Large' },
] as const
export const WIDTH_STEPS = [
  { id: 'standard', label: 'Standard' },
  { id: 'wide', label: 'Wide' },
  { id: 'full', label: 'Full' },
] as const
export const THEME_STEPS = [
  { id: 'system', label: 'Auto' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
] as const

const value = (id: string, section: SettingsSectionId, label: string, palette = label): ValueSetting => ({ id, section, label, palette })

export const SETTINGS = {
  theme: { id: 'theme', section: 'appearance', label: 'Theme', steps: THEME_STEPS } satisfies ChoiceSetting,
  face: { id: 'font', section: 'appearance', label: 'Font', steps: FACE_STEPS } satisfies ChoiceSetting,
  size: { id: 'text-size', section: 'appearance', label: 'Text size', steps: SIZE_STEPS } satisfies ChoiceSetting,
  width: { id: 'page-width', section: 'appearance', label: 'Page width', steps: WIDTH_STEPS } satisfies ChoiceSetting,
  spellcheck: { id: 'spellcheck', section: 'appearance', label: 'Spellcheck', on: 'Turn spellcheck on', off: 'Turn spellcheck off' } satisfies SwitchSetting,
  chromeHue: value('chrome-hue', 'appearance', 'Chrome hue'),
  chromeVividness: value('chrome-vividness', 'appearance', 'Chrome vividness'),
  chromeDepth: value('chrome-depth', 'appearance', 'Chrome depth'),
  accentHue: value('accent-hue', 'appearance', 'Accent hue'),
  accentVividness: value('accent-vividness', 'appearance', 'Accent vividness'),
  continuous: { id: 'continuous', section: 'calendar', label: 'Continuous scrolling', on: 'Turn continuous scrolling on', off: 'Turn continuous scrolling off' } satisfies SwitchSetting,
  clippingsTag: value('clippings-tag', 'pdfs', 'Default tag', 'Default tag for clippings'),
  previews: { id: 'previews', section: 'previews', label: 'Add previews automatically', on: 'Add link previews automatically', off: 'Stop adding link previews automatically' } satisfies SwitchSetting,
  recentCount: value('recent-count', 'sidebar', 'Nodes', 'Nodes in Recent'),
  recordActivity: { id: 'record-activity', section: 'storage', label: 'Record activity', on: 'Record activity', off: 'Stop recording activity' } satisfies SwitchSetting,
  workspaceName: value('workspace-name', 'workspace', 'Name', 'Workspace name and emoji'),
  graph: { id: 'feature-graph', section: 'features', label: 'Graph', on: 'Turn the Graph on', off: 'Turn the Graph off' } satisfies SwitchSetting,
  map: { id: 'feature-map', section: 'features', label: 'Map', on: 'Turn the Map on', off: 'Turn the Map off' } satisfies SwitchSetting,
} as const

/** A preview site's switch, Settings › Previews: one row a site. */
export const previewSiteSetting = (site: string): SwitchSetting => ({
  id: `preview-site:${site}`,
  section: 'previews',
  label: site,
  on: `Add previews from ${site} automatically`,
  off: `Stop adding previews from ${site} automatically`,
})

/** A sidebar list's switch, Settings › Sidebar. */
export const sidebarListSetting = (id: string, name: string): SwitchSetting => ({
  id: `sidebar-list:${id}`,
  section: 'sidebar',
  label: name,
  on: `Show ${name} in the sidebar`,
  off: `Hide ${name} from the sidebar`,
})

/** The palette's group for them. */
const GROUP = 'Settings'

/** A choice's actions: every step but the one held. */
export function choiceActions<T extends string>(setting: ChoiceSetting<T>, held: T, set: (step: T) => void): PaletteAction[] {
  return setting.steps
    .filter((step) => step.id !== held)
    .map((step) => ({ id: `settings.${setting.id}.${step.id}`, name: `${setting.label}: ${step.label}`, group: GROUP, run: () => set(step.id) }))
}

/** A switch's action: the state it doesn't hold; both while it isn't known. */
export function switchActions(setting: SwitchSetting, held: boolean | null, set: (on: boolean) => void): PaletteAction[] {
  const on = { id: `settings.${setting.id}.on`, name: setting.on, group: GROUP, run: () => set(true) } as const
  const off = { id: `settings.${setting.id}.off`, name: setting.off, group: GROUP, run: () => set(false) } as const
  if (held === null) return [on, off]
  return [held ? off : on]
}

/** A value's action: Settings, open at its row. */
export function valueAction(setting: ValueSetting, open: (section: SettingsSectionId, row: string) => void): PaletteAction {
  return { id: `settings.${setting.id}`, name: `${setting.palette}…`, group: GROUP, run: () => open(setting.section, setting.id) }
}
