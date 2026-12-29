// Public, in Network (docs/plans/network.md, rule 23): the nodes made public by
// the people this person follows. The nodes are the rows, so one sort covers
// everyone, the latest release first until View says otherwise. Each opens in
// place or as a page of its own, read only, and its menu puts it in the
// outline, where it follows its author's releases. The people themselves are
// behind Following (`FollowingDialog`), but for an empty list, which asks for
// the first of them.

import { useState } from 'react'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { remoteRowId, type NetworkPerson } from '@aleph/shared'
import { placePublic, type Followed } from '../hooks/useFollowing.js'
import type { NetworkPage } from '../hooks/useNetwork.js'
import { arrange, type FollowedNode, type FollowingView } from '../lib/following-view.js'
import { FOLLOWING_WORDS, personName, PLACE_WORDS } from '../lib/network-words.js'
import type { MenuExtra } from './BlockContextMenu.js'
import { EmptyState } from './EmptyState.js'
import { FollowField } from './FollowingDialog.js'
import { PublicAbout } from './NetworkAbout.js'
import { NetworkRows } from './NetworkRows.js'
import { OutlinerShell } from './outliner/OutlinerShell.js'
import { MoveToPicker } from './picker/MoveToPicker.js'

const NONE: string[] = []
const idOf = ({ node }: FollowedNode): string => remoteRowId(node.reference)

interface PublicListProps {
  page: NetworkPage
  people: readonly NetworkPerson[]
  followed: Followed
  view: FollowingView
  onOpen: (node: string) => void
}

export function PublicList({ page, people, followed, view, onOpen }: PublicListProps) {
  const [placing, setPlacing] = useState<{ row: FollowedNode; anchor: HTMLElement | null } | null>(null)
  const groups = arrange(followed.nodes, view)
  const rows = new Map(followed.nodes.map((row) => [idOf(row), row]))
  const menu = (id: string): MenuExtra[] => {
    const row = rows.get(id)
    if (row === undefined) return []
    const { node, person, name } = row
    const gone = node.gone === true
    return [
      ...(gone || name === null
        ? []
        : [
            {
              icon: 'folder_arrow_right' as const,
              label: PLACE_WORDS.menu,
              onSelect: () => {
                setPlacing({ row, anchor: document.querySelector<HTMLElement>(`.network-public [data-row-block-id="${CSS.escape(id)}"]`) })
              },
            },
          ]),
      ...(gone || node.mark === null
        ? []
        : [
            {
              icon: 'checkmark' as const,
              label: FOLLOWING_WORDS.read,
              onSelect: () => {
                followed.read([node])
              },
            },
          ]),
      { icon: 'dismiss' as const, label: `Unfollow ${personName(person)}`, onSelect: () => void page.act({ do: 'follow', person: person.person, on: false }) },
    ]
  }
  if (people.length === 0)
    return (
      <>
        <FollowField page={page} />
        <EmptyState size="list">{FOLLOWING_WORDS.nobody}</EmptyState>
      </>
    )
  if (groups.length === 0) return followed.reading ? null : <EmptyState size="list">{FOLLOWING_WORDS.nothing}</EmptyState>
  return (
    <OutlinerShell collapseStorageKey="network" defaultCollapsed hoistedBlockId={SHARED_BLOCK_ID} className="outliner network-outline network-public">
      {groups.map(({ person, nodes }) => (
        <section key={person?.person ?? ''} className="network-group" aria-label={person === null ? 'Public' : personName(person)}>
          {person !== null && <div className="view-group-label">{personName(person)}</div>}
          <NetworkRows
            nodes={nodes.map(idOf)}
            onOpen={onOpen}
            about={(id, placement) => {
              const row = rows.get(id)
              return row === undefined ? null : <PublicAbout row={row} placement={placement} named={person === null} read={followed.read} />
            }}
            menu={menu}
          />
        </section>
      ))}
      {placing !== null && (
        <MoveToPicker
          anchorEl={placing.anchor}
          blockIds={NONE}
          parentId={null}
          onMove={(under) => void placePublic(placing.row.node.reference, placing.row.name ?? '', under)}
          onClose={() => {
            setPlacing(null)
          }}
        />
      )}
    </OutlinerShell>
  )
}
