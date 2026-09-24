import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

// The first modal confirmation in the app, and deliberately the only one.
//
// It exists because tag deletion is the first gesture that destroys data the
// user cannot see from where they are standing: deleting `#album` from the
// Tags page strips it from twelve blocks somewhere else. Everything else
// destructive in Aleph is either local and visible (a row you are looking at)
// or undoable without explanation.
//
// It paints through `.overlay-surface`, like every other floating panel —
// see `docs/plans/surface-consolidation.md`. The only thing this file's own
// CSS says is what makes it a DIALOG rather than a popover: centred, a
// backdrop, a width. The `surface-ratchet` test enforces that boundary.
//
// Deliberately not a general modal system. No stacking, no focus trap beyond
// the initial focus, no promise-returning `confirm()` helper. When a second
// caller turns up, that is the moment to decide what a dialog means here —
// not now, on the evidence of one.
export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  onConfirm,
  onCancel,
  destructive = false,
}: {
  title: string
  /** Sentences, not a string, so a caller can emphasise the counts. */
  body: ReactNode
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
  destructive?: boolean
}) {
  const confirmRef = useRef<HTMLButtonElement>(null)

  // Focus lands on Cancel's neighbour, not on Cancel: the user opened this by
  // asking to delete, so Enter should complete the gesture they started.
  // Escape and the backdrop both cancel, which are the two ways out everyone
  // already tries.
  useEffect(() => {
    confirmRef.current?.focus()
  }, [])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onCancel()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [onCancel])

  return createPortal(
    <div className="confirm-backdrop" onMouseDown={onCancel}>
      <div
        className="overlay-surface confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="confirm-title">{title}</div>
        <div className="confirm-body">{body}</div>
        <div className="confirm-actions">
          {/* The existing button primitive, both of them — this dialog has no
              opinion about what a button looks like. */}
          <button className="btn" onClick={onCancel}>Cancel</button>
          <button
            ref={confirmRef}
            className={destructive ? 'btn btn--danger' : 'btn btn--primary'}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
