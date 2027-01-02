// The Share window's field for someone's handle (docs/plans/network.md, rule
// 25; backlog #2182). Typing offers the people this person shares with, from
// the window's store, and once the typing rests the handle is looked up at the
// instance. Enter or a click puts someone in the window's list, not shared
// yet: they wait there, with anyone else named, for the window's one Share.

import { useEffect, useRef, useState } from 'react'
import type { NetworkPerson, SharedNodeDetails } from '@aleph/shared'
import { fullHandle, inItAlready, namedAlready, networkFailure, personName } from '../lib/network-words.js'
import { shareIpc } from '../lib/shared-ipc.js'
import { windowSharedNodes } from '../services/shared-nodes.js'

/** How many people the field offers at a time. */
const OFFERS = 5
/** How long the typing rests before the handle is looked up, in milliseconds. */
export const LOOKS_AFTER_MS = 400

export interface SharePerson {
  typed: string
  type: (value: string) => void
  /** The people the words could mean: whoever the handle names, then people shared with before. */
  offers: NetworkPerson[]
  /** Whom Enter adds with no look-up, where the words already say. */
  meant: NetworkPerson | undefined
  /** Why the words name nobody to add; null once they do, or once they change. */
  problem: string | null
  /** Enter: adds the person the words mean, looked up first where that isn't known yet. */
  enter: () => void
  pick: (person: NetworkPerson) => void
  /** The people added, who wait for Share. */
  picked: NetworkPerson[]
  unpick: (person: string) => void
}

const bare = (typed: string): string => typed.trim().toLowerCase().replace(/^@/, '')

/** The people whose handle or name holds `typed`, without those in `out`, those blocked, and those with no handle, whom no invitation reaches. */
function offersFor(typed: string, out: ReadonlySet<string>): NetworkPerson[] {
  const wanted = bare(typed)
  if (wanted === '') return []
  const isMeant = ({ handle, name }: NetworkPerson): boolean => (handle ?? '').includes(wanted) || (name ?? '').toLowerCase().includes(wanted)
  return windowSharedNodes()
    .people()
    .filter((person) => person.known && !person.blocked && person.handle !== null && !out.has(person.person) && isMeant(person))
    .slice(0, OFFERS)
}

/** Whom `typed` means with no look-up: whoever is offered by that full handle, or, typed as a name, the one person it could mean. */
function meantBy(typed: string, offers: readonly NetworkPerson[]): NetworkPerson | undefined {
  if (typed.trim().startsWith('@')) return offers.find((person) => fullHandle(person) === `@${bare(typed)}`)
  return offers.length === 1 ? offers[0] : undefined
}

export function useSharePerson(node: SharedNodeDetails | null): SharePerson {
  const [typed, setTyped] = useState('')
  const [found, setFound] = useState<NetworkPerson | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [picked, setPicked] = useState<NetworkPerson[]>([])
  /** The last look-up's turn: an answer to words that have changed since is dropped, as is one that comes after the window closed. */
  const turn = useRef(0)
  const rest = useRef<number | undefined>(undefined)
  const forget = () => {
    turn.current++
    window.clearTimeout(rest.current)
  }
  useEffect(() => forget, [])

  const inIt = new Set(node?.members.map((member) => member.person))
  const named = new Set(picked.map(({ person }) => person))
  const known = offersFor(typed, new Set([...inIt, ...named]))
  const offers = found === null ? known : [found, ...known.filter(({ person }) => person !== found.person)].slice(0, OFFERS)

  const meant = found ?? meantBy(typed, known)

  /** Whoever `value` names at the instance, or why nobody to add. */
  const lookUp = async (value: string): Promise<NetworkPerson | string> => {
    const answer = await shareIpc.network({ do: 'find', typed: value }).catch(() => ({ ok: false, reason: 'failed' }) as const)
    if (!answer.ok) return networkFailure(answer.reason)
    const { person } = answer
    if (person === undefined) return networkFailure('nobody')
    if (inIt.has(person.person)) return inItAlready(personName(person))
    return named.has(person.person) ? namedAlready(personName(person)) : person
  }

  /** Looks `value` up, then hands on whoever it named, or why nobody, unless the words changed meanwhile. */
  const ask = (value: string, then: (answer: NetworkPerson | string) => void): void => {
    forget()
    const mine = turn.current
    void lookUp(value).then((answer) => {
      if (mine === turn.current) then(answer)
    })
  }

  const write = (value: string) => {
    forget()
    setTyped(value)
    setFound(null)
    setProblem(null)
  }
  const pick = (person: NetworkPerson) => {
    write('')
    setPicked((held) => (held.some((one) => one.person === person.person) ? held : [...held, person]))
  }

  return {
    typed,
    type: (value) => {
      write(value)
      if (bare(value) === '') return
      rest.current = window.setTimeout(() => {
        ask(value, (answer) => {
          if (typeof answer !== 'string') setFound(answer)
          // A name half typed is no handle, and the people it could mean are on offer already.
          else if (offersFor(value, new Set([...inIt, ...named])).length === 0) setProblem(answer)
        })
      }, LOOKS_AFTER_MS)
    },
    offers,
    meant,
    problem,
    enter: () => {
      if (bare(typed) === '') return
      if (meant !== undefined) pick(meant)
      else
        ask(typed, (answer) => {
          if (typeof answer === 'string') setProblem(answer)
          else pick(answer)
        })
    },
    pick,
    picked,
    unpick: (person) => {
      setPicked((held) => held.filter((one) => one.person !== person))
    },
  }
}
