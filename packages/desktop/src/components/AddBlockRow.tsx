import { motion } from 'motion/react'
import { MOTION } from '../lib/motion.js'

interface AddBlockRowProps {
  onAdd: () => void | Promise<void>
}

// Affordance for "create a new block at the end of this list". Mirrors the
// outline-item-row layout so the + bullet sits in the same column as sibling
// bullets — clicking the row creates an empty block and focuses it.
// `layout="position"` matches BlockRowShell, so when a click inserts a
// block above it the "+" slides down with the sibling rows.
export function AddBlockRow({ onAdd }: AddBlockRowProps) {
  return (
    <motion.div
      className="outline-item"
      layout="position"
      transition={{ duration: MOTION.base, ease: MOTION.ease }}
    >
      <div
        className="outline-item-row outline-item-add-row"
        role="button"
        aria-label="Add block"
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
      </div>
    </motion.div>
  )
}
