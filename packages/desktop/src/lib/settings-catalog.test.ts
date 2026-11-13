import { describe, expect, it } from 'vitest'
import { SETTINGS, choiceActions, switchActions, valueAction } from './settings-catalog.js'

describe('a setting’s actions in Cmd+K', () => {
  it('a choice offers every step but the one it holds, by the row’s words', () => {
    const set: string[] = []
    const actions = choiceActions(SETTINGS.theme, 'system', (s) => set.push(s))
    expect(actions.map((a) => a.name)).toEqual(['Theme: Light', 'Theme: Dark'])
    actions[1]!.run()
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
})
