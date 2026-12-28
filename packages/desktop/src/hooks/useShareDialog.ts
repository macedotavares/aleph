// What the Share window shows of one node and what it does
// (docs/plans/network.md, rules 1 to 5): the people named in it, who else can
// open it, its one link and what readers have of it. A node is shared by the
// first person named or the first audience chosen, never by opening the window.
//
// The node's details come from the window's store (`services/shared-nodes.ts`),
// which the main process keeps current. A call that changes them answers once
// the new state has reached the window, so a read after it sees the change.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { flattenOrgLabel } from '@aleph/org'
import { labelOf, type MemberRole, type NetworkAction, type NetworkPerson, type NodeAudience, type PublishPlan, type SharedNodeDetails } from '@aleph/shared'
import { failureWords } from '../lib/network-words.js'
import { shareIpc } from '../lib/shared-ipc.js'
import { shareFailure } from '../lib/sharing-words.js'
import { showToast } from '../lib/toast.js'
import { localDataService } from '../services/local-data-service.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { publishedCalls } from './usePublished.js'

/** A node's name as its page shows it, '' for one with none or one the index doesn't answer for. */
export async function nodeName(id: string): Promise<string> {
  try {
    const block = await localDataService.getBlock(id)
    return labelOf(block.content, block.kind, flattenOrgLabel).trim()
  } catch {
    // why: a window with no name for the node calls it "this node".
    return ''
  }
}

/** The shared node `id` as the window's store holds it, and the people this person knows, kept current. */
function useShared(id: string): SharedNodeDetails | null {
  const store = windowSharedNodes()
  useSyncExternalStore(store.subscribe, store.changes)
  return store.detailsOf(id) ?? null
}

export interface ShareWindow {
  name: string | null
  node: SharedNodeDetails | null
  /** The handle being typed, and the people it could mean among those shared with or followed. */
  typed: string
  type: (value: string) => void
  offers: NetworkPerson[]
  /** The person the handle named, waiting for a press to share: someone new. */
  found: NetworkPerson | null
  role: MemberRole
  setRole: (role: MemberRole) => void
  /** Why the last call didn't go through; null when it did. */
  problem: string | null
  busy: boolean
  /** Looks the typed handle up, or shares with the person found. */
  add: () => void
  pick: (person: NetworkPerson) => void
  act: (action: NetworkAction) => void
  setAudience: (audience: NodeAudience) => void
  /** What a release would send; null while it is read, or for a node that isn't public. */
  plan: PublishPlan | null
  release: () => void
  /** Everyone but the owner out, and the link and the public page closed. */
  stop: () => void
  copyLink: () => void
}

/** Shares the node when it isn't yet. Null when it is shared, else why it isn't. */
async function ensureShared(id: string): Promise<string | null> {
  if (windowSharedNodes().detailsOf(id) !== undefined) return null
  const made = await shareIpc.share(id)
  return made.ok ? null : (shareFailure(made.reason, 'share') ?? 'Aleph can’t reach the server that carries shared nodes. Try again in a moment.')
}

/** One call of Network's: null when it went through, else why it didn't. */
async function network(action: NetworkAction): Promise<string | null> {
  const answer = await shareIpc.network(action)
  return answer.ok ? null : failureWords(answer.reason)
}

/** Runs the window's jobs one at a time, with its buttons held, and keeps why the last one didn't go through. */
function useJobs() {
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const run = (job: () => Promise<string | null>): void => {
    if (busy) return
    setBusy(true)
    setProblem(null)
    void job()
      .catch(() => failureWords('failed'))
      .then((words) => {
        if (!alive.current) return
        setBusy(false)
        setProblem(words)
      })
  }
  return { problem, setProblem, busy, run }
}

type Jobs = ReturnType<typeof useJobs>

/** The field that names someone, and what it offers and finds. */
function useAddPerson(nodeId: string, node: SharedNodeDetails | null, { run, setProblem }: Jobs) {
  const [typed, setTyped] = useState('')
  const [found, setFound] = useState<NetworkPerson | null>(null)
  const [role, setRole] = useState<MemberRole>('edit')
  const inIt = new Set(node?.members.map((member) => member.person))
  const wanted = typed.trim().toLowerCase().replace(/^@/, '')
  const matches = (p: NetworkPerson): boolean => !inIt.has(p.person) && `${p.handle ?? ''} ${p.name ?? ''}`.toLowerCase().includes(wanted)
  const offers = found !== null || wanted === '' ? [] : windowSharedNodes().people().filter(matches).slice(0, 5)

  const shareWith = async (person: NetworkPerson): Promise<string | null> => {
    const refused = (await ensureShared(nodeId)) ?? (await network({ do: 'share', node: nodeId, person: person.person, role }))
    if (refused === null) {
      setTyped('')
      setFound(null)
    }
    return refused
  }

  const lookUp = async (): Promise<string | null> => {
    if (found !== null) return shareWith(found)
    const answer = await shareIpc.network({ do: 'find', typed })
    if (!answer.ok) return failureWords(answer.reason)
    if (answer.person === undefined) return failureWords('nobody')
    if (inIt.has(answer.person.person)) return `${answer.person.name ?? 'That person'} is in this node already.`
    // Someone new is shown first, with their whole handle: a second press shares.
    if (answer.person.known) return shareWith(answer.person)
    setFound(answer.person)
    return null
  }

  return {
    typed,
    type: (value: string) => {
      setTyped(value)
      setFound(null)
      setProblem(null)
    },
    offers,
    found,
    role,
    setRole,
    add: () => {
      if (typed.trim() !== '') run(lookUp)
    },
    pick: (person: NetworkPerson) => {
      run(() => shareWith(person))
    },
  }
}

/** Who else can open the node: the choice, the link, and what readers of a public node have. */
function useEveryoneElse(nodeId: string, audience: NodeAudience, { run }: Jobs) {
  const [plan, setPlan] = useState<PublishPlan | null>(null)
  const readPlan = useCallback(async () => {
    const read = await publishedCalls.plan(nodeId)
    setPlan(read.ok ? read.value : null)
  }, [nodeId])
  useEffect(() => {
    if (audience === 'everyone') void readPlan()
    else setPlan(null)
  }, [audience, readPlan])

  /** A public page comes down before the choice changes. */
  const openTo = async (next: NodeAudience): Promise<string | null> => {
    const refused = await ensureShared(nodeId)
    if (refused !== null) return refused
    if (audience === 'everyone' && next !== 'everyone' && plan !== null && plan.state !== 'new') {
      const down = await publishedCalls.unpublish(nodeId)
      if (!down.ok) return failureWords('failed')
    }
    return network({ do: 'audience', node: nodeId, audience: next })
  }

  return {
    plan,
    setAudience: (next: NodeAudience) => {
      run(() => openTo(next))
    },
    stop: () => {
      run(async () => (await openTo('people')) ?? (await network({ do: 'stop', node: nodeId })))
    },
    release: () => {
      run(async () => {
        const sent = await publishedCalls.send(nodeId)
        await readPlan()
        if (!sent.ok) return failureWords('failed')
        showToast(plan?.state === 'new' ? 'It’s public now' : 'Readers have your latest version')
        return null
      })
    },
    copyLink: () => {
      run(async () => {
        const refused = await ensureShared(nodeId)
        if (refused !== null) return refused
        const answer = await shareIpc.network({ do: 'link', node: nodeId })
        if (!answer.ok || answer.link === undefined) return failureWords(answer.ok ? 'failed' : answer.reason)
        await navigator.clipboard.writeText(answer.link)
        showToast('Link copied')
        return null
      })
    },
  }
}

export function useShareDialog(nodeId: string): ShareWindow {
  const node = useShared(nodeId)
  const [name, setName] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void nodeName(nodeId).then((read) => {
      if (live) setName(read)
    })
    return () => {
      live = false
    }
  }, [nodeId])
  const jobs = useJobs()
  return {
    name,
    node,
    problem: jobs.problem,
    busy: jobs.busy,
    ...useAddPerson(nodeId, node, jobs),
    ...useEveryoneElse(nodeId, node?.audience ?? 'people', jobs),
    act: (action) => {
      jobs.run(() => network(action))
    },
  }
}
