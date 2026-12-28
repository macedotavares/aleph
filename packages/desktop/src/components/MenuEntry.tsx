import type { ReactNode } from 'react'
import { INK_MIDDLE, type LineIcon } from '../lib/line-icon.js'
import { Icon } from './Icon.js'

interface MenuEntryProps {
  /** Drawn before the label, in the column every entry's icon stands in. */
  icon: LineIcon
  /** The icon's filled drawing, for the second of two entries of one menu that do the same kind of thing. */
  filled?: boolean | undefined
  children: ReactNode
  onRun: () => void
  destructive?: boolean | undefined
  disabled?: boolean | undefined
  /** Its key, or the modifier a click takes, as the menu writes it. */
  shortcut?: string | undefined
}

/**
 * One entry of a right-click menu: its icon, its label and its key. Every
 * entry has an icon (backlog #2141), so the list is quick to scan; it is
 * hidden from a screen reader, which reads the label. The press never takes
 * the focus from the row the menu acts on.
 */
export function MenuEntry({ icon, filled = false, children, onRun, destructive = false, disabled = false, shortcut }: MenuEntryProps) {
  return (
    <button
      className={`block-context-menu-item${destructive ? ' destructive' : ''}`}
      disabled={disabled}
      onMouseDown={(e) => {
        e.preventDefault()
      }}
      onClick={onRun}
    >
      <span className="block-context-menu-icon" style={{ translate: `0 ${String((8 - (INK_MIDDLE[icon] ?? 8)) / 16)}em` }}>
        <Icon name={icon} size={16} filled={filled} />
      </span>
      <span className="block-context-menu-label">{children}</span>
      {shortcut !== undefined && <span className="block-context-menu-shortcut">{shortcut}</span>}
    </button>
  )
}
