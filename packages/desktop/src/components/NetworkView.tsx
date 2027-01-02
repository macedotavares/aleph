// Network (docs/plans/network.md, rules 21 and 22; docs/plans/
// network-1-people.md, step 1a.5): what others share with this person, what
// they share with people or with everyone, the requests that wait for their word, and the people they
// blocked. Everything comes from the window's store, so the page asks nothing
// as it opens and follows each change the main process sends.
//
// A request has no row: the node is outside the index until it is accepted
// (`electron/main/sharing/network.ts`), so its title and its sender are drawn
// here. One from someone this person shares with already stands under With
// me, and opening it is the only word it needs.
//
// Its states: nothing shared (a line under each heading that says what shows
// there), the relay out of reach (a line, after a second), this computer
// waiting for another to approve it (a line beside it, since nothing shared
// with the person can arrive here until then), the person's own instance out of
// reach (a line there too, once a read of their inbox found so, since what is
// shared with them waits there unseen; the approval's line takes its place),
// and the key locked (`UnlockLine`, which also speaks for a computer whose
// request for approval the lock keeps unread). Each list draws only while it
// holds something, but With me and By me, which say what they are for.

import type { ReactNode } from 'react'
import { SHARED_BLOCK_ID } from '@aleph/org'
import type { NetworkRequest, PublishedEntry } from '@aleph/shared'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { useByMe, type MyNode } from '../hooks/useByMe.js'
import { useNetwork, type NetworkPage } from '../hooks/useNetwork.js'
import {
  ACCEPT,
  APPROVAL_WAITING_LINE,
  BLOCK,
  BLOCKED,
  BY_ME,
  BY_ME_EMPTY,
  DECLINE,
  OPEN,
  REQUESTS,
  SHARE_BUTTON,
  UNBLOCK,
  WITH_ME,
  WITH_ME_EMPTY,
  fullHandle,
  inboxAwayLine,
  personName,
  relayApartLine,
  relayAwayLine,
  requestNote,
  requestTitle,
  withMeLine,
} from '../lib/network-words.js'
import { openPublish } from '../lib/publish-open.js'
import { BUTTONS, byMeLine, stateLine } from '../lib/published-words.js'
import { openShare } from '../lib/sharing-dialogs.js'
import '../styles/network.css'
import { Button } from './buttons/Button.js'
import { EmptyState } from './EmptyState.js'
import { NetworkRows } from './NetworkRows.js'
import { OutlinerShell } from './outliner/OutlinerShell.js'
import { PersonLine } from './PersonLine.js'
import { UnlockLine } from './UnlockLine.js'

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="network-group" aria-label={title}>
      <div className="view-group-label">{title}</div>
      {children}
    </section>
  )
}

/** A node that waits: its title, who shares it, and the words this person can give. */
function Waiting({ request, page, onOpen }: { request: NetworkRequest; page: NetworkPage; onOpen: (node: string) => void }) {
  const { room, from } = request
  const accept = (): void => {
    void page.act({ do: 'accept', room, from: from.person }).then((answer) => {
      if (answer.ok && answer.node !== undefined) onOpen(answer.node)
    })
  }
  return (
    <li className="network-row network-request">
      <div className="network-row-words">
        <span className="network-title">{requestTitle(request)}</span>
        <PersonLine name={personName(from)} handle={fullHandle(from)} note={requestNote(request)} />
      </div>
      <div className="network-actions">
        <Button variant="primary" disabled={page.busy} onClick={accept}>
          {from.known ? OPEN : ACCEPT}
        </Button>
        <Button disabled={page.busy} onClick={() => void page.act({ do: 'decline', room, from: from.person })}>
          {DECLINE}
        </Button>
        {!from.known && (
          <Button disabled={page.busy} onClick={() => void page.act({ do: 'block', room, from: from.person })}>
            {BLOCK}
          </Button>
        )}
      </div>
    </li>
  )
}

function WaitingList({ requests, page, onOpen }: { requests: readonly NetworkRequest[]; page: NetworkPage; onOpen: (node: string) => void }) {
  if (requests.length === 0) return null
  return (
    <ul className="network-list">
      {requests.map((request) => (
        <Waiting key={request.room} request={request} page={page} onOpen={onOpen} />
      ))}
    </ul>
  )
}

function Blocked({ page }: { page: NetworkPage }) {
  return (
    <ul className="network-list">
      {page.blocked.map((person) => (
        <li key={person.person} className="network-row">
          <PersonLine name={personName(person)} handle={fullHandle(person)} />
          <Button variant="text" disabled={page.busy} onClick={() => void page.act({ do: 'unblock', person: person.person })}>
            {UNBLOCK}
          </Button>
        </li>
      ))}
    </ul>
  )
}

/** Over a node in By me that everyone can view. While readers are behind, the globe on its row is filled. */
function openLine({ open }: MyNode): string | undefined {
  return open === null || open.state === 'in-trash' || open.state === 'gone' ? undefined : byMeLine(open)
}

/** The nodes that left the notes and are still public, each with the question that takes it down. */
function LeftPublic({ nodes }: { nodes: readonly PublishedEntry[] }) {
  if (nodes.length === 0) return null
  return (
    <ul className="network-list">
      {nodes.map((node) => (
        <li key={node.root} className="network-row">
          <div className="network-row-words">
            <span className="network-title">{node.title === '' ? 'Untitled' : node.title}</span>
            <span className="network-about">{stateLine(node)}</span>
          </div>
          <Button
            variant="text"
            onClick={() => {
              openPublish(node.root, 'take-down', { domain: node.domain })
            }}
          >
            {BUTTONS.takeDownAsk}
          </Button>
        </li>
      ))}
    </ul>
  )
}

export function NetworkView() {
  const page = useNetwork()
  const byMe = useByMe(page.byMe)
  const { jumpToBlock } = useNavigationContext()
  const open = (node: string): void => {
    void jumpToBlock(node, 'link')
  }
  return (
    <div className="network-view">
      <div className="trash-header">
        <div className="section-title">Network</div>
      </div>
      <UnlockLine />
      {page.away !== null && (
        <p className="network-about" role="status">
          {page.away.apart === null ? relayAwayLine(page.away.relay) : relayApartLine(page.away.relay, page.away.apart)}
        </p>
      )}
      {page.awaitingApproval && (
        <p className="network-about" role="status">
          {APPROVAL_WAITING_LINE}
        </p>
      )}
      {page.inboxAway !== null && (
        <p className="network-about" role="status">
          {inboxAwayLine(page.inboxAway)}
        </p>
      )}
      <OutlinerShell collapseStorageKey="network" defaultCollapsed hoistedBlockId={SHARED_BLOCK_ID} className="outliner network-outline">
        {page.requests.length > 0 && (
          <Group title={REQUESTS}>
            <WaitingList requests={page.requests} page={page} onOpen={open} />
          </Group>
        )}
        <Group title={WITH_ME}>
          {page.withMe.length + page.fresh.length === 0 && <EmptyState size="list">{WITH_ME_EMPTY}</EmptyState>}
          <WaitingList requests={page.fresh} page={page} onOpen={open} />
          <NetworkRows nodes={page.withMe} onOpen={open} about={withMeLine} />
        </Group>
        <Group title={BY_ME}>
          {byMe.nodes.length + byMe.left.length === 0 && <EmptyState size="list">{BY_ME_EMPTY}</EmptyState>}
          <NetworkRows
            nodes={byMe.nodes}
            elsewhere={byMe.elsewhere}
            onOpen={open}
            about={openLine}
            end={({ node }) => (
              <Button
                variant="text"
                onClick={() => {
                  openShare(node)
                }}
              >
                {SHARE_BUTTON}
              </Button>
            )}
          />
          <LeftPublic nodes={byMe.left} />
        </Group>
        {page.blocked.length > 0 && (
          <Group title={BLOCKED}>
            <Blocked page={page} />
          </Group>
        )}
      </OutlinerShell>
    </div>
  )
}
