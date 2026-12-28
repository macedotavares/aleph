// Network (docs/plans/network.md, rules 21 to 23): what others share with
// this person and what they share, the requests that wait for their word, and
// what the people they follow made public. A node opens as an ordinary page;
// it is in the person's files only once they place it.
//
// A prototype (board note 2152): its words and its look are placeholders.

import { useState, type ReactNode } from 'react'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { now, type NetworkPerson, type PublishedEntry, type SharedNodeDetails } from '@aleph/shared'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { useFollowed } from '../hooks/useFollowing.js'
import { useNetwork, useReleasePlan, type NetworkPage } from '../hooks/useNetwork.js'
import { usePasteLinkHere } from '../hooks/usePasteLinkHere.js'
import { usePublishedList } from '../hooks/usePublishedList.js'
import { useTitleMenuAt } from '../hooks/useTitleMenuAt.js'
import { useProvideActions } from '../lib/action-registry.js'
import { isResting, keepView, keptView } from '../lib/following-view.js'
import { FOLLOWING_WORDS, fullHandle, personName, readersHave, sharedBy } from '../lib/network-words.js'
import '../styles/network.css'
import { Button } from './buttons/Button.js'
import { SegmentedControl } from './buttons/SegmentedControl.js'
import { ContextMenu } from './ContextMenu.js'
import { EmptyState } from './EmptyState.js'
import { FollowingList } from './FollowingList.js'
import { FollowingOptions } from './FollowingOptions.js'
import { Icon } from './Icon.js'
import { NetworkRows } from './NetworkRows.js'
import { OutlinerShell } from './outliner/OutlinerShell.js'
import { PersonLine } from './PersonLine.js'
import { ShareButton, SharedNodeActions } from './SharedNodeActions.js'
import { UnlockLine } from './UnlockLine.js'
import { WaitingLinks } from './WaitingLinks.js'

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

/** The people whose nodes never arrive, each with the way back. */
function Blocked({ page }: { page: NetworkPage }) {
  const blocked = page.people.filter((person) => person.blocked)
  if (blocked.length === 0) return null
  return (
    <Group title="Blocked">
      <ul className="network-list">
        {blocked.map((person) => (
          <li key={person.person} className="network-row network-request">
            <PersonLine name={personName(person)} handle={fullHandle(person)} />
            <Button variant="text" disabled={page.busy} onClick={() => void page.act({ do: 'unblock', person: person.person })}>
              Unblock
            </Button>
          </li>
        ))}
      </ul>
    </Group>
  )
}

/** Whether readers of a node have what it reads now (rule 21); nothing for a node without readers. */
function ReadersHave({ node }: { node: string }) {
  const plan = useReleasePlan(node)
  const words = readersHave(plan?.state)
  return words === null ? null : <span className="network-about">{words}</span>
}

/** By me's row: whether readers have the latest changes, and Share…, which says who has the node. */
function ByMeEnd({ node, held, state }: { node: string; held: SharedNodeDetails | undefined; state: PublishedEntry['state'] | undefined }) {
  const released = held?.released
  return (
    <>
      {held === undefined && state !== undefined && <span className="network-about">{readersHave(state)}</span>}
      {released !== undefined && <span className="network-about">{readersHave(released.changed === 0 ? 'in-step' : 'changed')}</span>}
      {held?.audience === 'everyone' && released === undefined && <ReadersHave node={node} />}
      <ShareButton node={node} />
    </>
  )
}

function Shared({ page, onOpen }: { page: NetworkPage; onOpen: (node: string) => void }) {
  const { list } = usePublishedList()
  // A node with readers and nobody else in it is an ordinary node, which publishing alone knows of.
  const publicOnly = (list?.entries ?? []).filter(({ root }) => !page.byMe.some(({ node }) => node === root))
  return (
    <OutlinerShell collapseStorageKey="network" defaultCollapsed hoistedBlockId={SHARED_BLOCK_ID} className="outliner network-outline">
      <Requests page={page} onOpen={onOpen} />
      <WaitingLinks />
      <Group title="With me">
        {page.withMe.length === 0 && (
          <EmptyState size="list">Nodes people share with you show here. Were you sent a link? Paste it here, or on an empty row.</EmptyState>
        )}
        <NetworkRows
          nodes={page.withMe.map(({ node }) => node)}
          onOpen={onOpen}
          draggable
          end={(id) => {
            const node = page.withMe.find((one) => one.node === id)
            return (
              node !== undefined && (
                <>
                  <span className="network-about">{sharedBy(node, now())}</span>
                  <SharedNodeActions node={node} act={page.act} />
                </>
              )
            )
          }}
        />
      </Group>
      <Group title="By me">
        {page.byMe.length + publicOnly.length === 0 && <EmptyState size="list">Nodes you share show here. Right-click a node and choose Share…</EmptyState>}
        <NetworkRows
          nodes={[...page.byMe.map(({ node }) => node), ...publicOnly.map(({ root }) => root)]}
          onOpen={onOpen}
          end={(node) => <ByMeEnd node={node} held={page.byMe.find((one) => one.node === node)} state={publicOnly.find(({ root }) => root === node)?.state} />}
        />
      </Group>
      <Blocked page={page} />
    </OutlinerShell>
  )
}

/** The page's own menu, over its title: in Following, every mark at once. */
function PageMenu({ at, onClose, onRead }: { at: { x: number; y: number }; onClose: () => void; onRead: () => void }) {
  return (
    <ContextMenu x={at.x} y={at.y} className="app-menu" onClose={onClose}>
      <div role="menu">
        <button
          type="button"
          role="menuitem"
          className="app-menu-item"
          onClick={() => {
            onRead()
            onClose()
          }}
        >
          {FOLLOWING_WORDS.readAll}
        </button>
      </div>
    </ContextMenu>
  )
}

const NOBODY: readonly NetworkPerson[] = []

export function NetworkView() {
  const [part, setPart] = useState<Part>('shared')
  const page = useNetwork()
  const { jumpToBlock } = useNavigationContext()
  const open = (node: string): void => {
    void jumpToBlock(node, 'link')
  }
  const people = page.people.filter((person) => person.following && !person.blocked)
  const following = part === 'following'
  const followed = useFollowed(following ? people : NOBODY)
  const [view, setView] = useState(keptView)
  const [options, setOptions] = useState(false)
  const { menuPos, closeMenu, onContextMenu } = useTitleMenuAt(following)
  usePasteLinkHere()
  const readAll = (): void => {
    followed.read(followed.nodes.map(({ node }) => node))
  }
  const marked = followed.nodes.some(({ node }) => node.mark !== null)
  useProvideActions('following', () => (marked ? [{ id: 'network.read-all', name: FOLLOWING_WORDS.readAll, group: 'App', run: readAll }] : []))
  return (
    <div className="network-view">
      <div className="trash-header">
        <div className="section-title" onContextMenu={onContextMenu}>
          Network
        </div>
        <div className="network-actions">
          {following && (
            <Button
              variant="ghost"
              iconOnly
              className="network-view-button"
              aria-label={isResting(view) ? 'View' : 'View, set'}
              aria-expanded={options}
              pressed={options}
              title="View…"
              onClick={() => {
                setOptions(!options)
              }}
            >
              <Icon name="options" size={20} />
              {!isResting(view) && <span className="page-view-button-dot" aria-hidden="true" />}
            </Button>
          )}
        </div>
      </div>
      {menuPos !== null && <PageMenu at={menuPos} onClose={closeMenu} onRead={readAll} />}
      <UnlockLine />
      <SegmentedControl segments={PARTS} value={part} onChange={setPart} label="Network" />
      {following && options && (
        <FollowingOptions
          view={view}
          people={people}
          save={(next) => {
            setView(next)
            keepView(next)
          }}
        />
      )}
      {following ? <FollowingList page={page} people={people} followed={followed} view={view} /> : <Shared page={page} onOpen={open} />}
    </div>
  )
}
