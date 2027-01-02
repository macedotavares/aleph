// Network (docs/plans/network.md, rules 21 and 22; docs/plans/
// network-1-people.md, step 1a.5): what others share with this person, what
// they share, the requests that wait for their word, and the people they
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
// holds something, but With me and By me, which say what they are for. With
// me also holds a field for an invitation link, at its top.

import { useState, type ReactNode } from 'react'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { invitationIn } from '@aleph/shared'
import type { NetworkRequest, SharedNodeDetails } from '@aleph/shared'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { useNetwork, type NetworkPage } from '../hooks/useNetwork.js'
import {
  ACCEPT,
  APPROVAL_WAITING_LINE,
  BLOCK,
  BLOCKED,
  BY_ME,
  BY_ME_EMPTY,
  DECLINE,
  LINK_LABEL,
  NOBODY_ELSE,
  OPEN,
  REQUESTS,
  SHARE_BUTTON,
  UNBLOCK,
  WITH_ME,
  WITH_ME_EMPTY,
  byMeWho,
  fullHandle,
  inboxAwayLine,
  personName,
  relayApartLine,
  relayAwayLine,
  requestNote,
  requestTitle,
  withMeLine,
} from '../lib/network-words.js'
import { openJoin, openShare } from '../lib/sharing-dialogs.js'
import { LINK_PLACEHOLDER, joinFailure } from '../lib/sharing-words.js'
import '../styles/network.css'
import { Button } from './buttons/Button.js'
import { TextInput } from './buttons/TextInput.js'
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

/**
 * With me's field for an invitation link (backlog #2233): Enter opens Join with the link, as a paste anywhere else in
 * the window does. The link is a secret, so it stays in this field until then and in nothing that is kept.
 */
function LinkField() {
  const [text, setText] = useState('')
  const [refused, setRefused] = useState(false)
  const open = (): void => {
    const link = invitationIn(text)
    if (link === null) {
      setRefused(text.trim() !== '')
      return
    }
    setText('')
    openJoin(link)
  }
  return (
    <div className="network-link">
      <TextInput
        aria-label={LINK_LABEL}
        // A link pasted here lands as text (`lib/invitation-paste.ts`).
        data-takes-invitation=""
        placeholder={LINK_PLACEHOLDER}
        value={text}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => {
          setText(e.target.value)
          setRefused(false)
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          open()
        }}
      />
      {refused && (
        <p className="network-about" role="status">
          {joinFailure('bad-link')}
        </p>
      )}
    </div>
  )
}

/** Who has a node of yours, on one line: a long name is cut, and the tooltip lists everyone. */
function whoHas(node: SharedNodeDetails): ReactNode {
  const who = byMeWho(node)
  // A sentence, which wraps in the line's room as With me's words do.
  if (who === null) return NOBODY_ELSE
  return (
    <span className="network-who" title={who.all}>
      <span className="network-who-name">{who.name}</span>
      <span className="network-who-rest">{who.rest}</span>
    </span>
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

export function NetworkView() {
  const page = useNetwork()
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
          <LinkField />
          {page.withMe.length + page.fresh.length === 0 && <EmptyState size="list">{WITH_ME_EMPTY}</EmptyState>}
          <WaitingList requests={page.fresh} page={page} onOpen={open} />
          <NetworkRows nodes={page.withMe} onOpen={open} about={withMeLine} />
        </Group>
        <Group title={BY_ME}>
          {page.byMe.length === 0 && <EmptyState size="list">{BY_ME_EMPTY}</EmptyState>}
          <NetworkRows
            nodes={page.byMe}
            onOpen={open}
            about={whoHas}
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
