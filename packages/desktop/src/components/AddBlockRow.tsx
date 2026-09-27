import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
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

  // A click's wash stays where the pointer is. The + slides down past the
  // row it adds with a transform, and Chromium doesn't re-check hover under
  // a still pointer until the slide ends, so the wash rode down with the +,
  // or went out for a fifth of a second and came back on the new row. Now
  // the + keeps its wash until the new row is under the pointer, and in that
  // frame hands it over: the + lets the pointer through (`data-settling`)
  // and the new row paints the wash (`data-hover-held`, which mirrors
  // :hover). The held wash goes when real hover arrives, the pointer moves,
  // or after a second. Data attributes, set on the elements directly: the
  // handover has to land within one frame, and React leaves attributes it
  // doesn't render alone.
  //
  // `handoffRef` undoes a hand-off still in flight: the next click, or unmount.
  const handoffRef = useRef<(() => void) | null>(null)
  useEffect(() => () => handoffRef.current?.(), [])
  const handOffWash = useCallback((x: number, y: number) => {
    handoffRef.current?.()
    const self = rowRef.current
    if (!self) return
    let held: HTMLElement | null = null
    let raf = 0
    let settleTimer: ReturnType<typeof setTimeout> | null = null
    const started = performance.now()
    // The + steps aside for as long as its slide lasts (180ms), whatever the
    // pointer does: back under the pointer mid-slide, it would take the
    // hover again and carry it down.
    const stopSettling = () => {
      if (settleTimer) clearTimeout(settleTimer)
      settleTimer = null
      delete self.dataset.settling
    }
    // The new row is looked for as soon as the DOM changes, before the
    // frame paints, so the wash moves in the very frame the row appears.
    const observer = new MutationObserver(() => hold())
    const end = () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
      window.removeEventListener('pointermove', end, true)
      if (held) delete held.dataset.hoverHeld
      handoffRef.current = settleTimer ? stopSettling : null
    }
    const hold = () => {
      if (held !== null) return
      const under = document.elementsFromPoint(x, y)
        .map((el) => el.closest<HTMLElement>('.outline-item-row'))
        .find((r) => r !== null && r !== self && !r.classList.contains('outline-item-add-row'))
      if (!under) return
      held = under
      held.dataset.hoverHeld = ''
      self.dataset.settling = ''
      settleTimer = setTimeout(stopSettling, 400)
      observer.disconnect()
    }
    const step = () => {
      if (held === null) {
        hold()
      } else if (held.matches(':hover') || !held.isConnected) {
        end()
        return
      }
      if (performance.now() - started > 1000) {
        end()
        return
      }
      raf = requestAnimationFrame(step)
    }
    observer.observe(self.closest('.outliner') ?? document.body, { childList: true, subtree: true })
    window.addEventListener('pointermove', end, true)
    raf = requestAnimationFrame(step)
    handoffRef.current = end
  }, [])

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
      void onAdd()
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
    >
      <div
        ref={rowRef}
        className="outline-item-row outline-item-add-row"
        role="button"
        aria-label={label ?? 'Add block'}
        tabIndex={typable ? -1 : undefined}
        data-row-stop={typable && arrowStop ? '' : undefined}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.stopPropagation()
          handOffWash(e.clientX, e.clientY)
          void onAdd()
        }}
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
