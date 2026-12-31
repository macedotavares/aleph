import { useEffect, useRef, type MutableRefObject } from 'react'
import { onReplay, settleTextEdit } from '../services/history/index.js'
import { useHandOver } from './useHandOver.js'

interface PendingSave {
  /** Set while a typing save waits for its timer. */
  saveTimer: MutableRefObject<ReturnType<typeof setTimeout> | null>
  /** What the waiting save will write. */
  pendingSave: MutableRefObject<string | null>
  /** The editor's save; the one from the last render goes out. */
  save: (content: string) => Promise<unknown>
  /** The edit's end for a rename's labels (`useDeferredLabels`); the last render's. */
  settleLabels: () => void
}

/**
 * A pending save goes out on unmount, and the typing run with it, for the row
 * editor and the hoisted title. Leaving by the sidebar or Cmd+1/2/3 keeps the
 * focus where it is (its mousedown is prevented), so the editor never blurs:
 * cancelling the save here lost what was typed in the last 300 ms, from the
 * file too (TASKS.md, 2026-09-30). The edit ends with the editor. It goes the
 * same way when the window hands over what waits (`lib/hand-over.ts`), before a
 * quit, a close or another workspace.
 */
export function useSaveOnUnmount(blockId: string, { saveTimer, pendingSave, save, settleLabels }: PendingSave): void {
  const saveRef = useRef(save)
  saveRef.current = save
  const settleLabelsRef = useRef(settleLabels)
  settleLabelsRef.current = settleLabels
  const endEdit = (): Promise<unknown> | null => {
    let saved: Promise<unknown> | null = null
    if (saveTimer.current) {
      clearTimeout(saveTimer.current)
      saveTimer.current = null
      const content = pendingSave.current
      pendingSave.current = null
      if (content !== null) {
        saved = saveRef.current(content)
        settleTextEdit(blockId, content)
      }
    }
    settleLabelsRef.current()
    return saved
  }
  useHandOver(endEdit)
  // An undo or redo begins: the waiting save goes before its writes.
  useEffect(
    () =>
      onReplay(() => {
        if (!saveTimer.current) return
        clearTimeout(saveTimer.current)
        saveTimer.current = null
        const content = pendingSave.current
        pendingSave.current = null
        if (content !== null) void saveRef.current(content)
      }),
    [saveTimer, pendingSave],
  )
  useEffect(() => {
    return () => {
      void endEdit()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the unmount alone, with the block the editor mounted with; the refs are read then
  }, [])
}
