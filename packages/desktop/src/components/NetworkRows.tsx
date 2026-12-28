// Nodes listed in Network (docs/plans/network.md, rule 21): each is the row
// primitive, as a listing draws one, opened by its bullet. A shared node's
// home is under the Shared node, wherever else it is placed, so its row is
// read from there. At the row's end stands what the list says about it.

import { useMemo, type ReactNode } from 'react'
import { SHARED_BLOCK_ID } from '@aleph/org'
import type { SharedNodeDetails } from '@aleph/shared'
import { useChildren } from '../hooks/useChildren.js'
import { listingRow } from '../lib/decoration.js'
import { OutlineItem } from './OutlineItem.js'

interface NetworkRowsProps {
  nodes: readonly SharedNodeDetails[]
  onOpen: (node: string) => void
  end: (node: SharedNodeDetails) => ReactNode
}

const ROW = listingRow({ editors: true })
const ANCESTORS = [SHARED_BLOCK_ID]

export function NetworkRows({ nodes, onOpen, end }: NetworkRowsProps) {
  const { items } = useChildren(SHARED_BLOCK_ID, nodes.length > 0, { whole: true })
  const listed = useMemo(() => {
    const rows = new Map(items.map((item) => [item.block.id, item]))
    return nodes.flatMap((node) => {
      const item = rows.get(node.node)
      return item === undefined ? [] : [{ node, item }]
    })
  }, [items, nodes])
  const siblings = useMemo(() => listed.map(({ item }) => item), [listed])
  return (
    <>
      {listed.map(({ node, item }, index) => (
        <OutlineItem
          key={node.node}
          item={item}
          parentBlockId={SHARED_BLOCK_ID}
          grandparentBlockId={null}
          siblings={siblings}
          selfIndex={index}
          ancestorIds={ANCESTORS}
          onHoist={onOpen}
          disableMorph
          decorationOverrides={ROW}
          rowExtrasAppend={<span className="network-facts">{end(node)}</span>}
        />
      ))}
    </>
  )
}
