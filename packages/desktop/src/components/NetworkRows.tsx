// Nodes listed in Network (docs/plans/network.md, rule 21): each is the app's
// listing entry (`ListedBlockEntry`), as in References, opened by its bullet. A
// shared node's home is under the Shared node, wherever else it is placed, so
// its row is read from there, and a node only everyone can view from its own
// place. What the list says of a node, and its buttons,
// stand on the line over the row, where its path would: beside the text they
// took its width (backlog #2190). A row dragged out of the list places its node
// where it is let go, and stays listed (docs/plans/network-1-people.md, 1b.2).

import { useMemo, type ReactNode } from 'react'
import { SHARED_BLOCK_ID } from '@aleph/org'
import type { ReferenceEntry } from '@aleph/shared'
import { useChildren } from '../hooks/useChildren.js'
import { useNodeEntries } from '../hooks/useNodeEntries.js'
import { ListedBlockEntry, type EntryAction } from './ListedBlockEntry.js'

interface NetworkRowsProps<T extends { node: string }> {
  nodes: readonly T[]
  /** Those whose home is elsewhere in the outline: the nodes everyone can view that nobody is named in. */
  elsewhere?: readonly string[]
  onOpen: (node: string) => void
  /** What the list says of the node; `notPlaced` when the person's outline holds it nowhere. */
  note?: (node: T, notPlaced: boolean) => ReactNode
  /** The button each node's line ends with, which is given its node. */
  action?: EntryAction
}

const NONE: readonly string[] = []

export function NetworkRows<T extends { node: string }>({ nodes, elsewhere = NONE, onOpen, note, action }: NetworkRowsProps<T>) {
  const { items } = useChildren(SHARED_BLOCK_ID, nodes.length > elsewhere.length, { whole: true })
  const named = useNodeEntries(elsewhere)
  const listed = useMemo(() => {
    const rows = new Map([...items, ...named].map((item) => [item.block.id, item]))
    return nodes.flatMap((node): Array<{ node: T; entry: ReferenceEntry }> => {
      const item = rows.get(node.node)
      return item === undefined ? [] : [{ node, entry: { ...item, ancestors: [] } }]
    })
  }, [items, named, nodes])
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
