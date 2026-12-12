import { describe, expect, it } from 'vitest'
import { readAppearanceSettings, readTextSettings, DEFAULT_APPEARANCE, DEFAULT_TEXT_SETTINGS } from './appearance.js'
import { readKeymap, splitKeymap } from './keymap.js'
import {
  DEFAULT_WORKSPACE_SETTINGS,
  readCalendarSettings,
  readCalendarTagsSettings,
  settingsEqual,
  settingsFromLeaves,
  settingsLeaves,
  workspaceName,
} from './workspace.js'

describe('workspaceName', () => {
  // A workspace is a folder (EA12a), and its path is what the window passes today; the cases with `.org` hold paths
  // stored before, until none can be (docs/plans/no-legacy-paths.md; S14, docs/test-audit.md).
  it('names a workspace by its folder', () => {
    expect(workspaceName('/Users/me/Notes/Work')).toBe('Work')
    expect(workspaceName('C:\\notes\\Journal 2026')).toBe('Journal 2026')
  })

  it('names a workspace by its file, without .org', () => {
    expect(workspaceName('/Users/me/Notes/ACME.org')).toBe('ACME')
    expect(workspaceName('C:\\notes\\work.ORG')).toBe('work')
    expect(workspaceName('journal.org')).toBe('journal')
  })

  it('keeps a name that would be left empty, and any other extension', () => {
    expect(workspaceName('/tmp/.org')).toBe('.org')
    expect(workspaceName('/tmp/notes.txt')).toBe('notes.txt')
  })
})

describe('the settings compared by value', () => {
  it('holds an object equal whatever its keys’ order, a list only in its own', () => {
    expect(settingsEqual({ a: 1, b: { c: [1, 2] } }, { b: { c: [1, 2] }, a: 1 })).toBe(true)
    expect(settingsEqual({ c: [1, 2] }, { c: [2, 1] })).toBe(false)
    expect(settingsEqual({ a: 1 }, { a: 1, b: undefined })).toBe(false)
    expect(settingsEqual({}, [])).toBe(false)
    expect(settingsEqual(null, {})).toBe(false)
  })
})

describe('a section read safely', () => {
  it('gives the colours a knob saved without them, and the designed palette for one not understood', () => {
    expect(readAppearanceSettings({ chromeHue: 140, chromeSat: 0.1, accentHue: 14, accentSat: 1, extra: true })).toEqual({
      ...DEFAULT_APPEARANCE,
      chromeHue: 140,
      chromeSat: 0.1,
      accentHue: 14,
      accentSat: 1,
    })
    expect(readAppearanceSettings({ chromeHue: 'red' })).toEqual(DEFAULT_APPEARANCE)
    expect(readAppearanceSettings(undefined)).toEqual(DEFAULT_APPEARANCE)
  })

  it('gives the text settings a step left out, and the defaults for one not understood', () => {
    expect(readTextSettings({ size: 'large' })).toEqual({ ...DEFAULT_TEXT_SETTINGS, size: 'large' })
    expect(readTextSettings({ size: 'huge' })).toEqual(DEFAULT_TEXT_SETTINGS)
  })

  it('reads a record that still holds the face, gone since 2026-11-23, without it', () => {
    expect(readTextSettings({ face: 'serif', size: 'large', width: 'wide' })).toEqual({ size: 'large', width: 'wide' })
  })

  it('reads Calendar’s switch, off unless it is a yes or no', () => {
    expect(readCalendarSettings({ continuous: true })).toEqual({ continuous: true })
    expect(readCalendarSettings({ continuous: 'yes' })).toEqual({ continuous: false })
    expect(readCalendarSettings(null)).toEqual({ continuous: false })
  })

  it('reads each Calendar level’s tag by its id, none where it names none', () => {
    expect(readCalendarTagsSettings({ day: 'tag-1', month: '', year: 7 })).toEqual({ year: null, month: null, day: 'tag-1' })
    expect(readCalendarTagsSettings(null)).toEqual({ year: null, month: null, day: null })
  })

  it('keeps each level’s tag a leaf of its own, so two devices setting two levels both stand', () => {
    const settings = { ...DEFAULT_WORKSPACE_SETTINGS, calendarTags: { year: null, month: 'tag-m', day: 'tag-d' } }
    const leaves = settingsLeaves(settings)
    expect(leaves.map(([path]) => path.join('.'))).toEqual(['calendarTags.day', 'calendarTags.month'])
    expect((settingsFromLeaves(leaves) as { calendarTags: unknown }).calendarTags).toEqual(settings.calendarTags)
  })

  it('splits the keymap: the global actions’ keys apart from the workspace’s', () => {
    const keymap = readKeymap({ 'app.quick-capture': 'Ctrl+Alt+J', 'text.bold': null, 'row.add-tag': 'Mod+T', bad: 3 })
    expect(splitKeymap(keymap)).toEqual({
      global: { 'app.quick-capture': 'Ctrl+Alt+J' },
      workspace: { 'text.bold': null, 'row.add-tag': 'Mod+T' },
    })
  })
})
