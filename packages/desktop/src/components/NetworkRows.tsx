// Nodes listed in Network (docs/plans/network.md, rules 21 and 36): each is its
// row under the Shared node, its home, drawn by the row primitive as a listing
// draws one, and draggable: its drag and its menu's Move to… place it in the
// outline (`lib/place-shared.ts`). At its end, what the list says about it.

import type { ReactNode } from 'react'
import { SHARED_BLOCK_ID } from '@aleph/org'
import type { SharedNodeDetails } from '@aleph/shared'
import { useChildren } from '../hooks/useChildren.js'
import { listingRow } from '../lib/decoration.js'
import { OutlineItem } from './OutlineItem.js'

const HOME_PATH = [SHARED_BLOCK_ID]

interface NetworkRowsProps {
  nodes: readonly SharedNodeDetails[]
  onOpen: (node: string) => void
  end: (node: SharedNodeDetails) => ReactNode
}

export function NetworkRows({ nodes, onOpen, end }: NetworkRowsProps) {
  const { items } = useChildren(SHARED_BLOCK_ID, nodes.length > 0, { whole: true })
  const rows = nodes.flatMap((node) => {
    const item = items.find((one) => one.block.id === node.node)
    return item === undefined ? [] : [{ node, item }]
  })
  const siblings = rows.map(({ item }) => item)
  return (
    <>
      {rows.map(({ node, item }, index) => (
        <div key={node.node} className="network-node">
          <OutlineItem
            item={item}
            parentBlockId={SHARED_BLOCK_ID}
            grandparentBlockId={null}
            siblings={siblings}
            selfIndex={index}
            ancestorIds={HOME_PATH}
            onHoist={onOpen}
            disableMorph
            decorationOverrides={{ ...listingRow({ editors: true }), draggable: true }}
            rowExtrasAppend={<span className="network-facts">{end(node)}</span>}
          />
        </div>
      ))}
    </>
  )
}
