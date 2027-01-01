// Who can open a node beside the people named in it, for the Share window
// (docs/plans/network.md, rule 1; docs/plans/network-2-links.md, 2a step 4).
// Today that is no one, or everyone, who can view what was last released; the
// two choices by link come with 2b.
//
// A choice is only a choice until the window's one button is pressed (backlog
// #2172): `commit` makes it hold, and a window cancelled leaves the node as it
// was. Once the node is public, later versions go out by `release` alone.
//
// What a release would send is read from the notes only for a node that is
// public or is about to be, since reading it walks the whole node.

import { useCallback, useEffect, useRef, useState } from 'react'
import type { PublishedView, PublishingResult, PublishPlan, UnpublishPlan } from '@aleph/shared'
import { PARTIAL_LINE, failureLine } from '../lib/published-words.js'
import { localDataService } from '../services/local-data-service.js'
import { publishedCalls, usePublishedView } from './usePublished.js'

type Refusal = Extract<PublishingResult<unknown>, { ok: false }>

export interface ShareEveryone {
  /** Everyone can view it, as the window shows it now. */
  open: boolean
  choose: (open: boolean) => void
  /** The choice differs from what holds, so it waits for the window's button. */
  pending: boolean
  /** What a release would send, and where; null while it is read, and for a node that isn't public or about to be. */
  plan: PublishPlan | null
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

/** `onNeedsHandle` runs when the instance holds no handle of this person's, whom the set-up asks for one. */
export function useShareEveryone(nodeId: string, onNeedsHandle: (domain: string | undefined) => void): ShareEveryone & { ready: boolean } {
  const view = usePublishedView()
  const [held, setHeld] = useHeld(nodeId)
  const [chosen, setChosen] = useState<boolean | null>(null)
  const [plan, setPlan] = useState<PublishPlan | null>(null)
  const [closing, setClosing] = useState<UnpublishPlan | null>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const alive = useRef(true)
  const needsHandle = useRef(onNeedsHandle)
  needsHandle.current = onNeedsHandle
  const open = chosen ?? held ?? false
  const pending = held !== undefined && open !== held
  const shuts = pending && !open

  const refuse = useCallback(async (refused: Refusal) => {
    const line = await publishingRefusal(refused)
    if (!alive.current) return
    if (line === null) needsHandle.current(refused.domain)
    else setFailure(line)
  }, [])
  const readPlan = useCallback(async () => {
    const read = await publishedCalls.plan(nodeId)
    if (!alive.current) return
    if (read.ok) setPlan(read.value)
    else await refuse(read)
  }, [nodeId, refuse])

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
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
  }, [shuts, nodeId, refuse])

  /** Runs one call of publishing's, with the window held meanwhile; answers whether it went through. */
  const run = async (call: () => Promise<PublishingResult<unknown>>): Promise<boolean> => {
    setBusy(true)
    setFailure(null)
    const done = await call()
    if (alive.current) setBusy(false)
    if (!done.ok) await refuse(done)
    return done.ok
  }

  const commit = async (): Promise<boolean> => {
    if (!pending) return true
    const went = await run(() => (open ? publishedCalls.send(nodeId) : publishedCalls.unpublish(nodeId)))
    if (went && alive.current) {
      setHeld(open)
      setChosen(null)
    }
    return went
  }

  return {
    ready: held !== undefined,
    open,
    choose: (next) => {
      setFailure(null)
      setChosen(next)
    },
    pending,
    plan: open ? plan : null,
    closing: shuts ? closing : null,
    progress: view.progress?.root === nodeId ? view.progress : null,
    busy,
    canCommit: !busy && (open ? plan !== null && plan.takenDown === null : closing !== null),
    commit,
    release: (quiet) => {
      void run(() => publishedCalls.send(nodeId, quiet)).then(() => readPlan())
    },
    stop: () => void publishedCalls.cancel(),
    failure,
    view,
  }
}
