// Every Settings section is built from SettingsLayout's primitives, or this
// test fails (design-system D92).
//
// The pane's sections each laid out their own rows from loose classes, so
// each new one invented a layout: Previews put a site's name, a Show/Don't
// show segmented control and a "Forget" link in a column, all centred.
// A prose rule
// in a doc is easy to miss when adding a section, so the rule lives here too.
//
// If you are here because the test failed: build the section as
// <SettingsPage> › <SettingsGroup> › <SettingsRow>, with the control as the
// row's child; a yes-or-no is a <Switch>, never a two-option
// SegmentedControl.

import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const DIR = dirname(fileURLToPath(import.meta.url))
const sections = readdirSync(DIR).filter((f) => f.endsWith('Section.tsx'))

/**
 * The layout's own classes, which only SettingsLayout.tsx writes, its fold
 * among them (`SettingsFold`, test audit RA5).
 */
const LAYOUT_CLASS = /className="[^"]*\bsettings-(page|group|item|empty|field|control-row|storage)(?![-\w]*(value|actions-gap))/

describe('Settings sections', () => {
  it('finds the sections', () => {
    expect(sections).toEqual(
      expect.arrayContaining(['AppearanceSection.tsx', 'PdfsSection.tsx', 'PreviewsSection.tsx', 'ShortcutsSection.tsx', 'StorageSection.tsx']),
    )
  })

  it('builds the shared default-tag row from SettingsRow', () => {
    expect(readFileSync(join(DIR, 'DefaultTagRow.tsx'), 'utf8')).toMatch(/<SettingsRow\b/)
  })

  it('builds Settings › Workspace’s Numbers group from the layout, the separator in a fold that shows with a point mark (FX2 step 8)', () => {
    const source = readFileSync(join(DIR, 'WorkspaceSettingsSection.tsx'), 'utf8')
    expect(source).toMatch(/<SettingsGroup title="Numbers">/)
    expect(source).toMatch(/<SettingsFold open=\{numbers\.decimalMark === '\.'\}>/)
  })

  for (const file of sections) {
    const source = readFileSync(join(DIR, file), 'utf8')

    it(`${file} is a SettingsPage of groups and rows`, () => {
      expect(source).toMatch(/from '\.\/SettingsLayout\.js'/)
      expect(source).toMatch(/<SettingsPage\b/)
      // A row of its own, or a shared row built on it (`DefaultTagRow`).
      expect(source).toMatch(/<(SettingsRow|DefaultTagRow)\b/)
    })

    it(`${file} draws no row, label or note of its own`, () => {
      expect(source).not.toMatch(LAYOUT_CLASS)
    })

    it(`${file} asks a yes-or-no with a Switch`, () => {
      // A two-option segmented control over on/off or show/hide is a switch.
      expect(source).not.toMatch(/id: '(on|off|show|hide|yes|no)'/)
    })
  }
})
