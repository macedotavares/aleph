import { describe, expect, it } from 'vitest'
import { DEFAULT_WORKSPACE_SETTINGS, settingsEqual, settingsFromLeaves, settingsLeaves, type SettingsLeaf, type WorkspaceSettings } from './workspace.js'

const settings: WorkspaceSettings = {
  ...DEFAULT_WORKSPACE_SETTINGS,
  name: 'Showoff',
  text: { size: 'large', width: 'standard' },
  previews: { on: true, sites: { 'github.com': true, 'example.com': false } },
  shortcuts: { 'row.add-tag': 'Mod+T' },
  sidebar: { recentCount: 10, sections: [{ id: 'recent', shown: true }, { id: 'pinned', shown: false }] },
  library: { view: null },
  timeZone: 'Europe/Lisbon',
}

describe('settings as leaves (EA13c)', () => {
  it('leaves out what is at its default, and reads back as it was', () => {
    const leaves = settingsLeaves(settings)
    expect(leaves.map(([path]) => path.join('.'))).toEqual([
      'library.view',
      'name',
      'previews.on',
      'previews.sites.example.com',
      'previews.sites.github.com',
      'shortcuts.row.add-tag',
      'sidebar.recentCount',
      'sidebar.sections',
      'text.size',
      'timeZone',
    ])
    expect(settingsEqual(settingsFromLeaves(leaves), settings)).toBe(true)
    expect(settingsLeaves(DEFAULT_WORKSPACE_SETTINGS)).toEqual([])
  })

  it('keeps two settings changed apart, and a leaf set inside one the other cleared', () => {
    const one = new Map(settingsLeaves(settings).map(l => [l[0].join('\u0000'), l]))
    // One device answers a site, the other turns read-ahead off.
    one.set('previews\u0000sites\u0000mas.to', [['previews', 'sites', 'mas.to'], true])
    one.set('previews\u0000on', [['previews', 'on'], false])
    // One cleared the Library's view, the other sorted it.
    one.set('library\u0000view\u0000sort', [['library', 'view', 'sort'], 'name asc'])
    const merged = settingsFromLeaves(one.values() as Iterable<SettingsLeaf>) as unknown as WorkspaceSettings
    expect(merged.previews).toEqual({ on: false, sites: { 'github.com': true, 'example.com': false, 'mas.to': true } })
    expect(merged.library.view).toEqual({ sort: 'name asc' })
  })

  it("keeps the Library's filter as one leaf, its query's text whole", () => {
    // The query's JSON is one string: two devices editing it keep the later edit whole.
    const where = JSON.stringify({ filter: { kind: 'text', text: 'saga' } })
    const filtered: WorkspaceSettings = {
      ...DEFAULT_WORKSPACE_SETTINGS,
      library: { view: { sort: 'created desc', group: null, filter: null, where, show: null } },
    }
    const leaves = settingsLeaves(filtered)
    expect(leaves).toEqual([[['library', 'view', 'where'], where]])
  })
})
