// Nodes listed in Network (docs/plans/network.md, rules 21, 23 and 36): each is
// the app's listing entry (`ListedBlockEntry`), as in References, with what the
// list says of the node where its path would stand, and opens by its bullet. A
// node shared with this person is draggable: its drag and its menu's Move to…
// place it in the outline (`lib/place-shared.ts`).

import { useMemo, type ReactNode } from 'react'
import type { ReferenceEntry } from '@aleph/shared'
import { useNetworkRows } from '../hooks/useNetworkRows.js'
import type { MenuExtra } from './BlockContextMenu.js'
import { ListedBlockEntry } from './ListedBlockEntry.js'

interface NetworkRowsProps {
  nodes: readonly string[]
  onOpen: (node: string) => void
  draggable?: boolean
  /** The line over the row, given the row's place; null for none. */
  about: (node: string, placement: string) => ReactNode
  /** What stands at the row's end. */
  end?: (node: string) => ReactNode
  menu?: (node: string) => MenuExtra[]
}

export function NetworkRows({ nodes, onOpen, draggable, about, end, menu }: NetworkRowsProps) {
  const rows = useNetworkRows(nodes)
  const entries = useMemo(() => rows.map((row): ReferenceEntry => ({ ...row, ancestors: [] })), [rows])
  return (
    <>
      {entries.map((entry, index) => (
        <ListedBlockEntry
          key={entry.block.id}
          entry={entry}
          siblings={entries}
          selfIndex={index}
          onHoist={onOpen}
          onNavigateAbsolute={onOpen}
          draggable={draggable}
          about={about(entry.block.id, entry.placement.id) ?? undefined}
          end={end === undefined ? undefined : <span className="network-actions">{end(entry.block.id)}</span>}
          menuExtras={menu?.(entry.block.id)}
        />
      ))}
    </>
  )
}
