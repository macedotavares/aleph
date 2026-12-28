// Following (docs/plans/network.md, rule 23): the nodes made public by the
// people this person follows, as an outline. The nodes are its rows, so one
// sort covers everyone, the latest release first until View says otherwise;
// each is the row primitive (`RemoteRows`), read only, and opens in place. At
// its end, whose it is and when it was released. Its menu puts it in the
// outline, where it follows its author's releases. The people themselves come
// first, on one line that opens (backlog #2173): following someone opens it on
// them, so the first thing under the field is whom you now follow.

import { useCallback, useState } from 'react'
import { now, type NetworkPerson } from '@aleph/shared'
import type { Followed } from '../hooks/useFollowing.js'
import { placePublic } from '../hooks/useFollowing.js'
import type { NetworkPage } from '../hooks/useNetwork.js'
import { arrange, type FollowedNode, type FollowingView } from '../lib/following-view.js'
import { failureWords, FOLLOWING_WORDS, fullHandle, HANDLE_PLACEHOLDER, PLACE_WORDS, personName, releasedAgo } from '../lib/network-words.js'
import { shareIpc } from '../lib/shared-ipc.js'
import { Button } from './buttons/Button.js'
import { TextInput } from './buttons/TextInput.js'
import { ContextMenu } from './ContextMenu.js'
import { EmptyState } from './EmptyState.js'
import { Icon } from './Icon.js'
import { OutlineItem } from './OutlineItem.js'
import { OutlinerShell } from './outliner/OutlinerShell.js'
import { PersonLine } from './PersonLine.js'
import { MoveToPicker } from './picker/MoveToPicker.js'
import { RemoteRows } from './RemoteRows.js'

const NO_PATH: string[] = []
const nowhere = (): void => undefined

interface RowProps {
  row: FollowedNode
  /** Whose node it is, unless the list is grouped by person. */
  named: boolean
  read: Followed['read']
  unfollow: (person: NetworkPerson) => void
}

/** One public node: its row, and at the row's end what Show would list. */
function FollowedRow({ row, named, read, unfollow }: RowProps) {
  const { node, person, name } = row
  const { reference, at, gone = false } = node
  const mark = gone ? null : node.mark
  const place = `following:${reference.author}:${reference.id}`
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const [placing, setPlacing] = useState(false)
  const [facts, setFacts] = useState<HTMLElement | null>(null)
  const act = (run: () => void) => () => {
    setMenu(null)
    run()
  }
  const opened = useCallback(() => {
    read([node])
  }, [read, node])
  return (
    <div className="following-row">
      <RemoteRows
        host={{ blockId: place, placementId: place, place }}
        parentBlockId=""
        ancestorIds={NO_PATH}
        tagContext={null}
        onHoist={nowhere}
        reference={reference}
        parentId={reference.id}
        depth={0}
        Row={OutlineItem}
        whole
        folded
        onOpened={opened}
        onMenu={setMenu}
      />
      <span ref={setFacts} className="network-about following-facts">
        {mark !== null && <span className="network-mark">{mark === 'new' ? 'New' : 'Updated'}</span>}
        {named && <span>{personName(person)}</span>}
        <span>{gone ? FOLLOWING_WORDS.gone : releasedAgo(Date.parse(at), now())}</span>
      </span>
      {menu !== null && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          className="app-menu"
          onClose={() => {
            setMenu(null)
          }}
        >
          <div role="menu">
            <button
              type="button"
              role="menuitem"
              className="app-menu-item"
              disabled={name === null || gone}
              onClick={act(() => {
                setPlacing(true)
              })}
            >
              {PLACE_WORDS.button}
            </button>
            {mark !== null && (
              <button type="button" role="menuitem" className="app-menu-item" onClick={act(opened)}>
                {FOLLOWING_WORDS.read}
              </button>
            )}
            <div className="app-menu-separator" role="separator" />
            <button
              type="button"
              role="menuitem"
              className="app-menu-item"
              onClick={act(() => {
                unfollow(person)
              })}
            >
              Unfollow {personName(person)}
            </button>
          </div>
        </ContextMenu>
      )}
      {placing && (
        <MoveToPicker
          anchorEl={facts}
          blockIds={NO_PATH}
          parentId={null}
          placeholder={PLACE_WORDS.field}
          onMove={(under) => void placePublic(reference, name ?? '', under)}
          onClose={() => {
            setPlacing(false)
          }}
        />
      )}
    </div>
  )
}

interface PeopleProps {
  people: readonly NetworkPerson[]
  followed: Followed
  /** Whoever was followed since the page opened, the latest first: they lead the list, and it opens on them. */
  latest: readonly string[]
  unfollow: (person: NetworkPerson) => void
}

/** Everyone followed, one with nothing public included, each with the way to stop. */
function People({ people, followed, latest, unfollow }: PeopleProps) {
  const [open, setOpen] = useState(latest.length > 0)
  const [shownFor, setShownFor] = useState(latest)
  if (shownFor !== latest) {
    setShownFor(latest)
    setOpen(true)
  }
  const place = ({ person }: NetworkPerson): number => (latest.includes(person) ? latest.indexOf(person) : latest.length)
  const ordered = [...people].sort((a, b) => place(a) - place(b))
  const note = (person: NetworkPerson): string | undefined => {
    if (followed.away.includes(person)) return `Aleph can’t reach ${person.domain ?? 'their instance'} now.`
    return followed.nodes.some((node) => node.person === person) || followed.reading ? undefined : 'Nothing public yet.'
  }
  return (
    <section className="network-group">
      <Button
        variant="ghost"
        className="following-people"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open)
        }}
      >
        <Icon name={open ? 'chevron_down' : 'chevron_right'} size={16} />
        People you follow ({people.length.toLocaleString('en')})
      </Button>
      {open && (
        <ul className="network-list">
          {ordered.map((person) => (
            <li key={person.person} className="network-row network-request">
              <PersonLine name={personName(person)} handle={fullHandle(person)} note={note(person)} />
              <Button
                variant="text"
                onClick={() => {
                  unfollow(person)
                }}
              >
                Unfollow
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function FollowField({ page, onFollowed }: { page: NetworkPage; onFollowed: (person: string) => void }) {
  const [typed, setTyped] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const follow = async (): Promise<void> => {
    setProblem(null)
    const answer = await shareIpc.network({ do: 'find', typed })
    if (!answer.ok) setProblem(failureWords(answer.reason))
    else if (answer.person !== undefined) {
      setTyped('')
      const followed = await page.act({ do: 'follow', person: answer.person.person, on: true })
      if (followed.ok) onFollowed(answer.person.person)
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
    </>
  )
}

interface FollowingListProps {
  page: NetworkPage
  people: readonly NetworkPerson[]
  followed: Followed
  view: FollowingView
}

export function FollowingList({ page, people, followed, view }: FollowingListProps) {
  const [latest, setLatest] = useState<readonly string[]>([])
  const unfollow = (person: NetworkPerson): void => void page.act({ do: 'follow', person: person.person, on: false })
  const groups = arrange(followed.nodes, view)
  const empty = people.length === 0 ? FOLLOWING_WORDS.nobody : followed.reading ? null : FOLLOWING_WORDS.nothing
  return (
    <>
      <FollowField
        page={page}
        onFollowed={(person) => {
          setLatest((held) => [person, ...held.filter((one) => one !== person)])
        }}
      />
      {people.length > 0 && <People people={people} followed={followed} latest={latest} unfollow={unfollow} />}
      {groups.length === 0 && empty !== null && <EmptyState size="list">{empty}</EmptyState>}
      {groups.length > 0 && (
        <OutlinerShell collapseStorageKey={null} readOnly className="outliner following-outline">
          {groups.map(({ person, nodes }) => (
            <div key={person?.person ?? ''} role="group" aria-label={person === null ? 'Following' : personName(person)}>
              {person !== null && <div className="view-group-label">{personName(person)}</div>}
              {nodes.map((row) => (
                <FollowedRow key={row.node.reference.id} row={row} named={person === null} read={followed.read} unfollow={unfollow} />
              ))}
            </div>
          ))}
        </OutlinerShell>
      )}
    </>
  )
}
