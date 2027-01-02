import type { ReactNode } from 'react'
import { pointerMoved } from '../../lib/pointer-moved.js'
import { Icon } from '../Icon.js'

export interface PickerItem {
  id: string
  /** Plain text, used when `content` is absent and for the accessible name. */
  label: string
  /** Richer row content (a breadcrumb, a count). Defaults to `label`. */
  content?: ReactNode
  /** Drawn subdued: an option nobody uses yet, a stale chip. */
  muted?: boolean
  /** Hover text, saying why an entry is muted. */
  title?: string
  /**
   * Found only as what was typed may have meant: a typo's neighbour, or a
   * word holding a typed one inside it (S5, docs/plans/s5-one-search.md,
   * The rule 5). Listed under a label after the rest, and never picked by
   * Enter alone: ↓ reaches it.
   */
  near?: boolean
}

/** One row of a picker's list. It is picked on the press, which keeps the caret in the field the list answers. */
export function PickerRow({
  id,
  item,
  index,
  active,
  selected = false,
  onActive,
  onPick,
}: {
  /** Its element's id, for a list that names its highlighted row (`aria-activedescendant`). */
  id?: string
  item: PickerItem
  index: number
  /** The highlighted row, which Enter picks. */
  active: boolean
  selected?: boolean
  onActive: () => void
  onPick: () => void
}) {
  return (
    <button
      type="button"
      role="option"
      id={id}
      data-picker-index={index}
      className={`picker-item${active ? ' is-active' : ''}${selected ? ' is-selected' : ''}${item.muted ? ' is-muted' : ''}`}
      title={item.title}
      aria-selected={selected}
      // The pointer highlights a row by moving over it. A row drawn under
      // a resting pointer gets a mouseenter and a synthetic move, and
      // must not take the highlight from the top match (#1846).
      onMouseMove={(e) => {
        if (pointerMoved(e)) onActive()
      }}
      onMouseDown={(e) => {
        // Keep focus in the search box, so a toggling picker can
        // take several picks in a row.
        e.preventDefault()
        onPick()
      }}
    >
      <span className="picker-item-content">{item.content ?? item.label}</span>
      {selected && <Icon name="checkmark" size={16} className="picker-item-check" />}
    </button>
  )
}
