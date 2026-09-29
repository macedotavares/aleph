import { useCallback } from 'react'
import type { ReferenceEntry, BlockWithPlacement } from '@aleph/shared'
import { ANCHOR_LABELS, LIBRARY_BLOCK_ID, DAYS_BLOCK_ID, PROPERTIES_BLOCK_ID } from '@aleph/shared'
import { contentToPlainText } from '../lib/render-links.js'
import { dayContextFromAncestors, formatDayNodeLabel } from '../lib/calendar.js'
import { OutlineItem } from './OutlineItem.js'
import { listingRow } from '../lib/decoration.js'
import { Icon } from './Icon.js'

// The anchors' names, one map for the app (`@aleph/shared`).
const ROOT_LABELS = ANCHOR_LABELS

interface ListedBlockEntryProps {
  entry: ReferenceEntry
  siblings: ReferenceEntry[]
  selfIndex: number
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  onNavigateAbsolute: (blockId: string, fullPath: string[]) => void
  // Only set in the "Unlinked mentions" subsection — when present, renders
  // a small "Link this" affordance that converts the text mention in the
  // entry's source block into a real org link.
  onLinkMention?: ((sourceBlockId: string) => void) | undefined
  // Tag-view rows are pre-deduped to canonical placements, so the breadcrumb
  // is redundant noise there. Default true preserves backlink-listing UX.
  showBreadcrumb?: boolean
}

// Renders a block as it appears in a "listing" context (tag pages, backlinks):
// the block's absolute path as a breadcrumb above, then a full OutlineItem
// so the block remains editable with the same keyboard affordances as the
// main outliner.
export function ListedBlockEntry({
  entry,
  siblings,
  selfIndex,
  onHoist,
  onNavigateAbsolute,
  onLinkMention,
  showBreadcrumb = true,
}: ListedBlockEntryProps) {
  const parentBlockId = entry.placement.parentId ?? ''
  const ancestorIds = entry.ancestors.map((a) => a.blockId)

  const handleBreadcrumbClick = useCallback(
    (index: number) => {
      const target = entry.ancestors[index]
      if (!target) return
      const path = entry.ancestors.slice(0, index).map((a) => a.blockId)
      onNavigateAbsolute(target.blockId, path)
    },
    [entry.ancestors, onNavigateAbsolute],
  )

  // OutlineItem invokes onHoist with `ancestorIds` it expects to be
  // relative to the current hoist (the outliner concatenates them onto
  // hoistStack). Reference entries already carry an absolute path, so
  // route the call through the `fullPath` channel instead — otherwise
  // the hoist stack double-counts the shared prefix.
  const handleHoist = useCallback(
    (blockId: string, _relativeAncestors: string[], fullPath?: string[]) => {
      onHoist(blockId, [], fullPath ?? _relativeAncestors)
    },
    [onHoist],
  )

  // OutlineItem expects BlockWithPlacement[]; ReferenceEntry extends that
  // shape, so we can narrow for the siblings prop without copying.
  const siblingItems: BlockWithPlacement[] = siblings

  // If the entry block is itself a day node (parent chain is Calendar > year >
  // month), surface the human-readable "Friday, 1 May" form by passing the
  // calendar context — OutlineItem renders that as the display label.
  const entryDayContext = dayContextFromAncestors(entry.ancestors)
  const entryIsDayNode =
    entryDayContext != null && /^\d+$/.test(entry.block.content.trim())
  const entryCalendarMeta = entryIsDayNode ? entryDayContext : null

  return (
    <div className="references-entry">
      {showBreadcrumb && entry.ancestors.length > 0 && (
        <nav className="references-entry-breadcrumb">
          {entry.ancestors.map((ancestor, i) => {
            const dayLabel = formatDayNodeLabel(
              ancestor.content,
              entry.ancestors.slice(0, i),
            )
            const label = ROOT_LABELS[ancestor.blockId]
              ?? dayLabel
              ?? contentToPlainText(ancestor.content || '…')
            const truncated = label.length > 30 ? label.slice(0, 30) + '…' : label
            return (
              <span key={ancestor.blockId} className="breadcrumb-segment">
                <button
                  className="references-entry-breadcrumb-crumb"
                  onClick={() => handleBreadcrumbClick(i)}
                  title={label}
                >
                  {truncated}
                </button>
                <span className="references-entry-breadcrumb-sep"><Icon name="chevron_right" size={12} /></span>
              </span>
            )
          })}
        </nav>
      )}
      <div className="references-entry-row">
        <OutlineItem
          item={entry}
          parentBlockId={parentBlockId}
          grandparentBlockId={null}
          siblings={siblingItems}
          selfIndex={selfIndex}
          ancestorIds={ancestorIds}
          onHoist={handleHoist}
          calendarMeta={entryCalendarMeta}
          disableMorph
          // `editors: true`. The comment that stood here claimed a listing
          // entry "shows the row and nothing beneath it" — that was simply
          // false. `OutlineItem` fetches children through `useChildren` and
          // renders them under `hasChildren && !collapsed`, independent of
          // `editors`, and this surface passes `rowExtrasAppend` rather than
          // `belowSlotAppend`, so the chevron is live and the row expands.
          //
          // So a property definition listed in any references subsection
          // ("Mentioned in", "Tagged with this", "Used by tags", …) showed
          // its `Options` container and hid its settings rows — the same
          // half-a-subtree the properties pane was showing.
          decorationOverrides={listingRow({ editors: true })}
          rowExtrasAppend={onLinkMention ? (
            <button
              className="references-entry-link-button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onLinkMention(entry.block.id)}
              title="Convert this text mention into a real link"
            >
              Link this
            </button>
          ) : undefined}
        />
      </div>
    </div>
  )
}
