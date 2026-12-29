import type { ComponentType } from 'react'
import { LIST_FIRST_WINDOW } from '@aleph/shared'
import { CollapseProvider } from '../contexts/CollapseContext.js'
import { ExpansionDepthBoundary } from '../contexts/ExpansionDepthContext.js'
import { HiddenRows, RowList } from '../contexts/RowsModelContext.js'
import { useChildren } from '../hooks/useChildren.js'
import { UNDER_NODE } from '../lib/remote-words.js'
import { RANK } from '../lib/visible-rows.js'
import { ShowMoreRows } from './ShowMoreRows.js'
import type { OutlineItemProps } from './outline-item/row-shared'

// What is under another person's node, below the reader's row that is the
// node (docs/plans/n5-remote-nodes.md, 4.6; docs/plans/network-2-links.md,
// section 8): a decoration of that row (rule §10), drawn after its own rows as
// a formula's list is (`FormulaListRows`). The node's properties and its rows
// are the ones its own page draws, read by the same calls from the node's
// index and held read-only by the same decoration (`lib/decoration.ts`).
//
// They stand in the outline without joining it: no arrow stops in them, no
// selection of the reader's takes them, and each starts folded. A row opened
// takes the path of the node on Network (`keepsOwnPath`, `lib/paths.ts`).
//
// Motion: the rows arrive as a row's children do, the body held shut until
// they are read (`RevealGate`, then the row's `CollapsibleBody` over `slow`).

/** The Properties section (`BlockPropertiesSection`), handed down by the row that draws this list, as the row primitive is: imported here, each would close a cycle of imports. */
export type PropertiesTable = ComponentType<Pick<OutlineItemProps, 'onHoist' | 'ancestorIds'> & { blockId: string }>

interface RemoteRowsProps {
  /** The node's row id (`remoteRowId`). */
  node: string
  /** The reader's row that is the node: its block, its place, and the path down to it, itself left out. */
  item: OutlineItemProps['item']
  /** Null where the reader's row shows no properties: the sidebar's lists rows alone. */
  Properties: PropertiesTable | null
  parentBlockId: string
  ancestorIds: string[]
  onHoist: OutlineItemProps['onHoist']
  /** The row primitive. */
  Row: ComponentType<OutlineItemProps>
}

export function RemoteRows(props: RemoteRowsProps) {
  return (
    <div className="remote-rows" role="group" aria-label={UNDER_NODE}>
      <CollapseProvider storageKey={null} rememberAs={`remote:${props.item.placement?.id ?? props.item.block.id}`} defaultCollapsed>
        <ExpansionDepthBoundary>
          <RowsUnder {...props} />
        </ExpansionDepthBoundary>
      </CollapseProvider>
    </div>
  )
}

function RowsUnder({ node, item, Properties, parentBlockId, ancestorIds, onHoist, Row }: RemoteRowsProps) {
  const { items, held, loading, want } = useChildren(node)
  const more = loading ? 0 : held.length - items.length
  const moreKey = `stop:more-remote:${item.placement?.id ?? item.block.id}`
  const under = [...ancestorIds, node]
  return (
    <>
      <RowList rank={[RANK.remote]} keys={[...items.map((row) => row.placement.id), ...(more > 0 ? [moreKey] : [])]} />
      <HiddenRows>
        {Properties !== null && <Properties blockId={node} onHoist={onHoist} ancestorIds={under} />}
        {items.map((row, index) => (
          <Row
            key={row.placement.id}
            item={row}
            parentBlockId={node}
            parentPlacementId={item.placement?.id}
            grandparentBlockId={parentBlockId}
            siblings={items}
            selfIndex={index}
            ancestorIds={under}
            onHoist={onHoist}
            // The author's node, on its page too: no morph between the two.
            disableMorph
          />
        ))}
      </HiddenRows>
      {more > 0 && (
        <ShowMoreRows
          stopKey={moreKey}
          count={Math.min(more, LIST_FIRST_WINDOW)}
          onShow={() => {
            void want(items.length, items.length + LIST_FIRST_WINDOW - 1, [[0, Number.MAX_SAFE_INTEGER]])
          }}
        />
      )}
    </>
  )
}
