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

function NodeRow({ node, onOpen, children }: { node: SharedNodeDetails; onOpen: (node: string) => void; children: ReactNode }) {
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
        {children}
      </button>
    </li>
  )
}

function Shared({ page, onOpen }: { page: NetworkPage; onOpen: (node: string) => void }) {
  return (
    <>
      <Requests page={page} onOpen={onOpen} />
      <Group title="With me">
        {page.withMe.length === 0 ? (
          <EmptyState size="list">Nodes people share with you show here.</EmptyState>
        ) : (
          <ul className="network-list">
            {page.withMe.map((node) => {
              const owner = node.members.find((member) => member.person === node.owner)
              return (
                <NodeRow key={node.node} node={node} onOpen={onOpen}>
                  <span className="network-about">
                    {owner?.name ?? owner?.handle ?? 'Someone'} · {standing(node)}
                  </span>
                  {!node.placed && !node.ended && (
                    <span
                      role="button"
                      tabIndex={0}
                      className="network-place"
                      onClick={(e) => {
                        e.stopPropagation()
                        void page.act({ do: 'place', node: node.node, under: '' }).then((answer) => {
                          if (answer.ok) showToast('It’s on today’s page, and in your files')
                        })
                      }}
                    >
                      Add to today
                    </span>
                  )}
                </NodeRow>
              )
            })}
          </ul>
        )}
      </Group>
      <Group title="By me">
        {page.byMe.length === 0 ? (
          <EmptyState size="list">Nodes you share show here. Right-click a node and choose Share…</EmptyState>
        ) : (
          <ul className="network-list">
            {page.byMe.map((node) => (
              <NodeRow key={node.node} node={node} onOpen={onOpen}>
                <span className="network-about">{audienceLine(node)}</span>
                <span
                  role="button"
                  tabIndex={0}
                  className="network-place"
                  onClick={(e) => {
                    e.stopPropagation()
                    openShare(node.node)
                  }}
                >
                  Share…
                </span>
              </NodeRow>
            ))}
          </ul>
        )}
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
