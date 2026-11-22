import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { formatKeys } from '../lib/actions.js'
import { eventMatches } from '../lib/keymap.js'
import { currentToast, dismissToast, subscribeToast, TOAST_HOLD_MS, type ToastAction } from '../lib/toast.js'
import { ContextMenu } from './ContextMenu.js'
import { SuggestionRow } from './SuggestionRow.js'
import { Button } from './buttons/Button.js'

// The toast (design-system D103): at the bottom centre of the window, in the
// overlay floor's glass (D38). It rises 8px and fades in over `base`,
// holds for 3 s, and fades out over `slow`; a new one while it shows takes
// its text in place and holds again, fading back if it had begun to leave.
// Under reduced motion it fades, with no rise. It takes no focus.
//
// A toast with actions asks (the expansion guard, 2026-10-20): it holds
// until it's answered and takes the pointer for its buttons. A press of an
// action's button or keys runs it; any other key, or a press elsewhere,
// sends the toast away and does what it always does. The buttons keep the
// caret where it was, so the keys still reach the row it's in.
//
// A status (a large write of your own, `LongWriteGate`, 2026-11-22) holds
// while its work goes on, its text changing in place with no motion, and
// fades out over `slow` once the work ends.

/** Past the fade out, in case its transition never ends (a hidden window). */
const LEAVE_FALLBACK_MS = 600

/** Keys that are only a modifier: held on the way to a chord, they answer nothing. */
const MODIFIERS = new Set(['Meta', 'Control', 'Alt', 'Shift', 'CapsLock', 'Fn'])

export function ToastLayer() {
  const toast = useSyncExternalStore(subscribeToast, currentToast)
  const [leaving, setLeaving] = useState(false)
  // An action's list, open (a reload's places): the toast stays while it is.
  const [listOf, setListOf] = useState<ToastAction | null>(null)
  const listAnchor = useRef<HTMLButtonElement | null>(null)
  const id = toast?.id ?? null
  const asks = toast !== null && toast.actions.length > 0
  const status = toast?.status ?? null

  useEffect(() => {
    setListOf(null)
    // A status whose work ended leaves now; one still holding stays.
    setLeaving(status === 'ended')
    if (id === null || asks || status !== null) return
    const hold = window.setTimeout(() => setLeaving(true), TOAST_HOLD_MS)
    return () => window.clearTimeout(hold)
  }, [id, asks, status])

  useEffect(() => {
    if (!leaving || id === null) return
    const gone = window.setTimeout(() => dismissToast(id), LEAVE_FALLBACK_MS)
    return () => window.clearTimeout(gone)
  }, [leaving, id])

  // What answers a toast that asks. At the window, ahead of the rows: an
  // action's keys are the toast's while it shows, and run nothing else.
  useEffect(() => {
    if (toast === null || toast.actions.length === 0 || leaving) return
    const onKey = (e: KeyboardEvent) => {
      if (MODIFIERS.has(e.key)) return
      const action = toast.actions.find((a) => a.keys !== undefined && eventMatches(a.keys, e))
      if (action === undefined) {
        setLeaving(true)
        return
      }
      e.preventDefault()
      e.stopPropagation()
      answer(action)
    }
    const onPress = (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest('.toast, .toast-menu') !== null) return
      setLeaving(true)
    }
    const answer = (action: ToastAction) => {
      setLeaving(true)
      action.run()
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onPress, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', onPress, true)
    }
  }, [toast, leaving])

  if (toast === null) return null
  return createPortal(
    <div
      className={`toast${asks ? ' toast--asks' : ''}${status !== null ? ' toast--status' : ''}${leaving ? ' is-leaving' : ''}`}
      role="status"
      aria-live="polite"
      onTransitionEnd={(e) => {
        if (leaving && e.propertyName === 'opacity' && e.target === e.currentTarget) dismissToast(toast.id)
      }}
    >
      {asks ? <span className="toast-text">{toast.text}</span> : toast.text}
      {toast.actions.map((action) => (
        <Button
          variant="ghost"
          key={action.label}
          ref={action.menu !== undefined ? listAnchor : undefined}
          className="toast-action"
          tabIndex={-1}
          aria-haspopup={action.menu !== undefined ? 'menu' : undefined}
          aria-expanded={action.menu !== undefined ? listOf === action : undefined}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (leaving) return
            if (action.menu !== undefined) {
              setListOf((open) => (open === action ? null : action))
              return
            }
            setLeaving(true)
            action.run()
          }}
        >
          {action.label}
          {action.keys !== undefined && <kbd className="toast-action-keys">{formatKeys(action.keys)}</kbd>}
        </Button>
      ))}
      {listOf?.menu !== undefined && !leaving && (
        <ContextMenu onClose={() => setListOf(null)} anchorRef={listAnchor} placement="top" className="app-menu toast-menu">
          <div role="menu">
            {listOf.menu.map((entry) => (
              <button
                key={entry.key}
                type="button"
                role="menuitem"
                className="app-menu-item toast-menu-item"
                onClick={() => {
                  setListOf(null)
                  setLeaving(true)
                  entry.run()
                }}
              >
                <SuggestionRow title={entry.title} aside={entry.aside} ancestors={entry.ancestors} />
              </button>
            ))}
          </div>
        </ContextMenu>
      )}
    </div>,
    document.body,
  )
}
