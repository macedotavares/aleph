// Following (docs/plans/network.md, rule 23): the people this person follows,
// and the nodes each of them made public, the latest first. A node opens in
// place, read only, and Add to outline… puts it where the person picks, where
// it follows its author's releases.

import { useState } from 'react'
import { now, type NetworkPerson, type PublicNode } from '@aleph/shared'
import { placePublic, usePublicNodes } from '../hooks/useFollowing.js'
import { useRemoteHead } from '../hooks/useRemoteNode.js'
import type { NetworkPage } from '../hooks/useNetwork.js'
import { failureWords, fullHandle, HANDLE_PLACEHOLDER, PLACE_WORDS, personName, releasedAgo } from '../lib/network-words.js'
import { shareIpc } from '../lib/shared-ipc.js'
import { Button } from './buttons/Button.js'
import { TextInput } from './buttons/TextInput.js'
import { EmptyState } from './EmptyState.js'
import { OutlineItem } from './OutlineItem.js'
import { OutlinerShell } from './outliner/OutlinerShell.js'
import { PersonLine } from './PersonLine.js'
import { PlaceButton } from './PlaceButton.js'
import { RemoteRows } from './RemoteRows.js'

/** The node's rows, as its author released them. */
function OpenNode({ node }: { node: PublicNode }) {
  const place = `following:${node.reference.author}:${node.reference.id}`
  return (
    <OutlinerShell collapseStorageKey={null} readOnly className="outliner network-reading">
      <RemoteRows
        host={{ blockId: place, placementId: place, place }}
        parentBlockId=""
        ancestorIds={[]}
        tagContext={null}
        onHoist={() => undefined}
        reference={node.reference}
        parentId={node.reference.id}
        depth={1}
        Row={OutlineItem}
      />
    </OutlinerShell>
  )
}

function PublicRow({ node, onOpen }: { node: PublicNode; onOpen: (node: PublicNode) => void }) {
  const [open, setOpen] = useState(false)
  const head = useRemoteHead(node.reference)
  const name = head?.name ?? 'Reading…'
  return (
    <li>
      <div className="network-row">
        <button
          type="button"
          className="picker-item network-open"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open)
            onOpen(node)
          }}
        >
          <span className="network-title">{name}</span>
          <span className="network-about">
            {node.mark !== null && <span className="network-mark">{node.mark === 'new' ? 'New' : 'Updated'}</span>} {releasedAgo(Date.parse(node.at), now())}
          </span>
        </button>
        <PlaceButton
          label={PLACE_WORDS.button}
          field={PLACE_WORDS.field}
          disabled={head?.name == null}
          onPick={(under) => void placePublic(node, name, under)}
        />
      </div>
      {open && <OpenNode node={node} />}
    </li>
  )
}

function Followed({ person, page }: { person: NetworkPerson; page: NetworkPage }) {
  const { nodes, unreachable, open } = usePublicNodes(person)
  return (
    <section className="network-group">
      <div className="network-row">
        <PersonLine name={personName(person)} handle={fullHandle(person)} />
        <Button variant="text" onClick={() => void page.act({ do: 'follow', person: person.person, on: false })}>
          Unfollow
        </Button>
      </div>
      {unreachable && <EmptyState size="list">Aleph can’t reach {person.domain ?? 'their instance'} now.</EmptyState>}
      {nodes?.length === 0 && !unreachable && <EmptyState size="list">Nothing public yet.</EmptyState>}
      <ul className="network-list">
        {nodes?.map((node) => (
          <PublicRow key={node.reference.id} node={node} onOpen={open} />
        ))}
      </ul>
    </section>
  )
}

export function FollowingList({ page }: { page: NetworkPage }) {
  const [typed, setTyped] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const following = page.people.filter((person) => person.following)
  const follow = async (): Promise<void> => {
    setProblem(null)
    const answer = await shareIpc.network({ do: 'find', typed })
    if (!answer.ok) setProblem(failureWords(answer.reason))
    else if (answer.person !== undefined) {
      setTyped('')
      await page.act({ do: 'follow', person: answer.person.person, on: true })
    }
  }
  return (
    <>
      <div className="share-add network-follow">
        <TextInput
          aria-label="Follow someone"
          placeholder={HANDLE_PLACEHOLDER}
          value={typed}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            setTyped(e.target.value)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void follow()
          }}
        />
        <Button variant="primary" disabled={typed.trim() === ''} onClick={() => void follow()}>
          Follow
        </Button>
      </div>
      {problem !== null && <p className="share-line">{problem}</p>}
      {following.length === 0 && <EmptyState size="list">Follow someone by their handle, and the nodes they make public show here.</EmptyState>}
      {following.map((person) => (
        <Followed key={person.person} person={person} page={page} />
      ))}
    </>
  )
}
