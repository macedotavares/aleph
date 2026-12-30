// What Network shows (docs/plans/network.md, rules 21 and 22): the nodes
// others shared with this person, the ones they share, the requests that wait
// for their word and the people they blocked, all from the window's store
// (`services/shared-nodes.ts`), which asks nothing; and the call its buttons
// make. Opening it has this person's inbox read, and again every 30 seconds
// while it shows, so what was shared with them a moment ago shows without a
// wait (docs/formats/instance-api.md, The inbox). Each read answers with the
// instance it couldn't reach, if any, which the page names. While this computer
// waits for another to approve it, it has no identity and so reads no inbox:
// the page takes that from the identity view the window keeps.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { NetworkAction, NetworkAnswer, NetworkPerson, NetworkRequest, SharedEnding, SharedNodeDetails } from '@aleph/shared'
import { answerFailure } from '../lib/network-words.js'
import { shareIpc } from '../lib/shared-ipc.js'
import { showToast } from '../lib/toast.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { useIdentity } from './useIdentity.js'
import { useLasting } from './useLasting.js'

export interface NetworkPage {
  withMe: SharedNodeDetails[]
  byMe: SharedNodeDetails[]
  /** From people this person shares with: listed under With me, where opening one is all it takes. */
  fresh: NetworkRequest[]
  /** From anyone else: they wait for a word. */
  requests: NetworkRequest[]
  blocked: NetworkPerson[]
  /** The relay out of reach for long enough to say it; null while every one answers. */
  away: string | null
  /** This person's own instance, which the last read of their inbox couldn't reach; null while it answers, and while `awaitingApproval`. */
  inboxAway: string | null
  /** This computer asked another of the person's computers to approve it, and the request is still alive. */
  awaitingApproval: boolean
  busy: boolean
  act: (action: NetworkAction) => Promise<NetworkAnswer>
}

/** How often the inbox is read while Network shows. */
const LOOK_EVERY_MS = 30_000

const byTitle = (a: { title: string }, b: { title: string }): number => a.title.localeCompare(b.title)

/** The requests from people this person hasn't shared with, which wait for a word. */
const strangers = (requests: readonly NetworkRequest[]): NetworkRequest[] => requests.filter((request) => !request.from.known)

/** Whether this computer's own request for approval is waiting: it has no identity yet, and the request hasn't run out. */
function useAwaitingApproval(): boolean {
  const view = useIdentity()
  return view.available && view.status === 'none' && view.request !== null && !view.request.expired
}

/** One call at a time: its buttons wait for it, and a toast says why one didn't go through. */
function useAct(): Pick<NetworkPage, 'busy' | 'act'> {
  const [busy, setBusy] = useState(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const act = useCallback(async (action: NetworkAction) => {
    setBusy(true)
    const answer = await shareIpc.network(action).catch((): NetworkAnswer => {
      // why: a call the main process threw at reads as one it refused, and the toast below says so.
      return { ok: false, reason: 'failed' }
    })
    if (alive.current) setBusy(false)
    if (!answer.ok) showToast(answerFailure(answer.reason), [], { failed: true })
    return answer
  }, [])
  return { busy, act }
}

export function useNetwork(): NetworkPage {
  const store = windowSharedNodes()
  useSyncExternalStore(store.subscribe, store.changes)
  const [inboxAway, setInboxAway] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    const look = (): void => {
      void shareIpc
        .network({ do: 'look' })
        .then((answer) => {
          if (alive) setInboxAway(answer.ok ? (answer.inboxAway ?? null) : null)
        })
        .catch(() => {
          // why: with no identity or no workspace there is no inbox to read, and the page says so itself.
        })
    }
    look()
    const again = setInterval(look, LOOK_EVERY_MS)
    return () => {
      alive = false
      clearInterval(again)
    }
  }, [])
  const nodes = [...store.nodes()].sort(byTitle)
  const requests = store.requests()
  const down = nodes.find((node) => !node.online)?.relay ?? null
  const away = useLasting(down !== null)
  const awaitingApproval = useAwaitingApproval()
  return {
    withMe: nodes.filter((node) => node.owner !== node.you),
    byMe: nodes.filter((node) => node.owner === node.you),
    fresh: requests.filter((request) => request.from.known).sort(byTitle),
    requests: strangers(requests).sort(byTitle),
    blocked: store.people().filter((person) => person.blocked),
    away: away ? down : null,
    // The instance's line can't be acted on from here before the approval, so the approval's line stands alone.
    inboxAway: awaitingApproval ? null : inboxAway,
    awaitingApproval,
    ...useAct(),
  }
}

/** What the main process says of `node` where someone else shares it with this person; null for any other node. */
export function useSharedWithYou(node: string): SharedNodeDetails | null {
  const store = windowSharedNodes()
  const details = useSyncExternalStore(store.subscribe, () => store.detailsOf(node))
  return details === undefined || details.owner === details.you ? null : details
}

/** The copy this person keeps of `node`, which is no longer shared with them; null for any other node. */
export function useEndedCopy(node: string): SharedEnding | null {
  const store = windowSharedNodes()
  return useSyncExternalStore(store.subscribe, () => store.endedOf(node) ?? null)
}

/** How many nodes wait to be opened, whoever shares them (Miguel's word, 2026-12-29), for the sidebar. */
export function useRequestCount(): number {
  const store = windowSharedNodes()
  return useSyncExternalStore(store.subscribe, () => store.requests().length)
}
