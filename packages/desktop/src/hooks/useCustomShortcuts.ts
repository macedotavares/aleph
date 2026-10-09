import { useEffect } from 'react'
import { pressKeys, type PaletteAction } from '../lib/actions.js'
import { readActions, useProvideActions } from '../lib/action-registry.js'
import { catalogAction } from '../lib/action-catalog.js'
import { currentOverrides, eventMatches, isRecordingKeys, loadKeymap } from '../lib/keymap.js'

/**
 * Custom shortcuts (K2, docs/plans/custom-shortcuts.md), in every window
 * that edits rows: the main one and quick capture's (W2).
 *
 * The person's keys, read once; a press of keys given to an action runs it,
 * and the old keys of an action given others do nothing. Ahead of every
 * other key handler (the window, in its capture), and never for a press an
 * action itself makes (`pressKeys`, untrusted), nor while Settings records
 * keys. The actions on the text being edited go with it: an action with a
 * key presses it there, so it does what the key does.
 */
export function useCustomShortcuts(): void {
  useEffect(() => {
    void loadKeymap().catch((err: unknown) => console.error('keymap not read', err))
    function onKeyDown(e: KeyboardEvent) {
      if (!e.isTrusted || isRecordingKeys()) return
      const changed = currentOverrides()
      const ids = Object.keys(changed)
      if (ids.length === 0) return
      for (const id of ids) {
        const keys = changed[id]
        if (keys === null || keys === undefined || id === 'app.palette' || !eventMatches(keys, e)) continue
        const action = readActions().find((a) => a.id === id)
        if (action === undefined) continue
        e.preventDefault()
        e.stopImmediatePropagation()
        action.run()
        return
      }
      for (const id of ids) {
        const given = catalogAction(id)?.keys
        if (given === undefined || id === 'app.palette' || !eventMatches(given, e)) continue
        e.preventDefault()
        e.stopImmediatePropagation()
        return
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [])
  useProvideActions('editing', () => {
    const el = document.activeElement
    if (!(el instanceof HTMLElement) || !el.isContentEditable) return []
    const press = (keys: string) => () => {
      const now = document.activeElement
      if (now !== null) pressKeys(now, keys)
    }
    const key = (id: string, name: string, group: 'Row' | 'Text', keys: string): PaletteAction => ({ id, name, group, keys, run: press(keys) })
    const row = el.closest('.outline-item-row') !== null
      ? [
          key('row.indent', 'Indent', 'Row', 'Tab'),
          key('row.outdent', 'Outdent', 'Row', 'Shift+Tab'),
          key('row.move-up', 'Move up', 'Row', 'Mod+Shift+ArrowUp'),
          key('row.move-down', 'Move down', 'Row', 'Mod+Shift+ArrowDown'),
          key('row.new-child', 'New child row', 'Row', 'Shift+Enter'),
          key('row.open', 'Open the row', 'Row', 'Mod+.'),
          key('row.expand', 'Expand', 'Row', 'Mod+ArrowDown'),
          key('row.collapse', 'Collapse', 'Row', 'Mod+ArrowUp'),
        ]
      : []
    return [
      ...row,
      key('text.bold', 'Bold', 'Text', 'Mod+B'),
      key('text.italic', 'Italic', 'Text', 'Mod+I'),
      key('text.underline', 'Underline', 'Text', 'Mod+U'),
      key('text.strike', 'Strikethrough', 'Text', 'Mod+Shift+X'),
      key('text.code', 'Inline code', 'Text', 'Mod+E'),
    ]
  })
}
