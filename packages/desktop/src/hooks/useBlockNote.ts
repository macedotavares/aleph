import { makeDrawn } from '../services/drawn-edits.js'
import { drawnEntry } from '../lib/drawn-rows.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useHandOver } from './useHandOver.js'
import { rawLocalDataService } from '../services/local-data-service.js'
import { beginNoteEdit, flushTextEdit, onReplay, storedTextOf, updateNoteEdit } from '../services/history/index.js'

/**
 * Saving a block's note while it is edited (O6, docs/plans/o6-block-notes.md).
 *
 * Keystrokes save through the raw service after a short pause, the way a
 * row's text does, and the note run in the history coalescer turns the whole
 * editing session into one undo step, committed when the note loses focus.
 */
export function useBlockNote(blockId: string) {
  const { bump } = useDataVersion()
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pending = useRef<string | null>(null)

  const persist = useCallback(async (note: string): Promise<string> => {
    // A row its day draws from no block: its copy first (`drawn-edits.ts`).
    if (drawnEntry(blockId) !== undefined) await makeDrawn([blockId])
    const stored = await rawLocalDataService.setBlockNote(blockId, note)
    bump()
    return stored
  }, [blockId, bump])

  const flush = useCallback(async (): Promise<string | null> => {
    if (timer.current) {
      clearTimeout(timer.current)
      timer.current = null
    }
    const note = pending.current
    pending.current = null
    return note === null ? null : persist(note)
  }, [persist])

  // A note left mid-edit by an unmount still gets saved.
  useEffect(() => () => { void flush() }, [flush])
  useHandOver(() => (timer.current === null ? null : flush()))
  // An undo or redo begins: the waiting save goes before its writes.
  useEffect(() => onReplay(() => { void flush() }), [flush])

  /** The note took focus: open its run from the note as it stands. */
  const begin = useCallback((stored: string) => { beginNoteEdit(blockId, stored) }, [blockId])

  /** A keystroke: follow it in the run, save after a pause. A note `stored` already (an undo's) saves nothing. */
  const change = useCallback((note: string, event: Event) => {
    updateNoteEdit(blockId, note)
    if (timer.current) clearTimeout(timer.current)
    if (note === storedTextOf(event)) {
      timer.current = null
      pending.current = null
      return
    }
    pending.current = note
    timer.current = setTimeout(() => { void flush() }, 300)
  }, [blockId, flush])

  /** The note lost focus: save now, and commit the run as one step. */
  const end = useCallback(async () => {
    const stored = await flush()
    // The run ends on the note as stored, trimmed the way the file holds it,
    // so a trailing space typed and left behind is not an undo step.
    if (stored !== null) updateNoteEdit(blockId, stored)
    flushTextEdit()
    // Leaving the note cuts a version of the history, as leaving a row does.
    void rawLocalDataService.historyCut().catch((e: unknown) => { console.error('[history] cutting a version failed', e) })
  }, [blockId, flush])

  return { begin, change, end }
}

/**
 * When a surface shows a block's note (O6): while it holds text, or while
 * one opened by Alt+Enter or the menu is being written. A note that becomes
 * empty while its editor is not focused (an undo, another rendering) closes;
 * one emptied by typing stays until focus leaves it. The row and the hoisted
 * title share this, so the two behave alike. `refuse` is what opening one
 * does in a shared node, whose notes can't change yet.
 */
export function useNoteSlot(note: string, enabled: boolean, refuse?: () => void) {
  const [open, setOpen] = useState(false)
  const [focusRequest, setFocusRequest] = useState(0)
  const focused = useRef(false)

  // A note that closes drops its focus request: shown again later (a redo
  // bringing its text back), its editor would otherwise take the caret.
  const close = useCallback(() => {
    setOpen(false)
    setFocusRequest(0)
  }, [])

  useEffect(() => {
    if (note === '' && !focused.current) close()
  }, [note, close])

  const openNote = useCallback(() => {
    if (!enabled) return
    if (refuse !== undefined) {
      refuse()
      return
    }
    setOpen(true)
    setFocusRequest((n) => n + 1)
  }, [enabled, refuse])

  const onFocusChange = useCallback((isFocused: boolean) => {
    focused.current = isFocused
  }, [])

  const onEmptied = close

  return { show: enabled && (note !== '' || open), openNote, focusRequest, onFocusChange, onEmptied }
}
