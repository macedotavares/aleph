// Following (docs/plans/network.md, rule 23): the people this person follows,
// and the nodes each of them made public.

import { useState } from 'react'
import { failureWords, fullHandle, personName } from '../lib/network-words.js'
import type { NetworkPage } from '../hooks/useNetwork.js'
import { shareIpc } from '../lib/shared-ipc.js'
import { Button } from './buttons/Button.js'
import { TextInput } from './buttons/TextInput.js'
import { EmptyState } from './EmptyState.js'
import { PersonLine } from './PersonLine.js'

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
          placeholder="@handle, or @handle@instance"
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
      <ul className="network-list">
        {following.map((person) => (
          <li key={person.person} className="network-row">
            <PersonLine name={personName(person)} handle={fullHandle(person)} />
            <Button onClick={() => void page.act({ do: 'follow', person: person.person, on: false })}>Unfollow</Button>
          </li>
        ))}
      </ul>
    </>
  )
}
