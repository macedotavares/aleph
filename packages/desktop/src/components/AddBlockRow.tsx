import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { motion } from 'motion/react'
import { MOTION } from '../lib/motion.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'

interface AddBlockRowProps {
  onAdd: () => void | Promise<void>
  /**
   * Words beside the +, when a list has more than one place a row can go —
   * a tag page's "Add field" and "Add template content". Without one the
   * row is the bare + every other list ends with.
   */
  label?: string | undefined
  /**
   * Makes the row a keyboard stop: a printable key typed on it starts the
   * new row with that character, Enter or Space adds an empty one, and ↑/↓
   * move on. For a list whose + row can be where the caret lands — an empty
   * value field, after its last value was removed.
   */
  onType?: ((char: string) => void) | undefined
  /** Take focus on mount. Only meaningful with `onType`. */
  focusOnMount?: boolean | undefined
  /**
   * Makes the row one of the rows the arrow keys visit (`OutlinerContext`'s
   * FOCUSABLE), so ↑/↓ from a neighbour land on it. For the + of an empty
   * outline, which is the only place under a childless title to go. Only
   * meaningful with `onType`.
   */
  arrowStop?: boolean | undefined
  /**
   * Lets the caret be sent here: the row registers under this key with
   * `OutlinerContext`, the way an editor registers under its block id, and
   * `requestFocus(focusKey)` lands on it, now or once it mounts. The
   * required-field prompt sends it to an empty field (Stage 6). Only
   * meaningful with `onType`.
   */
  focusKey?: string | undefined
  /**
   * The block whose row Escape returns to, while the caret sits here because
   * it was sent through `focusKey`. Once the row loses focus, Escape does
   * nothing here again.
   */
  escapeTo?: string | undefined
  /**
   * Faint words after the caret position, standing in for what the row
   * would hold: an empty value cell shows its property's note here, the way
   * Tana shows a field's description. One line, cut short with an ellipsis.
   */
  placeholder?: string | undefined
}

// Affordance for "create a new block at the end of this list". Mirrors the
// outline-item-row layout so the + bullet sits in the same column as sibling
// bullets — clicking the row creates an empty block and focuses it.
// `layout="position"` matches BlockRowShell, so when a click inserts a
// block above it the "+" slides down with the sibling rows.
export function AddBlockRow({ onAdd, label, onType, focusOnMount, arrowStop, focusKey, escapeTo, placeholder }: AddBlockRowProps) {
  const ctx = useOutlinerContext()
  const rowRef = useRef<HTMLDivElement>(null)
  const typable = onType !== undefined
  // True while the caret sits here because it was sent through `focusKey`.
  const sentRef = useRef(false)

  // From a click until this row has slid down past the row it added. The
  // slide is a transform, and hit-testing follows transforms, so the row
  // stayed under the pointer, hovered, and carried its wash down with it;
  // the new row only lit up once the slide ended. While settling the row
  // lets the pointer through to the new row and shows no wash. Ended by the
  // slide finishing, or by the timer if nothing slides.
  const [settling, setSettling] = useState(false)
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const endSettling = useCallback(() => {
    if (settleTimer.current) clearTimeout(settleTimer.current)
    settleTimer.current = null
    setSettling(false)
  }, [])
  useEffect(() => () => { if (settleTimer.current) clearTimeout(settleTimer.current) }, [])
  const add = useCallback(() => {
    setSettling(true)
    if (settleTimer.current) clearTimeout(settleTimer.current)
    settleTimer.current = setTimeout(endSettling, 600)
    void onAdd()
  }, [onAdd, endSettling])

  useEffect(() => {
    if (!typable || focusKey === undefined) return
    ctx.registerBlock(focusKey, () => {
      sentRef.current = true
      rowRef.current?.focus()
    })
    return () => ctx.unregisterBlock(focusKey)
  }, [typable, focusKey, ctx])

  // A layout effect, so focus lands in the same commit that removed the row
  // which had it — before the focus keeper sees the body holding focus and
  // restores it to the row above.
  useLayoutEffect(() => {
    if (typable && focusOnMount) rowRef.current?.focus()
    // Mount only: a later prop change must not pull focus back here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!onType) return
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      add()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      ctx.focusPrev()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      ctx.focusNext()
    } else if (e.key === 'Escape') {
      if (sentRef.current && escapeTo !== undefined && rowRef.current) {
        e.preventDefault()
        ctx.focusRowBefore(escapeTo, rowRef.current)
      }
    } else if (e.key.length === 1) {
      e.preventDefault()
      onType(e.key)
    }
  }

  return (
    <motion.div
      className="outline-item"
      layout="position"
      transition={{ duration: MOTION.base, ease: MOTION.ease }}
      onLayoutAnimationComplete={endSettling}
    >
      <div
        ref={rowRef}
        className={`outline-item-row outline-item-add-row${settling ? ' is-settling' : ''}`}
        role="button"
        aria-label={label ?? 'Add block'}
        tabIndex={typable ? -1 : undefined}
        data-row-stop={typable && arrowStop ? '' : undefined}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => { e.stopPropagation(); add() }}
        onKeyDown={typable ? handleKeyDown : undefined}
        onBlur={() => { sentRef.current = false }}
      >
        <span className="outline-item-toggle outline-item-add-toggle">
          <span className="outline-item-bullet outline-item-add-bullet">
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <path
                d="M5 1.5 V 8.5 M 1.5 5 H 8.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                fill="none"
              />
            </svg>
          </span>
        </span>
        {label !== undefined && <span className="outline-item-add-label">{label}</span>}
        {typable && (
          <span className="outline-item-add-caret-slot" aria-hidden="true">
            <span className="pill-caret" />
          </span>
        )}
        {placeholder !== undefined && (
          <span className="outline-item-add-label outline-item-add-placeholder">{placeholder}</span>
        )}
      </div>
    </motion.div>
  )
}
