import { describe, expect, it } from 'vitest'
import { clashingHolder, liveTogether, menuKeys, oneHolderEach, placesOf, type HeldKeys } from './key-rules.js'
import { catalogAction } from './action-catalog.js'
import { acceleratorOf } from './types/capture.js'

const held = (id: string, keys: string, places: HeldKeys['places']): HeldKeys => ({ id, keys, places })

describe('where keys clash (backlog #1735)', () => {
  it('counts a key held where the asking action is live too', () => {
    const newTab = held('app.new-tab', 'Mod+T', placesOf('app.new-tab'))
    expect(clashingHolder(held('row.add-tag', 'Mod+T', placesOf('row.add-tag')), [newTab], true)).toBe('app.new-tab')
    expect(liveTogether(placesOf('text.bold'), placesOf('row.indent'))).toBe(true)
  })

  it('counts none between two that are never live at once', () => {
    // No two of today's actions are such a pair, so these are made up: a title's and a selection's.
    const inTitle = held('made.up.title', 'Mod+J', ['title'])
    const onSelection = held('made.up.selection', 'Mod+J', ['selection'])
    expect(liveTogether(inTitle.places, onSelection.places)).toBe(false)
    expect(clashingHolder(onSelection, [inTitle], true)).toBeNull()
  })

  it('reads Ctrl and Mod as one key off the Mac alone', () => {
    const next = held('app.next-tab', 'Ctrl+Tab', ['row'])
    expect(clashingHolder(held('row.indent', 'Mod+Tab', ['row']), [next], false)).toBe('app.next-tab')
    expect(clashingHolder(held('row.indent', 'Mod+Tab', ['row']), [next], true)).toBeNull()
  })

  it('leaves a fixed action its keys over a hand-written claim', () => {
    const out = oneHolderEach({ 'text.bold': 'Mod+,' }, true, (id) => catalogAction(id)?.keys)
    expect(out['text.bold']).toBeNull()
    expect(out['app.settings']).toBeUndefined()
  })
})

describe('the app menu’s keys (backlog #1735)', () => {
  it('are the defaults with nothing changed', () => {
    expect(menuKeys({}, {}, true)).toEqual({
      'app.settings': 'Mod+,',
      'app.new-tab': 'Mod+T',
      'app.new-window': 'Mod+Shift+N',
      'app.close-tab': 'Mod+W',
      'app.paste-as-clones': 'Mod+Shift+V',
      'app.select-all': 'Mod+A',
      'app.writing-mode': null,
    })
  })

  it('follow a rebinding, and are none for a command whose keys another action was given', () => {
    const keys = menuKeys({ 'row.add-tag': 'Mod+T', 'app.close-tab': 'Mod+J', 'app.new-window': null, 'app.writing-mode': 'Mod+Shift+F' }, {}, true)
    expect(keys['app.new-tab']).toBeNull()
    expect(keys['app.close-tab']).toBe('Mod+J')
    expect(keys['app.new-window']).toBeNull()
    expect(keys['app.writing-mode']).toBe('Mod+Shift+F')
  })

  it('are none for keys quick capture holds on this computer', () => {
    expect(menuKeys({}, { 'app.quick-capture': 'Mod+T' }, true)['app.new-tab']).toBeNull()
  })

  it('have an accelerator for a key with no modifier too, which a global key may not', () => {
    expect(acceleratorOf('Shift+Tab')).toBeNull()
    expect(acceleratorOf('Shift+Tab', { bare: true })).toBe('Shift+Tab')
  })
})
