// Where a step of typing ends, besides blur and the keys that act on the row:
// a caret moved by a click or an arrow key, and a switch between typing in
// and deleting, as in a Mac text field (the user's answer, 2026-10-05;
// `breakTextEdit`, `noteTextEditInput`). A row's editor and the hoisted title
// both listen through here.

import { useEffect, useRef, type RefObject } from 'react'
import { breakTextEdit, noteTextEditInput } from '../services/history/index.js'

const ARROWS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])

/**
 * `navigatingMenu` says when the arrows move through a menu open on the
 * editor (a mention, a tag), where they move no caret.
 */
export function useTypingStepBreaks(
  editorRef: RefObject<HTMLElement | null>,
  blockId: string,
  navigatingMenu: () => boolean,
): void {
  const menuRef = useRef(navigatingMenu)
  menuRef.current = navigatingMenu
  useEffect(() => {
    const el = editorRef.current
    if (!el) return
    const onBeforeInput = (e: Event) => noteTextEditInput(blockId, (e as InputEvent).inputType)
    const onKeyDown = (e: KeyboardEvent) => {
      if (ARROWS.has(e.key) && !e.isComposing && !menuRef.current()) breakTextEdit(blockId)
    }
    // A click that focuses the editor starts a run of its own; one inside it,
    // with the focus there already, moves the caret.
    const onMouseDown = () => {
      if (document.activeElement === el) breakTextEdit(blockId)
    }
    el.addEventListener('beforeinput', onBeforeInput)
    el.addEventListener('keydown', onKeyDown)
    el.addEventListener('mousedown', onMouseDown)
    return () => {
      el.removeEventListener('beforeinput', onBeforeInput)
      el.removeEventListener('keydown', onKeyDown)
      el.removeEventListener('mousedown', onMouseDown)
    }
  }, [editorRef, blockId])
}
