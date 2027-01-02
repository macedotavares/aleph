// Nodes listed in Network (docs/plans/network.md, rule 21): each is the app's
// listing entry (`ListedBlockEntry`), as in References, opened by its bullet. A
// shared node's home is under the Shared node, wherever else it is placed, so
// its row is read from there. What the list says of a node, and its buttons,
// stand on the line over the row, where its path would: beside the text they
// took its width (backlog #2190). A row dragged out of the list places its node
// where it is let go, and stays listed (docs/plans/network-1-people.md, 1b.2).

import { useMemo, type ReactNode } from 'react'
import { SHARED_BLOCK_ID } from '@aleph/org'
import type { ReferenceEntry, SharedNodeDetails } from '@aleph/shared'
import { useChildren } from '../hooks/useChildren.js'
import { ListedBlockEntry, type EntryAction } from './ListedBlockEntry.js'

interface NetworkRowsProps {
  nodes: readonly SharedNodeDetails[]
  onOpen: (node: string) => void
  /** What the list says of the node; `notPlaced` when the person's outline holds it nowhere. */
  note?: (node: SharedNodeDetails, notPlaced: boolean) => ReactNode
  /** The button each node's line ends with, which is given its node. */
  action?: EntryAction
}

export function NetworkRows({ nodes, onOpen, note, action }: NetworkRowsProps) {
  const { items } = useChildren(SHARED_BLOCK_ID, nodes.length > 0, { whole: true })
  const listed = useMemo(() => {
    const rows = new Map(items.map((item) => [item.block.id, item]))
    return nodes.flatMap((node): Array<{ node: SharedNodeDetails; entry: ReferenceEntry }> => {
      const item = rows.get(node.node)
      return item === undefined ? [] : [{ node, entry: { ...item, ancestors: [] } }]
    })
  }, [items, nodes])
  const siblings = useMemo(() => listed.map(({ entry }) => entry), [listed])
  return (
    <>
      {listed.map(({ node, entry }, index) => (
        <ListedBlockEntry
          key={node.node}
          entry={entry}
          siblings={siblings}
          selfIndex={index}
          onHoist={onOpen}
          onNavigateAbsolute={onOpen}
          note={note?.(node, entry.notPlaced === true)}
          action={action}
          showBreadcrumb={false}
          draggable
        />
      ))}
    </>
  )
}
