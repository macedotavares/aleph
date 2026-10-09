import { useCallback, useEffect, useRef, useState } from 'react'
import type { CaptureRow } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { captureDone, captureMouse, captureReady, captureRow, onCaptureBegin, onCloseTab } from '../lib/ipc.js'

/**
 * Quick capture (W2, docs/plans/tabs-and-windows.md): the capture window's
 * one row, from the key that opens the window to the moment it goes.
 *
 * A capture begins when the main process says so, or when this window comes
 * up with one waiting; it makes the row at the end of today's day node. It
 * ends on Enter, Escape or Cmd+W: the row's last typing is saved by its blur
 * before the end is asked for, since the main process takes calls in order,
 * and a row left blank goes.
 */
export function useQuickCapture(): {
  capture: CaptureRow | null
  finish: () => Promise<void>
  remove: () => Promise<void>
} {
  const [capture, setCapture] = useState<CaptureRow | null>(null)
  const captureRef = useRef(capture)
  captureRef.current = capture
  const busy = useRef(false)
  /** Clicks at the pointer go through to the app below. */
  const through = useRef(false)

  const begin = useCallback(async () => {
    if (busy.current || captureRef.current !== null) return
    busy.current = true
    try {
      const row = await localDataService.startCapture()
      void captureRow(row.item.block.id)
      through.current = false
      void captureMouse(false)
      setCapture(row)
    } finally {
      busy.current = false
    }
  }, [])

  const close = useCallback(async (end: (id: string) => Promise<unknown>) => {
    const open = captureRef.current
    if (open === null || busy.current) return
    busy.current = true
    try {
      const active = document.activeElement
      if (active instanceof HTMLElement) active.blur()
      await end(open.item.block.id)
    } finally {
      captureRef.current = null
      setCapture(null)
      busy.current = false
      await captureDone()
    }
  }, [])

  const finish = useCallback(() => close((id) => localDataService.endCapture(id)), [close])
  const remove = useCallback(() => close((id) => localDataService.trashBlock(id)), [close])

  useEffect(() => {
    const offBegin = onCaptureBegin(() => void begin())
    const offClose = onCloseTab(() => void finish())
    void captureReady().then((waiting) => {
      if (waiting) void begin()
    })
    // Escape with no editor focused. An editor's is its own: the row's ends
    // the capture (its gestures), a menu's closes the menu, the note's goes
    // back to the row.
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
      if (e.target instanceof Element && e.target.closest('[contenteditable="true"], input, textarea') !== null) return
      e.preventDefault()
      void finish()
    }
    // Over the clear part of the window, clicks go through to the app below.
    function onMouseMove(e: MouseEvent) {
      const t = e.target
      const clear = t === document.documentElement || t === document.body || (t instanceof Element && t.matches('#root, .capture-root'))
      if (clear === through.current) return
      through.current = clear
      void captureMouse(clear)
    }
    window.addEventListener('keydown', onKeyDown)
    document.addEventListener('mousemove', onMouseMove)
    return () => {
      offBegin()
      offClose()
      window.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('mousemove', onMouseMove)
    }
  }, [begin, finish])

  return { capture, finish, remove }
}
