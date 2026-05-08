import type { MouseEvent } from 'react'

// Shared row-level remove button. One look, one behavior, used by
// property rows, search clause rows, schema rows, portal panels — any
// "remove this whole thing" affordance outside of micro-pill contexts
// (tag chips, value chips inside chips, etc., which keep their own
// inline × glyph because they're chip-internal).
//
// The button centers a Material Symbols "close" glyph in a 20×20
// square. External alignment (vertical centering in a row, hover-
// reveal opacity, etc.) is the parent's responsibility — the button
// just slots in.
interface RemoveButtonProps {
  onClick: (e: MouseEvent<HTMLButtonElement>) => void
  title?: string
  className?: string
}

export function RemoveButton({ onClick, title = 'Remove', className }: RemoveButtonProps) {
  return (
    <button
      type="button"
      className={`remove-button${className ? ' ' + className : ''}`}
      onClick={onClick}
      // Stop the mousedown so a parent's marquee / drag / focus-take
      // gestures don't kick in on click. The actual remove fires on
      // click, which still bubbles cleanly.
      onMouseDown={(e) => e.stopPropagation()}
      title={title}
      aria-label={title}
    >
      <span className="material-symbols-rounded" aria-hidden>close</span>
    </button>
  )
}
