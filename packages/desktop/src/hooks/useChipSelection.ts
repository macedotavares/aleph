import { useCallback, useRef } from 'react'
import type { ClipboardEvent as ReactClipboardEvent, KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react'
import { chipBesideCursor, serializeSelection, setCursorBesideChip } from '../lib/editor-dom.js'
import { isModKey } from '../lib/keys.js'

// An attachment chip selects the way a pill does (the user's notes,
// 2026-10-04): an arrow against it selects it whole — accent fill, caret
// hidden — the next arrow steps past, Backspace or Delete takes it in two
// steps, Enter is the click (an image toggles its figure, any other file
// opens), Escape and typing step out, and the click that expands a figure
// selects its chip too. A web link's pill selects the same way, its
// toolbar showing while it is selected (docs/plans/web-link-pill.md). The
// state is DOM-mirrored (`data-selected`) like the pill's, held per row
// here; a re-render that rebuilds the editor drops it, which is a deselect.
export function useChipSelection({
  divRef,
  onRemove,
  onActivate,
  onSelect,
  isChip,
}: {
  divRef: RefObject<HTMLElement | null>
  onRemove: (chip: HTMLElement) => void
  onActivate: (chip: HTMLElement) => void
  /** The chip now selected, or null once none is. */
  onSelect?: (chip: HTMLElement | null) => void
  /** What an arrow or Backspace beside the caret may select; the default is a file chip or a web link. */
  isChip?: ((node: HTMLElement) => boolean) | undefined
}) {
  const selectedRef = useRef<HTMLElement | null>(null)
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect

  const clearChipSelection = useCallback(() => {
    const chip = selectedRef.current
    selectedRef.current = null
    if (chip) {
      delete chip.dataset['selected']
      onSelectRef.current?.(null)
    }
  }, [])

  const selectChip = useCallback(
    (chip: HTMLElement) => {
      clearChipSelection()
      chip.dataset['selected'] = 'true'
      selectedRef.current = chip
      onSelectRef.current?.(chip)
    },
    [clearChipSelection],
  )

  /** The selected chip, when it is still on screen in this row's editor. */
  const current = useCallback((): HTMLElement | null => {
    const chip = selectedRef.current
    if (!chip) return null
    if (!chip.isConnected || !divRef.current?.contains(chip)) {
      selectedRef.current = null
      onSelectRef.current?.(null)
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
        // Enter acts on the chip, never on the row: falling through split
        // the row at the parked caret (the Inbox bug of 2026-10-04), with
        // the split point hidden while the chip is the selection.
        if (e.key === 'Enter') {
          e.preventDefault()
          onActivate(selected)
          return true
        }
        if (e.key === 'Backspace' || e.key === 'Delete') {
          e.preventDefault()
          clearChipSelection()
          onRemove(selected)
          return true
        }
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Escape') {
          e.preventDefault()
          clearChipSelection()
          setCursorBesideChip(selected, e.key === 'ArrowLeft' ? 'left' : 'right')
          return true
        }
        // Any other key steps out of the selection and means what it says.
        clearChipSelection()
        return false
      }

      if (e.key === 'ArrowRight' || e.key === 'Delete') {
        const chip = chipBesideCursor(el, 'right', isChip)
        if (chip) {
          e.preventDefault()
          selectChip(chip)
          return true
        }
      }
      if (e.key === 'ArrowLeft' || e.key === 'Backspace') {
        const chip = chipBesideCursor(el, 'left', isChip)
        if (chip) {
          e.preventDefault()
          selectChip(chip)
          return true
        }
      }
      return false
    },
    [divRef, current, clearChipSelection, selectChip, onRemove, onActivate, isChip],
  )

  /**
   * Copy and cut of a selected chip (your Inbox of 2026-11-13): the text
   * selection is collapsed while a chip is the selection, so the row's own
   * copy found nothing. The clipboard gets the chip's link as Org writes it,
   * which a paste brings back live (A3); a cut then takes the chip out, as
   * Backspace on it does. True when the chip took the event.
   */
  const handleChipClipboard = useCallback(
    (e: ReactClipboardEvent<HTMLDivElement>): boolean => {
      const el = divRef.current
      const chip = current()
      if (!el || !chip) return false
      const sel = window.getSelection()
      if (!sel) return false
      const kept = sel.rangeCount > 0 ? sel.getRangeAt(0).cloneRange() : null
      const whole = document.createRange()
      whole.selectNode(chip)
      sel.removeAllRanges()
      sel.addRange(whole)
      const text = serializeSelection(el)
      sel.removeAllRanges()
      if (kept) sel.addRange(kept)
      if (text === null) return false
      e.preventDefault()
      e.clipboardData.setData('text/plain', text)
      if (e.type === 'cut') {
        clearChipSelection()
        onRemove(chip)
      }
      return true
    },
    [divRef, current, clearChipSelection, onRemove],
  )

  return { handleChipKeyDown, handleChipClipboard, selectChip, clearChipSelection }
}
