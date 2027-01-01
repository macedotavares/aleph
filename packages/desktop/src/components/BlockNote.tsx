import { useCallback, useEffect, useRef } from 'react'
import { useBlockNote } from '../hooks/useBlockNote.js'
import { isModKey } from '../lib/keys.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { setCursorAtEnd } from '../lib/editor-dom.js'
import { useSpellcheck } from '../lib/spellcheck.js'
import { takeInvitationPaste } from '../lib/invitation-paste.js'

// A block's note (O6, docs/plans/o6-block-notes.md): plain text under its
// row, smaller and subdued, shown whether the row is open or collapsed.
//
// One component for every surface that shows a block's note, mounted in the
// row's `note` slot by `OutlineItem` and under the hoisted title by
// `HoistTitle` (rule §10). A textarea: plain text that wraps, with caret
// movement and native Cmd+Z inside it; leaving it commits the editing run as
// one app undo step. A note typed here holds no line breaks: Enter makes a
// new row below, as at the end of the row's text, and a paste joins its
// lines. Body text written over several lines in Emacs keeps them.
//
// Arrows skip notes on the way between rows (D2). Inside a note they leave it
// at its edges: up from the first character to the row's text, down from the
// last to the next row.
interface BlockNoteProps {
  blockId: string
  /** The note as stored; '' for a note being added. */
  note: string
  /** Raised to put the caret in the note, at its end. 0 never focuses. */
  focusRequest: number
  /** Focus left with nothing written: the surface stops showing the note. */
  onEmptied: () => void
  /** Enter: a new row below, where the surface puts one. */
  onEnter?: (() => void) | undefined
  /** The editor took or lost focus (`useNoteSlot` keeps a note being typed). */
  onFocusChange?: (focused: boolean) => void
  variant?: 'row' | 'title'
  /** The note is only read, in a shared node, whose notes can't change yet: a key that would write in it does this. */
  refuse?: (() => void) | undefined
}

export function BlockNote({ blockId, note, focusRequest, onEmptied, onEnter, onFocusChange, variant = 'row', refuse }: BlockNoteProps) {
  const spellcheck = useSpellcheck()
  const ref = useRef<HTMLTextAreaElement>(null)
  const edit = useBlockNote(blockId)
  const ctx = useOutlinerContext()

  // Its height follows its lines by CSS (`field-sizing: content`). Set from
  // here, each note laid the page out again as it mounted, once a note: a
  // day of ten notes took 34 ms more to show (2026-11-11).

  // A change made elsewhere (undo, the same block rendered twice) reaches an
  // editor that isn't being typed into.
  useEffect(() => {
    const el = ref.current
    if (el && document.activeElement !== el && el.value !== note) el.value = note
  }, [note])

  useEffect(() => {
    if (focusRequest === 0) return
    const el = ref.current
    if (!el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }, [focusRequest])

  // Alt+Enter, Escape, ArrowUp at the start and Backspace in an empty note
  // all go back to the text the note belongs to: the row's editor (or its
  // pill), or the hoisted title, caret at the end.
  const onLeave = useCallback(() => {
    const owner = ref.current?.closest('.outline-item-row, .hoist-title-wrapper')
    const text = owner?.querySelector<HTMLElement>('[data-block-id]')
    if (!text) {
      // A calendar day's label is not editable: just step out of the note.
      ref.current?.blur()
      return
    }
    text.focus()
    if (text.isContentEditable) setCursorAtEnd(text)
  }, [])

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget
    if (refuse !== undefined && !isModKey(e) && (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete')) {
      e.preventDefault()
      refuse()
      return
    }
    const atStart = el.selectionStart === 0 && el.selectionEnd === 0
    const atEnd = el.selectionStart === el.value.length && el.selectionEnd === el.value.length
    if (e.key === 'Enter') {
      // Never a line break in a note.
      e.preventDefault()
      if (e.altKey) onLeave()
      else if (!e.shiftKey && !e.metaKey && !e.ctrlKey) onEnter?.()
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      onLeave()
      return
    }
    if (e.key === 'Backspace' && el.value === '') {
      e.preventDefault()
      onLeave()
      return
    }
    if (e.key === 'Tab') {
      // Tab structures rows; in a note it does nothing, and it must not take
      // focus somewhere else.
      e.preventDefault()
      return
    }
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    if (e.key === 'ArrowUp' && atStart) {
      e.preventDefault()
      onLeave()
      return
    }
    if (e.key === 'ArrowDown' && atEnd) {
      e.preventDefault()
      ctx.focusNext()
    }
  }, [onLeave, onEnter, ctx, refuse])

  return (
    <textarea
      spellCheck={spellcheck}
      ref={ref}
      className={`block-note block-note--${variant}`}
      data-note-for={blockId}
      defaultValue={note}
      readOnly={refuse !== undefined}
      placeholder="Add a note…"
      aria-label="Note"
      onFocus={() => {
        onFocusChange?.(true)
        edit.begin(note)
      }}
      onInput={(e) => { edit.change(e.currentTarget.value, e.nativeEvent) }}
      onBlur={(e) => {
        const empty = e.currentTarget.value.trim() === ''
        onFocusChange?.(false)
        void edit.end()
        if (empty) onEmptied()
      }}
      onKeyDown={handleKeyDown}
      onPaste={(e) => {
        // An invitation link opens the join and lands nowhere (#2303).
        const pasted = e.clipboardData.getData('text/plain')
        if (takeInvitationPaste(e) || !/[\r\n]/u.test(pasted)) return
        e.preventDefault()
        // insertText keeps the paste on the textarea's own undo stack.
        document.execCommand('insertText', false, pasted.replace(/\s*[\r\n]+\s*/gu, ' ').trim())
      }}
      // The row reacts to clicks (a pill row takes a side-click as a reify);
      // a click in the note is the note's.
      onMouseDown={(e) => { e.stopPropagation() }}
      onClick={(e) => { e.stopPropagation() }}
    />
  )
}
