import { useCallback, useEffect, useRef, useState } from 'react'
import type { Emphasis } from '@aleph/shared'
import { selectionStyles } from '../lib/editor-dom.js'
import { isModKey } from '../lib/keys.js'
import { hasTextSelection } from '../lib/text-commands.js'

export interface SelectionToolbarState {
  /** The editor holding the selection: a row's or a page title's. */
  editor: HTMLElement
  /** What all of the selection has, for the buttons that show on. */
  em: Emphasis[]
  code: boolean
}

const MODIFIERS = new Set(['Shift', 'Meta', 'Control', 'Alt', 'CapsLock', 'Fn'])

/**
 * When the selection toolbar shows (docs/plans/selection-toolbar.md): a
 * mouse press in an editor that takes formatting (`data-formats`), then its
 * release with a selection in that editor holding more than spaces: a drag,
 * a double-click, a triple-click. A selection made from the keyboard shows
 * none.
 *
 * It goes on a key without Cmd or Ctrl (the keyboard took over), a press
 * anywhere outside it, the selection collapsing or leaving the editor, the
 * editor losing the focus, and the window losing it. Escape takes it away
 * and keeps the selection. Cmd chords keep it: Cmd+B changes the text under
 * it, and the selection's change brings its buttons up to date.
 */
export function useSelectionToolbar(): { state: SelectionToolbarState | null; hide: () => void } {
  const [state, setState] = useState<SelectionToolbarState | null>(null)
  // Ahead of the render, so a selection changing in the same task (a drag
  // under way) reads what was just decided.
  const stateRef = useRef(state)
  const set = useCallback((next: SelectionToolbarState | null) => {
    stateRef.current = next
    setState(next)
  }, [])
  const hide = useCallback(() => {
    set(null)
  }, [set])

  useEffect(() => {
    // The editor a mouse press started in, until its release.
    let pressed: HTMLElement | null = null
    let frame = 0
    const editorOf = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>('[data-formats]') : null)
    const read = (editor: HTMLElement): SelectionToolbarState | null => {
      if (!editor.isConnected || document.activeElement !== editor || !hasTextSelection(editor)) return null
      const styles = selectionStyles(editor)
      return styles === null ? null : { editor, ...styles }
    }
    // A new state only when something it shows changed, so a selection
    // moving under the toolbar renders nothing but its place.
    const show = (next: SelectionToolbarState | null) => {
      const now = stateRef.current
      if (next !== null && now !== null && next.editor === now.editor && next.code === now.code && next.em.join() === now.em.join()) {
        window.dispatchEvent(new Event(SELECTION_MOVED_EVENT))
        return
      }
      set(next)
    }

    const onDown = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest('.floating-toolbar') !== null) return
      pressed = e.button === 0 ? editorOf(e.target) : null
      if (stateRef.current !== null) set(null)
    }
    const onUp = () => {
      const editor = pressed
      pressed = null
      if (editor === null) return
      // A frame on, a double- or triple-click's selection has settled.
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        show(read(editor))
      })
    }
    const onSelection = () => {
      const now = stateRef.current
      if (now !== null) show(read(now.editor))
    }
    const onKey = (e: KeyboardEvent) => {
      if (MODIFIERS.has(e.key)) return
      // A key before the release's frame has run: the keyboard took over,
      // and a selection it makes shows no toolbar. A late frame (a busy or
      // hidden window) read such a selection as the click's (backlog #1550).
      cancelAnimationFrame(frame)
      if (stateRef.current === null) return
      if (e.key === 'Escape') {
        // The selection stays; the next Escape leaves the row.
        e.preventDefault()
        e.stopPropagation()
        set(null)
        return
      }
      if (!isModKey(e)) set(null)
    }
    const onFocusOut = (e: FocusEvent) => {
      if (stateRef.current !== null && e.target === stateRef.current.editor) set(null)
    }
    const onWindowBlur = () => {
      if (stateRef.current !== null) set(null)
    }

    document.addEventListener('mousedown', onDown, true)
    document.addEventListener('mouseup', onUp, true)
    document.addEventListener('selectionchange', onSelection)
    document.addEventListener('focusout', onFocusOut, true)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('blur', onWindowBlur)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('mousedown', onDown, true)
      document.removeEventListener('mouseup', onUp, true)
      document.removeEventListener('selectionchange', onSelection)
      document.removeEventListener('focusout', onFocusOut, true)
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('blur', onWindowBlur)
    }
  }, [set])

  return { state, hide }
}

/** The selection moved under the toolbar, with nothing it shows changed: it moves with it. */
export const SELECTION_MOVED_EVENT = 'aleph:selection-moved'
