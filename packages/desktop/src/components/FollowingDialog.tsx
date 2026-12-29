// The people this person follows (docs/plans/network.md, rule 23; backlog
// #2200), in a window of their own: Public lists nodes, and whom you follow is
// asked when someone joins or leaves the list. The field follows someone by
// their handle, and whoever was just followed comes first. "Follow someone…"
// opens it from anywhere.

import { useState } from 'react'
import type { NetworkPerson } from '@aleph/shared'
import { useFollowed, type Followed } from '../hooks/useFollowing.js'
import { followedBy, useNetwork, type NetworkPage } from '../hooks/useNetwork.js'
import { failureWords, FOLLOWING_WORDS, fullHandle, HANDLE_PLACEHOLDER, personName, publicNodes } from '../lib/network-words.js'
import { shareIpc } from '../lib/shared-ipc.js'
import '../styles/network.css'
import { Button } from './buttons/Button.js'
import { TextInput } from './buttons/TextInput.js'
import { ConfirmDialog } from './ConfirmDialog.js'
import { PersonLine } from './PersonLine.js'

/** Follows whoever has the handle typed. */
export function FollowField({ page, onFollowed, focus = false }: { page: NetworkPage; onFollowed?: (person: string) => void; focus?: boolean }) {
  const [typed, setTyped] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const follow = async (): Promise<void> => {
    setProblem(null)
    const answer = await shareIpc.network({ do: 'find', typed })
    if (!answer.ok) setProblem(failureWords(answer.reason))
    else if (answer.person !== undefined) {
      setTyped('')
      const followed = await page.act({ do: 'follow', person: answer.person.person, on: true })
      if (followed.ok) onFollowed?.(answer.person.person)
    }
  }
  return (
    <div className="share-part">
      <div className="share-add network-follow">
        <TextInput
          aria-label="Follow someone"
          placeholder={HANDLE_PLACEHOLDER}
          value={typed}
          autoFocus={focus}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            setTyped(e.target.value)
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            void follow()
          }}
        />
        <Button disabled={typed.trim() === ''} onClick={() => void follow()}>
          Follow
        </Button>
      </div>
      {problem !== null && <p className="share-line">{problem}</p>}
    </div>
  )
}

/** What the list says of someone: how many public nodes they have, or that their instance doesn't answer. */
function noteOf(person: NetworkPerson, followed: Followed): string | undefined {
  if (followed.away.includes(person)) return `Aleph can’t reach ${person.domain ?? 'their instance'} now`
  const count = followed.nodes.filter((row) => row.person === person && row.node.gone !== true).length
  return count > 0 || !followed.reading ? publicNodes(count) : undefined
}

export function FollowingDialog({ onClose }: { onClose: () => void }) {
  const page = useNetwork()
  const people = followedBy(page)
  const followed = useFollowed(people)
  const [latest, setLatest] = useState<readonly string[]>([])
  const place = ({ person }: NetworkPerson): number => (latest.includes(person) ? latest.indexOf(person) : latest.length)
  const ordered = [...people].sort((a, b) => place(a) - place(b) || personName(a).localeCompare(personName(b)))
  return (
    <ConfirmDialog
      wide
      title={FOLLOWING_WORDS.people}
      body={
        <div className="share-part">
          <FollowField
            page={page}
            focus
            onFollowed={(person) => {
              setLatest((held) => [person, ...held.filter((one) => one !== person)])
            }}
          />
          <ul className="share-people following-list" aria-label={FOLLOWING_WORDS.people}>
            {ordered.map((person) => (
              <li key={person.person} className="share-person">
                <PersonLine name={personName(person)} handle={[fullHandle(person), noteOf(person, followed)].filter((part) => part != null).join(' · ')} />
                <Button variant="text" onClick={() => void page.act({ do: 'follow', person: person.person, on: false })}>
                  Unfollow
                </Button>
              </li>
            ))}
          </ul>
        </div>
      }
      confirmLabel="Done"
      cancelLabel={null}
      focusConfirm={false}
      onConfirm={onClose}
      onCancel={onClose}
    />
  )
}
