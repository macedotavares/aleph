import type { ReactNode, Ref } from 'react'
import { useSelectionContext } from '../contexts/SelectionContext.js'

interface BlockRowShellProps {
  // 28px ellipsis/actions column. Pass `null` to render an empty column for
  // alignment with sibling rows that DO have actions. Omit to suppress the
  // column entirely (property-value rows, placeholders).
  actions?: ReactNode | null

  // The bullet column. Typically <BlockBullet/> or an ad-hoc toggle.
  bullet: ReactNode

  // Block content. contentEditable div, static HTML, or plain text.
  content: ReactNode

  // Tags, tag input, autocomplete popups — rendered inside .outline-item-row
  // after the content, so they flow into the row and wrap naturally.
  rowExtras?: ReactNode

  // Rendered inside .outline-item-children when !collapsed. If undefined or
  // null, no children container is rendered (no guide line).
  below?: ReactNode

  collapsed?: boolean

  // Ref on the .outline-item wrapper — used as an anchor by mention/tag
  // autocomplete popups positioned via the OutlinerContext.
  itemRef?: Ref<HTMLDivElement>

  // When provided, the row participates in marquee selection — it is stamped
  // with `data-row-block-id` (so the marquee hit-test can find it) and gains
  // the `is-selected` class when this block is in the selection set.
  blockId?: string

  // Stamped on the row so multi-selection actions (move up/down) can locate
  // the placement and its parent without a service round-trip per row.
  placementId?: string
  parentBlockId?: string

  // Property-value rows pass these so marquee Delete can remove the value
  // (via removePropertyValue) instead of trashing the underlying block —
  // value blocks are orphan and trashing them doesn't clear the field.
  propertyValueId?: string
  propertyId?: string

  // Escape hatches for caller-specific styling hooks.
  itemClassName?: string
  rowClassName?: string
}

// Canonical layout primitive for any "block row" in the UI.
// Owns the `.outline-item` / `.outline-item-row` / `.outline-item-children`
// structure so callers don't re-implement it (or drift from it).
export function BlockRowShell({
  actions,
  bullet,
  content,
  rowExtras,
  below,
  collapsed = false,
  itemRef,
  blockId,
  placementId,
  parentBlockId,
  propertyValueId,
  propertyId,
  itemClassName,
  rowClassName,
}: BlockRowShellProps) {
  const hasActionsColumn = actions !== undefined
  const showBelow = below != null && !collapsed
  const { isSelected } = useSelectionContext()
  const selected = blockId !== undefined && isSelected(blockId)

  const rowClasses = ['outline-item-row']
  if (rowClassName) rowClasses.push(rowClassName)
  if (selected) rowClasses.push('is-selected')

  return (
    <div
      ref={itemRef}
      className={itemClassName ? `outline-item ${itemClassName}` : 'outline-item'}
    >
      <div
        className={rowClasses.join(' ')}
        data-row-block-id={blockId}
        data-placement-id={placementId}
        data-parent-block-id={parentBlockId}
        data-property-value-id={propertyValueId}
        data-property-id={propertyId}
      >
        {hasActionsColumn && (
          <div className="outline-item-actions">{actions}</div>
        )}
        {bullet}
        {content}
        {rowExtras}
      </div>
      {showBelow && (
        <div className="outline-item-children">{below}</div>
      )}
    </div>
  )
}
