// Nodes listed in Network (docs/plans/network.md, rules 21 and 36): each is the
// row primitive, as a listing draws one, opened by its bullet. A node shared
// with this person is draggable: its drag and its menu's Move to… place it in
// the outline (`lib/place-shared.ts`). At the row's end, what the list says
// about it.

import type { ReactNode } from 'react'
import { useNetworkRows } from '../hooks/useNetworkRows.js'
import { listingRow } from '../lib/decoration.js'
import { OutlineItem } from './OutlineItem.js'

interface NetworkRowsProps {
  nodes: readonly string[]
  onOpen: (node: string) => void
  draggable?: boolean
  end: (node: string) => ReactNode
}

export function NetworkRows({ nodes, onOpen, draggable = false, end }: NetworkRowsProps) {
  const rows = useNetworkRows(nodes)
  return (
    <>
      {rows.map((item, index) => {
        const parent = item.placement.parentId ?? ''
        return (
          <div key={item.block.id} className="network-node">
            <OutlineItem
              item={item}
              parentBlockId={parent}
              grandparentBlockId={null}
              siblings={rows}
              selfIndex={index}
              ancestorIds={[parent]}
              onHoist={onOpen}
              disableMorph
              decorationOverrides={{ ...listingRow({ editors: true }), draggable }}
              rowExtrasAppend={<span className="network-facts">{end(item.block.id)}</span>}
            />
          </div>
        )
      })}
    </>
  )
}
