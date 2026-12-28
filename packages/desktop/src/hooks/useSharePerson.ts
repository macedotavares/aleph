// The Share window's field for someone's handle (docs/plans/network.md, rule
// 25). Typing offers the people this person shares with, from the window's
// store. Anyone else needs their exact handle, looked up at the instance when
// Share is pressed. Someone new is shown first, with their full handle, and a
// second press shares; someone known is shared with at once.

import { useEffect, useRef, useState } from 'react'
import type { NetworkAnswer, NetworkPerson, SharedNodeDetails, SharingResult } from '@aleph/shared'
import { inItAlready, networkFailure, personName } from '../lib/network-words.js'
import { shareIpc } from '../lib/shared-ipc.js'
import { windowSharedNodes } from '../services/shared-nodes.js'

/** How many people the field offers at a time. */
const OFFERS = 5

export interface SharePerson {
  typed: string
  type: (value: string) => void
  /** The people shared with before whom the words could mean. */
  offers: NetworkPerson[]
  /** Someone new, found by their handle: they wait for a second press. */
  found: NetworkPerson | null
  /** Why the last press didn't share; null once it did, or once the words change. */
  problem: string | null
  busy: boolean
  /** Looks the handle up, or shares with the person it found. */
  add: () => void
  pick: (person: NetworkPerson) => void
}

/** The people whose handle or name holds `typed`, without those in the node and those blocked. */
function offersFor(typed: string, inIt: ReadonlySet<string>): NetworkPerson[] {
  const wanted = typed.trim().toLowerCase().replace(/^@/, '')
  if (wanted === '') return []
  const isMeant = ({ handle, name }: NetworkPerson): boolean => (handle ?? '').includes(wanted) || (name ?? '').toLowerCase().includes(wanted)
  return windowSharedNodes()
    .people()
    .filter((person) => person.known && !person.blocked && !inIt.has(person.person) && isMeant(person))
    .slice(0, OFFERS)
}

/** `before` runs ahead of the first share: this person's name kept, where the window asked for it. */
export function useSharePerson(nodeId: string, node: SharedNodeDetails | null, before: () => Promise<SharingResult>): SharePerson {
  const [typed, setTyped] = useState('')
  const [found, setFound] = useState<NetworkPerson | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const inIt = new Set(node?.members.map((member) => member.person))

  /** Null once the person is in the node, else why they aren't. */
  const shareWith = async ({ person }: NetworkPerson): Promise<string | null> => {
    const named = await before()
    if (!named.ok) return networkFailure(named.reason)
    const answer: NetworkAnswer = await shareIpc.network({ do: 'share', node: nodeId, person, role: 'edit' })
    if (!answer.ok) return networkFailure(answer.reason)
    if (alive.current) {
      setTyped('')
      setFound(null)
    }
    return null
  }

  const lookUp = async (): Promise<string | null> => {
    const answer = await shareIpc.network({ do: 'find', typed })
    if (!answer.ok) return networkFailure(answer.reason)
    const { person } = answer
    if (person === undefined) return networkFailure('nobody')
    if (inIt.has(person.person)) return inItAlready(personName(person))
    if (person.known) return shareWith(person)
    if (alive.current) setFound(person)
    return null
  }

  const run = (job: () => Promise<string | null>): void => {
    if (busy) return
    setBusy(true)
    setProblem(null)
    void job()
      .catch(() => networkFailure('failed'))
      .then((words) => {
        if (!alive.current) return
        setBusy(false)
        setProblem(words)
      })
  }

  return {
    typed,
    type: (value) => {
      // What was found was found for the words before.
      setTyped(value)
      setFound(null)
      setProblem(null)
    },
    offers: found === null ? offersFor(typed, inIt) : [],
    found,
    problem,
    busy,
    add: () => {
      if (typed.trim() !== '') run(() => (found === null ? lookUp() : shareWith(found)))
    },
    pick: (person) => {
      run(() => shareWith(person))
    },
  }
}
