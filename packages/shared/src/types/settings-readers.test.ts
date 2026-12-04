import { describe, expect, it } from 'vitest'
import { DEFAULT_LIBRARY_SETTINGS, readLibrarySettings } from './library-settings.js'
import { DEFAULT_SIDEBAR_SETTINGS, readSidebarSettings, RECENT_COUNTS } from './sidebar.js'

describe('the sidebar’s settings as stored', () => {
  it('fall back to the defaults for what is not an object', () => {
    for (const raw of [null, undefined, 4, 'x', []]) expect(readSidebarSettings(raw)).toEqual(DEFAULT_SIDEBAR_SETTINGS)
  })

  it('hand out a copy of the defaults, so a change to it leaves them whole', () => {
    const read = readSidebarSettings(null)
    read.sections[0] = { id: 'pinned', shown: false }
    read.recentCount = 99
    expect(DEFAULT_SIDEBAR_SETTINGS.sections[0]).toEqual({ id: 'pinned', shown: true })
    expect(DEFAULT_SIDEBAR_SETTINGS.recentCount).toBe(5)
    expect(RECENT_COUNTS).toEqual([3, 5, 10, 15])
  })

  it('keep a count from 1 to 50 and drop any other', () => {
    expect(readSidebarSettings({ recentCount: 10 }).recentCount).toBe(10)
    expect(readSidebarSettings({ recentCount: 1 }).recentCount).toBe(1)
    expect(readSidebarSettings({ recentCount: 50 }).recentCount).toBe(50)
    for (const bad of [0, 51, 2.5, '10', null]) expect(readSidebarSettings({ recentCount: bad }).recentCount).toBe(5)
  })

  it('keep the sections’ order and what is shown, once each, and put a section left out last, shown', () => {
    const read = readSidebarSettings({
      sections: [{ id: 'recent', shown: false }, { id: 'recent', shown: true }, null, 'x', { id: 'other', shown: true }, { id: 'pinned', shown: 'yes' }],
    })
    expect(read.sections).toEqual([
      { id: 'recent', shown: false },
      { id: 'pinned', shown: true },
    ])
    expect(readSidebarSettings({ sections: [{ id: 'pinned', shown: false }] }).sections).toEqual([
      { id: 'pinned', shown: false },
      { id: 'recent', shown: true },
    ])
  })
})

describe('the Library’s view as stored', () => {
  it('is the default for what is not an object, and for a view that is not one', () => {
    for (const raw of [null, undefined, 4, [], {}, { view: undefined }, { view: 'created' }, { view: [] }]) {
      expect(readLibrarySettings(raw)).toEqual(DEFAULT_LIBRARY_SETTINGS)
    }
  })

  it('is no view when it was turned off, or when no line holds a word', () => {
    expect(readLibrarySettings({ view: null })).toEqual({ view: null })
    expect(readLibrarySettings({ view: {} })).toEqual({ view: null })
    expect(readLibrarySettings({ view: { sort: '  ', group: 3, filter: null } })).toEqual({ view: null })
  })

  it('keeps each line trimmed and the lines it has no word for as null', () => {
    expect(readLibrarySettings({ view: { sort: ' text desc ', group: 'field status', filter: 'hide-done', where: '{"filter":null}', show: 'path' } })).toEqual({
      view: { sort: 'text desc', group: 'field status', filter: 'hide-done', where: '{"filter":null}', show: 'path' },
    })
    expect(readLibrarySettings({ view: { show: 'none' } })).toEqual({ view: { sort: null, group: null, filter: null, where: null, show: 'none' } })
  })
})
