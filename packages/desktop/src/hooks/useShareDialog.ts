// What the Share window shows of one node and what it does
// (docs/plans/network.md, rules 1 to 5): the people named in it, who else can
// open it, its one link and what readers have of it. A node is shared by the
// first person named or a link that opens it, never by opening the window. A
// node that only has readers stays an ordinary one of this person's (rule 12):
// its audience is whether it is public now, which publishing knows.
//
// Who else can open it is chosen here and holds from Done, the release to
// everyone included (backlog #2172). Cancel and Escape leave it as it was.
//
// The node's details come from the window's store (`services/shared-nodes.ts`),
// which the main process keeps current. A call that changes them answers once
// the new state has reached the window, so a read after it sees the change.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { flattenOrgLabel } from '@aleph/org'
import {
  labelOf,
  type MemberRole,
  type NetworkAction,
  type NetworkPerson,
  type NodeAudience,
  type PublicKeyHex,
  type PublishPlan,
  type SharedNodeDetails,
} from '@aleph/shared'
import { failureWords, keepWords, NOT_SENT, removeWords, STOP_WORDS } from '../lib/network-words.js'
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

/** Something the window asks before it acts: what it does either way, and Cancel. */
export interface ShareQuestion {
  title: string
  body: string
  yes: { label: string; run: () => void }
  no?: { label: string; run: () => void }
}

export interface ShareWindow {
  question: ShareQuestion | null
  /** Back to the window with nothing done. */
  unask: () => void
  remove: (person: PublicKeyHex, name: string) => void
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
  audience: NodeAudience
  setAudience: (audience: NodeAudience) => void
  /** The choice waits for Done. */
  pending: boolean
  /** Shares with whoever is still in the field, then makes the choice hold, and closes when nothing is left to ask or say. */
  done: (close: () => void) => void
  /** What a release would send; null while it is read, and for a node that isn't public. */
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

/** Runs the window's jobs one at a time, with its buttons held, and keeps why the last one didn't go through and what it asks first. */
function useJobs() {
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [question, ask] = useState<ShareQuestion | null>(null)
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
    ask(null)
    void job()
      .catch(() => failureWords('failed'))
      .then((words) => {
        if (!alive.current) return
        setBusy(false)
        setProblem(words)
      })
  }
  return { problem, setProblem, busy, run, question, ask }
}

type Jobs = ReturnType<typeof useJobs>

/** The field that names someone, and what it offers and finds. */
function useAddPerson(nodeId: string, node: SharedNodeDetails | null, audience: NodeAudience, { run, setProblem }: Jobs) {
  const [typed, setTyped] = useState('')
  const [found, setFound] = useState<NetworkPerson | null>(null)
  const [role, setRole] = useState<MemberRole>('edit')
  const inIt = new Set(node?.members.map((member) => member.person))
  const wanted = typed.trim().toLowerCase().replace(/^@/, '')
  const matches = (p: NetworkPerson): boolean => !inIt.has(p.person) && `${p.handle ?? ''} ${p.name ?? ''}`.toLowerCase().includes(wanted)
  const offers =
    found !== null || wanted === ''
      ? []
      : windowSharedNodes()
          .people()
          .filter((person) => !person.blocked && matches(person))
          .slice(0, 5)

  const shareWith = async (person: NetworkPerson): Promise<string | null> => {
    const refused =
      (await ensureShared(nodeId)) ??
      // Public before it had people: from here on the node says so to them.
      (node === null && audience === 'everyone' ? await network({ do: 'audience', node: nodeId, audience, keep: false }) : null) ??
      (await network({ do: 'share', node: nodeId, person: person.person, role }))
    if (refused === null) {
      setTyped('')
      setFound(null)
    }
    return refused
  }

  /** Why the typed person isn't in it, '' while their name waits to be read, null once they are in. */
  const lookUp = async (): Promise<string | null> => {
    if (found !== null) return shareWith(found)
    const answer = await shareIpc.network({ do: 'find', typed })
    if (!answer.ok) return failureWords(answer.reason)
    if (answer.person === undefined) return failureWords('nobody')
    if (inIt.has(answer.person.person)) return `${answer.person.name ?? 'That person'} is in this node already.`
    // Someone new is shown first, with their whole handle: a second press shares.
    if (answer.person.known) return shareWith(answer.person)
    setFound(answer.person)
    return ''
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
      if (typed.trim() !== '')
        run(async () => {
          const words = await lookUp()
          return words === '' ? null : words
        })
    },
    /** Whoever is still in the field, shared with before the window closes: as `lookUp` answers. */
    addTyped: async (): Promise<string | null> => (typed.trim() === '' ? null : lookUp()),
    pick: (person: NetworkPerson) => {
      run(() => shareWith(person))
    },
  }
}

/** What a release would send, read while `asks` holds and again after each one. */
function usePlan(nodeId: string, asks: boolean) {
  const [plan, setPlan] = useState<PublishPlan | null>(null)
  const readPlan = useCallback(async () => {
    const read = await publishedCalls.plan(nodeId)
    setPlan(read.ok ? read.value : null)
  }, [nodeId])
  useEffect(() => {
    if (asks) void readPlan()
    else setPlan(null)
  }, [asks, readPlan])
  return { plan, readPlan }
}

/** The node's one link, copied: null, or why it wasn't. */
async function copyNodeLink(nodeId: string): Promise<string | null> {
  const refused = await ensureShared(nodeId)
  if (refused !== null) return refused
  const answer = await shareIpc.network({ do: 'link', node: nodeId })
  if (!answer.ok || answer.link === undefined) return failureWords(answer.ok ? 'failed' : answer.reason)
  await navigator.clipboard.writeText(answer.link)
  showToast('Link copied')
  return null
}

/** Who else can open the node: the choice, the link, and what readers of a public node have. */
function useEveryoneElse(nodeId: string, node: SharedNodeDetails | null, { run, ask }: Jobs) {
  const [chosen, setChosen] = useState<NodeAudience | null>(null)
  const { plan, readPlan } = usePlan(nodeId, node === null || node.audience === 'everyone' || chosen === 'everyone')
  const isPublic = plan !== null && plan.state !== 'new'
  const held = node?.audience ?? (isPublic ? 'everyone' : 'people')
  const audience = chosen ?? held
  const pending = audience !== held

  /** The node as it is now: Done may just have shared it with someone. */
  const now = () => windowSharedNodes().detailsOf(nodeId)

  const send = async (): Promise<string | null> => {
    const sent = await publishedCalls.send(nodeId)
    await readPlan()
    return sent.ok ? null : isPublic ? NOT_SENT.changes : NOT_SENT.first
  }

  /** The choice, made to hold. A public page comes down first, and one that can't go up leaves the node as it was. */
  const openTo = async (next: NodeAudience, keep = false): Promise<string | null> => {
    if (held === 'everyone' && next !== 'everyone' && isPublic) {
      const down = await publishedCalls.unpublish(nodeId)
      if (!down.ok) return failureWords('failed')
      await readPlan()
    }
    if (now() !== undefined || (next !== 'everyone' && next !== 'people')) {
      const refused = (await ensureShared(nodeId)) ?? (await network({ do: 'audience', node: nodeId, audience: next, keep }))
      if (refused !== null) return refused
    }
    if (next === 'everyone' && !isPublic) {
      const refused = await send()
      if (refused !== null) {
        if (now() !== undefined) await network({ do: 'audience', node: nodeId, audience: held, keep: true })
        return refused
      }
      showToast('It’s public now')
    }
    setChosen(null)
    return null
  }

  /** Runs `after` once the choice holds, asking first about the people the old one let in. */
  const settle = (before: () => Promise<string | null>, after: () => Promise<string | null>): void => {
    const came = pending
      ? (node?.members ?? []).filter((member) => member.byLink === true).map((member) => member.name ?? member.handle ?? 'Someone without a name')
      : []
    const change = (keep: boolean) => () => {
      run(async () => {
        const refused = (await before()) ?? (pending ? await openTo(audience, keep) : null)
        return refused === null ? after() : refused === '' ? null : refused
      })
    }
    if (came.length > 0 && audience !== 'link-edit') ask(keepQuestion(came, audience, change))
    else change(false)()
  }

  return {
    plan: audience === 'everyone' ? plan : null,
    audience,
    held,
    pending,
    setAudience: setChosen,
    settle,
    stop: () => {
      ask({
        ...STOP_WORDS,
        yes: {
          label: 'Stop sharing',
          run: () => {
            run(async () => (await openTo('people')) ?? (now() === undefined ? null : await network({ do: 'stop', node: nodeId })))
          },
        },
      })
    },
    release: () => {
      run(async () => {
        const refused = audience === 'link-view' ? await network({ do: 'release', node: nodeId }) : await send()
        if (refused === null) showToast('Readers have your latest version')
        return refused
      })
    },
    copyLink: () => {
      // A public page's address is known before the page is up, and a copy never publishes.
      if (audience === 'everyone' && plan !== null && plan.address !== null && (pending || node === null)) {
        const { address } = plan
        run(async () => {
          await navigator.clipboard.writeText(address)
          showToast(pending ? 'Link copied. It opens once you press Done.' : 'Link copied')
          return null
        })
        return
      }
      settle(
        () => Promise.resolve(null),
        () => copyNodeLink(nodeId),
      )
    },
  }
}

/** Whether to keep the people who came by the link, asked when it stops giving them what they have (rule 5). */
function keepQuestion(came: readonly string[], next: NodeAudience, change: (keep: boolean) => () => void): ShareQuestion {
  const words = keepWords(came, next)
  return { title: words.title, body: words.body, yes: { label: words.yes, run: change(true) }, no: { label: words.no, run: change(false) } }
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
  const { held, settle, ...everyone } = useEveryoneElse(nodeId, node, jobs)
  const { addTyped, ...adding } = useAddPerson(nodeId, node, held, jobs)
  return {
    name,
    node,
    problem: jobs.problem,
    busy: jobs.busy,
    ...adding,
    ...everyone,
    done: (close) => {
      settle(addTyped, () => {
        close()
        return Promise.resolve(null)
      })
    },
    question: jobs.question,
    unask: () => {
      jobs.ask(null)
    },
    remove: (person, called) => {
      const out = (reset: boolean) => () => {
        jobs.run(() => network({ do: 'remove', node: nodeId, person, reset }))
      }
      if (node?.audience !== 'link-edit' && node?.audience !== 'link-view') out(false)()
      else {
        const words = removeWords(called)
        jobs.ask({ title: words.title, body: words.body, yes: { label: words.yes, run: out(true) }, no: { label: words.no, run: out(false) } })
      }
    },
    act: (action) => {
      jobs.run(() => network(action))
    },
  }
}
