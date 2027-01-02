// Who can open a node beside the people named in it, for the Share window
// (docs/plans/network.md, rule 1; docs/plans/network-2-links.md, 2a step 4 and
// 2b step 5): no one, anyone with its link, who can view what was last
// released or edit the node, or everyone, who can view what was last
// released. The link's own part is `useShareLink`'s.
//
// A node is public or has an open link, never both, and a press that goes from
// one to the other closes the first before it opens the second, so a stop
// between them leaves the node open to fewer people than was asked for.
//
// A choice is only a choice until the window's one button is pressed (backlog
// #2172): `commit` makes it hold, and a window cancelled leaves the node as it
// was. Once the node is public, later versions go out by `release` alone.
//
// What a release would send is read from the notes only for a node that is
// public or is about to be, since reading it walks the whole node.

import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  LinkWait,
  NetworkAnswer,
  NetworkFailure,
  NodeAudience,
  PublishedView,
  PublishingResult,
  PublishPlan,
  SharedNodeDetails,
  UnpublishPlan,
} from '@aleph/shared'
import { networkFailure } from '../lib/network-words.js'
import { PARTIAL_LINE, failureLine } from '../lib/published-words.js'
import { localDataService } from '../services/local-data-service.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { publishedCalls, usePublishedView } from './usePublished.js'
import { isByLink, readLink, useShareLink, type ShareLink } from './useShareLink.js'

type Refusal = Extract<PublishingResult<unknown>, { ok: false }>

export interface ShareEveryone {
  /** Who can open it, as the window shows it now. */
  to: NodeAudience
  /** Everyone can view it, as the window shows it now. */
  open: boolean
  choose: (to: NodeAudience) => void
  /** The press lets in someone who can't open the node now. */
  gives: boolean
  link: ShareLink
  /** The link, for a press that copies or opens it; null where it couldn't be read, which `failure` tells. */
  readLink: () => Promise<string | null>
  /** What the link waits for now, whatever it was as the window last drew. */
  stillWaits: () => LinkWait | null
  /** The choice differs from what holds, so it waits for the window's button. */
  pending: boolean
  /** What a release would send, and where; null while it is read, and for a node that isn't public or about to be. */
  plan: PublishPlan | null
  /** The press stops the node being public. */
  shuts: boolean
  /** What stops being public, while that waits; null otherwise. */
  closing: UnpublishPlan | null
  /** How far the release that is going out has got; null before its first report. */
  progress: PublishedView['progress']
  /** A release or a take-down runs: nothing else in the window can be pressed. */
  busy: boolean
  /** The choice can be made to hold now: what it does has been read and is on screen. */
  canCommit: boolean
  /** Makes the choice hold; answers whether it does. */
  commit: () => Promise<boolean>
  release: (quiet: boolean) => void
  /** Gives whoever reads by the link the node as it is now. */
  releaseToLink: () => void
  stop: () => void
  /** Why the last call didn't go through. */
  failure: string | null
  view: PublishedView
}

/** The refusal's line, with the instance's own limits for `over-quota`; null for one that needs a handle first. */
export async function publishingRefusal(refused: Refusal): Promise<string | null> {
  if (refused.partial === true) return PARTIAL_LINE
  if (refused.reason !== 'over-quota' || refused.domain === undefined) return failureLine(refused)
  const seen = await publishedCalls.look(refused.domain)
  return failureLine(refused, seen.ok ? seen.value.limits : undefined)
}

/** Whether the node is public, by the mark its own notes hold; undefined while it is read. */
function useHeld(nodeId: string) {
  const [held, setHeld] = useState<boolean | undefined>(undefined)
  useEffect(() => {
    let live = true
    void localDataService
      .getBlock(nodeId)
      .then((block) => block.published !== undefined)
      .catch(() => {
        // why: a node the index doesn't answer for shows as open to no one, and a release of it is refused with why.
        return false
      })
      .then((isPublic) => {
        if (live) setHeld(isPublic)
      })
    return () => {
      live = false
    }
  }, [nodeId])
  return [held, setHeld] as const
}

/** What a release of the node would send, while it is public or about to be, and what would stop being public, while that waits. */
function usePublicPlans(
  nodeId: string,
  { open, shuts }: { open: boolean; shuts: boolean },
  refuse: (refused: Refusal) => Promise<void>,
  alive: { readonly current: boolean },
) {
  const [plan, setPlan] = useState<PublishPlan | null>(null)
  const [closing, setClosing] = useState<UnpublishPlan | null>(null)
  const readPlan = useCallback(async () => {
    const read = await publishedCalls.plan(nodeId)
    if (!alive.current) return
    if (read.ok) setPlan(read.value)
    else await refuse(read)
  }, [nodeId, refuse, alive])
  useEffect(() => {
    if (open) void readPlan()
  }, [open, readPlan])
  useEffect(() => {
    if (!shuts) return
    void publishedCalls.unpublishPlan(nodeId).then(async (read) => {
      if (!alive.current) return
      if (read.ok) setClosing(read.value)
      else await refuse(read)
    })
  }, [shuts, nodeId, refuse, alive])
  return { plan, closing, readPlan }
}

/** How many each choice lets do how much, for whether a press gives something. */
const REACH: Record<NodeAudience, number> = { people: 0, 'link-view': 1, everyone: 2, 'link-edit': 3 }

/** Why the last call didn't go through, and whether the window is still there to say it. One that needs a handle first goes to the set-up. */
function useRefusals(onNeedsHandle: (domain: string | undefined) => void) {
  const [failure, setFailure] = useState<string | null>(null)
  const alive = useRef(true)
  const needsHandle = useRef(onNeedsHandle)
  needsHandle.current = onNeedsHandle
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const refuse = useCallback(async (refused: Refusal) => {
    const line = await publishingRefusal(refused)
    if (!alive.current) return
    if (line === null) needsHandle.current(refused.domain)
    else setFailure(line)
  }, [])
  const refuseLink = (reason: NetworkFailure) => {
    if (reason === 'no-handle') needsHandle.current(undefined)
    else setFailure(networkFailure(reason))
  }
  return { alive, failure, setFailure, refuse, refuseLink }
}

/** The calls a press makes, each answering whether it went through. */
interface Calls {
  unpublish: () => Promise<boolean>
  link: (to: Exclude<NodeAudience, 'everyone'>) => Promise<boolean>
  send: () => Promise<boolean>
}

/** Closes what holds now, then opens what was chosen; answers whether all of it went through. */
async function move({ to, shuts, link }: Pick<ShareEveryone, 'to' | 'shuts' | 'link'>, calls: Calls): Promise<boolean> {
  if (shuts && !(await calls.unpublish())) return false
  if (to !== 'everyone') return (link.held === to && !link.reset) || calls.link(to)
  return (link.held === 'people' || (await calls.link('people'))) && calls.send()
}

/** `onNeedsHandle` runs when the instance holds no handle of this person's, whom the set-up asks for one. */
export function useShareEveryone(
  nodeId: string,
  node: SharedNodeDetails | null,
  onNeedsHandle: (domain: string | undefined) => void,
): ShareEveryone & { ready: boolean } {
  const view = usePublishedView()
  const [isPublic, setPublic] = useHeld(nodeId)
  const { commit: commitLink, release: releaseLink, ...link } = useShareLink(nodeId, node)
  const [chosen, setChosen] = useState<NodeAudience | null>(null)
  const [busy, setBusy] = useState(false)
  const { alive, failure, setFailure, refuse, refuseLink } = useRefusals(onNeedsHandle)
  const held: NodeAudience = isPublic === true ? 'everyone' : link.held
  const to = chosen ?? held
  const open = to === 'everyone'
  const pending = isPublic !== undefined && (to !== held || link.reset)
  const shuts = isPublic === true && !open

  const { plan, closing, readPlan } = usePublicPlans(nodeId, { open, shuts }, refuse, alive)

  /** Runs one call of publishing's, with the window held meanwhile; answers whether it went through. */
  const run = async (call: () => Promise<PublishingResult<unknown>>): Promise<boolean> => {
    setBusy(true)
    setFailure(null)
    const done = await call()
    if (alive.current) setBusy(false)
    if (!done.ok) await refuse(done)
    return done.ok
  }

  /** Runs one call for the link, with the window held meanwhile; answers whether it went through. */
  const runLink = async (call: () => Promise<NetworkAnswer>): Promise<boolean> => {
    setBusy(true)
    setFailure(null)
    const answer = await call()
    if (!alive.current) return answer.ok
    setBusy(false)
    if (!answer.ok) refuseLink(answer.reason)
    return answer.ok
  }

  const calls: Calls = {
    unpublish: async () => {
      const went = await run(() => publishedCalls.unpublish(nodeId))
      if (went && alive.current) setPublic(false)
      return went
    },
    link: (setting) => runLink(() => commitLink(setting)),
    send: () => run(() => publishedCalls.send(nodeId)),
  }

  const commit = async (): Promise<boolean> => {
    if (!pending) return true
    const went = await move({ to, shuts, link }, calls)
    if (went && alive.current) {
      setPublic(open)
      setChosen(null)
    }
    return went
  }

  return {
    ready: isPublic !== undefined,
    to,
    open,
    gives: pending && REACH[to] > REACH[held],
    link,
    readLink: async () => {
      const read = await readLink(nodeId)
      if ('link' in read) return read.link
      if (alive.current) setFailure(read.failure)
      return null
    },
    choose: (next) => {
      setFailure(null)
      if (!isByLink(next)) link.setReset(false)
      setChosen(next)
    },
    pending,
    plan: open ? plan : null,
    stillWaits: () => windowSharedNodes().detailsOf(nodeId)?.linkWaits ?? null,
    shuts,
    closing: shuts ? closing : null,
    progress: view.progress?.root === nodeId ? view.progress : null,
    busy,
    canCommit: !busy && (open ? plan !== null && plan.takenDown === null : !shuts || closing !== null),
    commit,
    release: (quiet) => {
      void run(() => publishedCalls.send(nodeId, quiet)).then(() => readPlan())
    },
    releaseToLink: () => void runLink(releaseLink),
    stop: () => void publishedCalls.cancel(),
    failure,
    view,
  }
}
