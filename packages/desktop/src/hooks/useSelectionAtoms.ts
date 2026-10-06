import { useEffect } from 'react'
import { markSelectionAtoms } from '../lib/selection-atoms.js'

/**
 * The chips and links a text selection covers take its band (design-system
 * D56), wherever the selection is: a row, a title, a value cell. Mounted
 * once, at the app's root.
 */
export function useSelectionAtoms(): void {
  useEffect(() => {
    const marked = new Set<HTMLElement>()
    const onSelection = () => {
      const selection = document.getSelection()
      // A caret moving through text covers nothing: the common case, kept cheap.
      if (marked.size === 0 && (selection === null || selection.isCollapsed)) return
      markSelectionAtoms(selection, marked)
    }
    document.addEventListener('selectionchange', onSelection)
    return () => {
      document.removeEventListener('selectionchange', onSelection)
      markSelectionAtoms(null, marked)
    }
  }, [])
}
