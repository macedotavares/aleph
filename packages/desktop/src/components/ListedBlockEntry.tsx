import { memo, type ReactNode } from 'react'
import type { ReferenceEntry, BlockWithPlacement } from '@aleph/shared'
import { OutlineItem } from './OutlineItem.js'
import { listingRow } from '../lib/decoration.js'
import { EntryPath } from './Crumbs.js'
import { useEntryNavigation } from '../hooks/useEntryNavigation.js'
import { samePlaces } from '../lib/keep-rows.js'
import { Button } from './buttons/Button.js'

/** A button an entry carries on the line over its row, acting on the entry's block. */
export interface EntryAction {
  label: string
  title: string
  run: (blockId: string) => void
}

interface ListedBlockEntryProps {
  entry: ReferenceEntry
  siblings: ReferenceEntry[]
  selfIndex: number
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  onNavigateAbsolute: (blockId: string, fullPath: string[]) => void
  // A small button over the row: "Link this" in Unlinked mentions, which
  // converts the text mention in the entry's block into a real org link;
  // "Link" in Related, which copies a link to it (RB1).
  action?: EntryAction | undefined
  // Words over the row that say why it is listed: the weekly review's "on 5 days".
  note?: string | undefined
  // A line over the row in its path's place: whose a node in Network is.
  about?: ReactNode
  // Buttons at the end of the line over the row, never beside its text: Share… in Network.
  end?: ReactNode
  // The row can be dragged by its bullet, which also lets a press on it take
  // the caret: Network's rows, whose drop places the node.
  draggable?: boolean
  // Tag-view rows are pre-deduped to canonical placements, so the breadcrumb
  // is redundant noise there. Default true preserves backlink-listing UX.
  showBreadcrumb?: boolean
}

// Renders a block as it appears in a "listing" context (tag pages, backlinks):
// the block's absolute path as a breadcrumb above, then a full OutlineItem
// so the block remains editable with the same keyboard affordances as the
// main outliner.
function ListedBlockEntryRow({
  entry,
  siblings,
  selfIndex,
  onHoist,
  onNavigateAbsolute,
  action,
  note,
  about,
  end,
  draggable = false,
  showBreadcrumb = about === undefined && end === undefined,
}: ListedBlockEntryProps) {
  const parentBlockId = entry.placement.parentId ?? ''
  const ancestorIds = entry.ancestors.map((a) => a.blockId)

  const { handleBreadcrumbClick, handleHoist } = useEntryNavigation(entry.ancestors, onNavigateAbsolute, onHoist)

  // OutlineItem expects BlockWithPlacement[]; ReferenceEntry extends that
  // shape, so we can narrow for the siblings prop without copying.
  const siblingItems: BlockWithPlacement[] = siblings

  const path = showBreadcrumb && <EntryPath ancestors={entry.ancestors} onNavigate={handleBreadcrumbClick} />
  const overRow = action !== undefined || note !== undefined || about !== undefined || end !== undefined

  return (
    <div className="references-entry">
      {/* Words and buttons never stand beside a node's text (#2214): they
          take the line over the row, beside its path or in its place. */}
      {!overRow ? path : (
        <div className="references-entry-about">
          <div className="references-entry-about-words">
            {path}
            {note !== undefined && <span className="references-entry-note">{note}</span>}
            {about !== undefined && <span className="references-entry-about-text">{about}</span>}
          </div>
          {action !== undefined && (
            <Button
              className="references-entry-link-button"
              onMouseDown={(e) => { e.preventDefault() }}
              onClick={() => { action.run(entry.block.id) }}
              title={action.title}
            >
              {action.label}
            </Button>
          )}
          {end}
        </div>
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
          decorationOverrides={{ ...listingRow({ editors: true }), draggable }}
        />
      </div>
    </div>
  )
}

/**
 * An entry renders again only when it changed (EA6): a list of entries read
 * again keeps the object of every entry as it was (`lib/keep-rows.ts`), and
 * its siblings matter only by their places.
 */
function sameEntryProps(prev: ListedBlockEntryProps, next: ListedBlockEntryProps): boolean {
  return (
    prev.entry === next.entry &&
    prev.selfIndex === next.selfIndex &&
    prev.onHoist === next.onHoist &&
    prev.onNavigateAbsolute === next.onNavigateAbsolute &&
    prev.action === next.action &&
    prev.note === next.note &&
    prev.about === next.about &&
    prev.end === next.end &&
    prev.draggable === next.draggable &&
    prev.showBreadcrumb === next.showBreadcrumb &&
    samePlaces(prev.siblings, next.siblings)
  )
}

export const ListedBlockEntry = memo(ListedBlockEntryRow, sameEntryProps)
