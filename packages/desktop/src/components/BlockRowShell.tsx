import type { ReactNode, Ref } from 'react'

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
  itemClassName,
  rowClassName,
}: BlockRowShellProps) {
  const hasActionsColumn = actions !== undefined
  const showBelow = below != null && !collapsed

  return (
    <div
      ref={itemRef}
      className={itemClassName ? `outline-item ${itemClassName}` : 'outline-item'}
    >
      <div className={rowClassName ? `outline-item-row ${rowClassName}` : 'outline-item-row'}>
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
