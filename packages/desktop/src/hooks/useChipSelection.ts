import { useCallback, useRef } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react'
import { chipBesideCursor, chipEdgeOffsets, setCursorAt } from '../lib/editor-dom.js'
import { isModKey } from '../lib/keys.js'

// An attachment chip selects the way a pill does (the user's notes,
// 2026-10-04): an arrow against it selects it whole — accent fill, caret
// hidden — the next arrow steps past, Backspace or Delete takes it in two
// steps, Escape and typing step out, and the click that expands a figure
// selects its chip too. The state is DOM-mirrored (`data-selected`) like
// the pill's, held per row here; a re-render that rebuilds the editor
// drops it, which is a deselect.
export function useChipSelection({
  divRef,
  onRemove,
}: {
  divRef: RefObject<HTMLElement | null>
  onRemove: (path: string) => void
}) {
  const selectedRef = useRef<HTMLElement | null>(null)

  const clearChipSelection = useCallback(() => {
    const chip = selectedRef.current
    selectedRef.current = null
    if (chip) delete chip.dataset['selected']
  }, [])

  const selectChip = useCallback(
    (chip: HTMLElement) => {
      clearChipSelection()
      chip.dataset['selected'] = 'true'
      selectedRef.current = chip
    },
    [clearChipSelection],
  )

  /** The selected chip, when it is still on screen in this row's editor. */
  const current = useCallback((): HTMLElement | null => {
    const chip = selectedRef.current
    if (!chip) return null
    if (!chip.isConnected || !divRef.current?.contains(chip)) {
      selectedRef.current = null
      return null
    }
    return chip
  }, [divRef])

  /** True when the key was the chip's; the editor's handler never sees it. */
  const handleChipKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>): boolean => {
      const el = divRef.current
      if (!el) return false
      if (isModKey(e) || e.altKey || e.shiftKey) return false

      const selected = current()
      if (selected) {
        if (e.key === 'Backspace' || e.key === 'Delete') {
          e.preventDefault()
          const path = selected.dataset['filePath']
          clearChipSelection()
          if (path) onRemove(path)
          return true
        }
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Escape') {
          e.preventDefault()
          const edges = chipEdgeOffsets(el, selected)
          clearChipSelection()
          if (edges) setCursorAt(el, e.key === 'ArrowLeft' ? edges.start : edges.end)
          return true
        }
        // Any other key steps out of the selection and means what it says.
        clearChipSelection()
        return false
      }

      if (e.key === 'ArrowRight' || e.key === 'Delete') {
        const chip = chipBesideCursor(el, 'right')
        if (chip) {
          e.preventDefault()
          selectChip(chip)
          return true
        }
      }
      if (e.key === 'ArrowLeft' || e.key === 'Backspace') {
        const chip = chipBesideCursor(el, 'left')
        if (chip) {
          e.preventDefault()
          selectChip(chip)
          return true
        }
      }
      return false
    },
    [divRef, current, clearChipSelection, selectChip, onRemove],
  )

  return { handleChipKeyDown, selectChip, clearChipSelection }
}
