// Network (docs/plans/network.md, rules 21 to 23): what others share with
// this person and what they share, the requests that wait for their word, and
// what the people they follow made public. A node opens as an ordinary page;
// it is in the person's files only once they place it.
//
// A prototype (board note 2152): its words and its look are placeholders.

import { useState, type ReactNode } from 'react'
import type { SharedNodeDetails } from '@aleph/shared'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { useNetwork, type NetworkPage } from '../hooks/useNetwork.js'
import { ROLE_WORDS, audienceLine, fullHandle, personName } from '../lib/network-words.js'
import { openJoin, openShare } from '../lib/sharing-dialogs.js'
import { showToast } from '../lib/toast.js'
import '../styles/network.css'
import { Button } from './buttons/Button.js'
import { SegmentedControl } from './buttons/SegmentedControl.js'
import { EmptyState } from './EmptyState.js'
import { FollowingList } from './FollowingList.js'
import { PersonLine } from './PersonLine.js'
import { MoveToPicker } from './picker/MoveToPicker.js'

type Part = 'shared' | 'following'
const PARTS: ReadonlyArray<{ id: Part; label: string }> = [
  { id: 'shared', label: 'Shared' },
  { id: 'following', label: 'Following' },
]

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="network-group">
      <div className="view-group-label">{title}</div>
      {children}
    </section>
  )
}

function Requests({ page, onOpen }: { page: NetworkPage; onOpen: (node: string) => void }) {
  if (page.requests.length === 0) return null
  return (
    <Group title="Requests">
      <ul className="network-list">
        {page.requests.map((request) => (
          <li key={request.room} className="network-row network-request">
            <div className="network-row-words">
              <span className="network-title">{request.title === '' ? 'Untitled' : request.title}</span>
              <PersonLine
                name={personName(request.from)}
                handle={fullHandle(request.from)}
                note={`shared it with you. You ${request.role === 'edit' ? 'can edit' : 'can view'} it.`}
              />
            </div>
            <div className="network-actions">
              <Button
                variant="primary"
                disabled={page.busy}
                onClick={() =>
                  void page.act({ do: 'accept', room: request.room }).then((answer) => {
                    if (answer.ok && answer.node !== undefined) onOpen(answer.node)
                  })
                }
              >
                Accept
              </Button>
              <Button disabled={page.busy} onClick={() => void page.act({ do: 'decline', room: request.room })}>
                Decline
              </Button>
              <Button disabled={page.busy} onClick={() => void page.act({ do: 'block', room: request.room })}>
                Block
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Group>
  )
}

/** Where a node someone shared stands for this person. */
function standing(node: SharedNodeDetails): string {
  if (node.ended) return 'No longer shared'
  return `${ROLE_WORDS[node.role]}${node.placed ? '' : ' · not in your outline'}`
}

function NodeRow({ node, about, onOpen, children }: { node: SharedNodeDetails; about: string; onOpen: (node: string) => void; children?: ReactNode }) {
  return (
    <li className="network-row">
      <button
        type="button"
        className="picker-item network-open"
        onClick={() => {
          onOpen(node.node)
        }}
      >
        <span className="network-title">{node.title === '' ? 'Untitled' : node.title}</span>
        <span className="network-about">{about}</span>
      </button>
      {children}
    </li>
  )
}

/** Gives the node a place in the outline: from then on it is in the person's files, and stays live. */
function PlaceButton({ node, page }: { node: SharedNodeDetails; page: NetworkPage }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  return (
    <>
      <Button
        variant="text"
        disabled={page.busy}
        onClick={(e) => {
          setAnchor(e.currentTarget)
        }}
      >
        Add to outline…
      </Button>
      {anchor !== null && (
        <MoveToPicker
          anchorEl={anchor}
          blockIds={[node.node]}
          parentId={null}
          placeholder="Add to…"
          onMove={(under) => {
            void page.act({ do: 'place', node: node.node, under }).then((answer) => {
              if (answer.ok) showToast('It’s in your outline, and in your files')
            })
          }}
          onClose={() => {
            setAnchor(null)
          }}
        />
      )}
    </>
  )
}

function ShareButton({ node }: { node: SharedNodeDetails }) {
  return (
    <Button
      variant="text"
      onClick={() => {
        openShare(node.node)
      }}
    >
      {node.owner === node.you ? 'Share…' : 'People…'}
    </Button>
  )
}

/** Who shared the node, and what this person may do in it. */
function sharedBy(node: SharedNodeDetails): string {
  const owner = node.members.find((member) => member.person === node.owner)
  return `${owner?.name ?? owner?.handle ?? 'Someone'} · ${standing(node)}`
}

function Shared({ page, onOpen }: { page: NetworkPage; onOpen: (node: string) => void }) {
  return (
    <>
      <Requests page={page} onOpen={onOpen} />
      <Group title="With me">
        {page.withMe.length === 0 && <EmptyState size="list">Nodes people share with you show here.</EmptyState>}
        <ul className="network-list">
          {page.withMe.map((node) => (
            <NodeRow key={node.node} node={node} about={sharedBy(node)} onOpen={onOpen}>
              {!node.placed && !node.ended && <PlaceButton node={node} page={page} />}
              <ShareButton node={node} />
            </NodeRow>
          ))}
        </ul>
      </Group>
      <Group title="By me">
        {page.byMe.length === 0 && <EmptyState size="list">Nodes you share show here. Right-click a node and choose Share…</EmptyState>}
        <ul className="network-list">
          {page.byMe.map((node) => (
            <NodeRow key={node.node} node={node} about={audienceLine(node)} onOpen={onOpen}>
              <ShareButton node={node} />
            </NodeRow>
          ))}
        </ul>
      </Group>
    </>
  )
}

export function NetworkView() {
  const [part, setPart] = useState<Part>('shared')
  const page = useNetwork()
  const { jumpToBlock } = useNavigationContext()
  const open = (node: string): void => {
    void jumpToBlock(node, 'link')
  }
  return (
    <div className="network-view">
      <div className="trash-header">
        <div className="section-title">Network</div>
        <Button
          onClick={() => {
            openJoin()
          }}
        >
          Open a link…
        </Button>
      </div>
      <SegmentedControl segments={PARTS} value={part} onChange={setPart} label="Network" />
      {part === 'shared' ? <Shared page={page} onOpen={open} /> : <FollowingList page={page} />}
    </div>
  )
}
