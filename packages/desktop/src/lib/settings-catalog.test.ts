import { describe, expect, it } from 'vitest'
import { SETTINGS, choiceActions, instanceSetting, previewSiteSetting, sidebarListSetting, switchActions, valueAction } from './settings-catalog.js'
import { present } from '@aleph/shared'

describe('a setting’s actions in Cmd+K', () => {
  it('a choice offers every step but the one it holds, by the row’s words', () => {
    const set: string[] = []
    const actions = choiceActions(SETTINGS.theme, 'system', (s) => set.push(s))
    expect(actions.map((a) => a.name)).toEqual(['Theme: Light', 'Theme: Dark'])
    present(actions[1]).run()
    expect(set).toEqual(['dark'])
    expect(actions.every((a) => a.group === 'Settings')).toBe(true)
  })

  it('a switch offers the state it doesn’t hold, and both while it isn’t known', () => {
    expect(switchActions(SETTINGS.spellcheck, false, () => {}).map((a) => a.name)).toEqual(['Turn spellcheck on'])
    expect(switchActions(SETTINGS.spellcheck, true, () => {}).map((a) => a.name)).toEqual(['Turn spellcheck off'])
    expect(switchActions(SETTINGS.recordActivity, null, () => {}).map((a) => a.name)).toEqual(['Record activity', 'Stop recording activity'])
  })

  it('a value opens Settings at its row', () => {
    const opened: string[] = []
    const action = valueAction(SETTINGS.recentCount, (section, row) => opened.push(`${section} ${row}`))
    expect(action.name).toBe('Nodes in Recent…')
    action.run()
    expect(opened).toEqual(['sidebar recent-count'])
  })

  it('a preview site has a switch of its own, by the site’s name, in Previews', () => {
    const setting = previewSiteSetting('example.org')
    expect(setting).toMatchObject({ id: 'preview-site:example.org', section: 'previews', label: 'example.org' })
    const set: boolean[] = []
    const [action] = switchActions(setting, true, (on) => set.push(on))
    expect(action?.id).toBe('settings.preview-site:example.org.off')
    expect(action?.name).toBe('Stop adding previews from example.org automatically')
    action?.run()
    expect(set).toEqual([false])
    expect(switchActions(setting, false, () => {})[0]?.name).toBe('Add previews from example.org automatically')
  })

  it('an instance has a switch of its own, by its domain, in Previews', () => {
    const setting = instanceSetting('pub.example.org')
    expect(setting).toMatchObject({ id: 'instance:pub.example.org', section: 'previews', label: 'pub.example.org' })
    expect(switchActions(setting, true, () => {}).map((a) => a.name)).toEqual(['Stop reading published nodes from pub.example.org'])
    expect(switchActions(setting, false, () => {}).map((a) => a.name)).toEqual(['Read published nodes from pub.example.org'])
  })

  it('a sidebar list has a switch of its own, by the list’s name, in Sidebar', () => {
    const setting = sidebarListSetting('recent', 'Recent')
    expect(setting).toMatchObject({ id: 'sidebar-list:recent', section: 'sidebar', label: 'Recent' })
    expect(switchActions(setting, true, () => {}).map((a) => a.name)).toEqual(['Hide Recent from the sidebar'])
    expect(switchActions(setting, false, () => {}).map((a) => a.name)).toEqual(['Show Recent in the sidebar'])
  })

  it('offers the Numbers marks, each by its name and its mark, in Workspace (FX2)', () => {
    expect(SETTINGS.decimalMark.section).toBe('workspace')
    const set: string[] = []
    const marks = choiceActions(SETTINGS.decimalMark, '.', (m) => set.push(m))
    expect(marks.map((a) => a.name)).toEqual(['Decimal mark: Comma (1,5)'])
    marks[0]?.run()
    expect(set).toEqual([','])
    expect(choiceActions(SETTINGS.separator, ',', () => {}).map((a) => a.name)).toEqual(['Between a function’s values: Semicolon, as in SUM(1; 2)'])
    expect(SETTINGS.separator.steps.map((s) => s.label)).toEqual([',', ';'])
  })
})
