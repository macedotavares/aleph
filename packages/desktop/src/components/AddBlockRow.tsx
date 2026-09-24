import { motion } from 'motion/react'
import { MOTION } from '../lib/motion.js'

interface AddBlockRowProps {
  onAdd: () => void | Promise<void>
  /**
   * Words beside the +, when a list has more than one place a row can go —
   * a tag page's "Add field" and "Add template content". Without one the
   * row is the bare + every other list ends with.
   */
  label?: string | undefined
}

// Affordance for "create a new block at the end of this list". Mirrors the
// outline-item-row layout so the + bullet sits in the same column as sibling
// bullets — clicking the row creates an empty block and focuses it.
// `layout="position"` matches BlockRowShell, so when a click inserts a
// block above it the "+" slides down with the sibling rows.
export function AddBlockRow({ onAdd, label }: AddBlockRowProps) {
  return (
    <motion.div
      className="outline-item"
      layout="position"
      transition={{ duration: MOTION.base, ease: MOTION.ease }}
    >
      <div
        className="outline-item-row outline-item-add-row"
        role="button"
        aria-label={label ?? 'Add block'}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => { e.stopPropagation(); void onAdd() }}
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
      </div>
    </motion.div>
  )
}
