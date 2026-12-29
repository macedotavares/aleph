// The menu of a public node's row in Following (docs/plans/network.md, rule 23).

import type { ReactNode } from 'react'
import { PLACE_WORDS } from '../lib/network-words.js'
import { ContextMenu } from './ContextMenu.js'

interface PublicNodeMenuProps {
  at: { x: number; y: number }
  onClose: () => void
  onMoveTo: () => void
  /** Whether the node can't be placed yet: its name isn't read. */
  disabled?: boolean
  /** The list's own entries, after Move to…. */
  children?: ReactNode
}

/** A public node's row menu: Move to… puts it in the outline. */
export function PublicNodeMenu({ at, onClose, onMoveTo, disabled = false, children }: PublicNodeMenuProps) {
  return (
    <ContextMenu x={at.x} y={at.y} className="app-menu" onClose={onClose}>
      <div role="menu">
        <button
          type="button"
          role="menuitem"
          className="app-menu-item"
          disabled={disabled}
          onClick={() => {
            onClose()
            onMoveTo()
          }}
        >
          {PLACE_WORDS.menu}
        </button>
        {children}
      </div>
    </ContextMenu>
  )
}
