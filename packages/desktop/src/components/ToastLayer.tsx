import { useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { currentToast, dismissToast, subscribeToast, TOAST_HOLD_MS } from '../lib/toast.js'

// The toast (design-system D103): at the bottom centre of the window, in the
// overlay floor's glass (D38). It rises 8px and fades in over `base`,
// holds for 3 s, and fades out over `slow`; a new one while it shows takes
// its text in place and holds again, fading back if it had begun to leave.
// Under reduced motion it fades, with no rise. It takes no pointer and no
// focus: it says, and asks nothing.

/** Past the fade out, in case its transition never ends (a hidden window). */
const LEAVE_FALLBACK_MS = 600

export function ToastLayer() {
  const toast = useSyncExternalStore(subscribeToast, currentToast)
  const [leaving, setLeaving] = useState(false)
  const id = toast?.id ?? null

  useEffect(() => {
    setLeaving(false)
    if (id === null) return
    const hold = window.setTimeout(() => setLeaving(true), TOAST_HOLD_MS)
    return () => window.clearTimeout(hold)
  }, [id])

  useEffect(() => {
    if (!leaving || id === null) return
    const gone = window.setTimeout(() => dismissToast(id), LEAVE_FALLBACK_MS)
    return () => window.clearTimeout(gone)
  }, [leaving, id])

  if (toast === null) return null
  return createPortal(
    <div
      className={`toast${leaving ? ' is-leaving' : ''}`}
      role="status"
      aria-live="polite"
      onTransitionEnd={(e) => {
        if (leaving && e.propertyName === 'opacity') dismissToast(toast.id)
      }}
    >
      {toast.text}
    </div>,
    document.body,
  )
}
