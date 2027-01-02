// What the Join window shows and does (docs/plans/shared-node.md, step 9, D32
// to D34), and what follows a request wherever the window is by then: the
// node lands on today's page once the owner's Aleph answers, which may be
// days later, so the toast and the page that opens come from a watcher that
// stays mounted (`useJoinLanding`). The requests and the nodes come from the
// window's store (`services/shared-nodes.ts`), which asks nothing.
//
// A node's private link opens its node as soon as the relay answers, with no
// Aleph of the owner's (docs/plans/network-2-links.md, 2b). One that opens
// nothing here is told why, with the way on where there is one: the browser, or
// the owner's invitation that waits for this person's word.
//
// Someone with nothing set up joins with a name alone (docs/plans/network.md,
// rule 26): their key is made here, and the recovery sheet waits for the first
// node they share. A computer with no key store asks for a passphrase too,
// since the key can't rest there without one.

import { useCallback, useEffect, useRef, useState } from 'react'
import { parseInviteLink, parsePrivateLink, type IdentityView, type SharedJoin, type SharingProfile } from '@aleph/shared'
import { failureLine as identityFailureLine } from '../lib/identity-words.js'
import { joinLanding } from '../lib/join-landing.js'
import { shareIpc } from '../lib/shared-ipc.js'
import { identityLine, joinFailure } from '../lib/sharing-words.js'
import { showToast } from '../lib/toast.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { askedRooms, openByLink, welcome, type JoinNext, type LinkRefused } from './private-link.js'
import { identityCalls, useIdentity } from './useIdentity.js'

export interface JoinWindow {
  ready: boolean
  needsName: boolean
  draft: string
  setDraft: (value: string) => void
  /** A key is made here, on a computer with no key store: `send` takes the passphrase that locks it. */
  needsPassphrase: boolean
  link: string
  setLink: (value: string) => void
  /** Why this computer can't ask now. */
  line: string | null
  /** Why the last link sent was refused. */
  error: string | null
  /** The way on that the refused link leaves, if any. */
  next: JoinNext | null
  /** The requests that wait, and those that ended unanswered. */
  joins: SharedJoin[]
  canSend: boolean
  send: (passphrase: string | null) => void
  /** Takes `next`. */
  goOn: () => void
  dismiss: (room: string) => void
}

/** Whether one key can be made for this person: a workspace that holds an identity already asks for that one, in Settings. */
const isNew = (identity: IdentityView): boolean =>
  identity.available && identity.status === 'none' && identity.folderIdentity === null && identity.request === null

/** What someone new needs before they join: a key made here, and the name they gave. Why it stopped, or null. */
async function setUp({ key, name, passphrase }: { key: boolean; name: string | null; passphrase: string | null }): Promise<string | null> {
  if (key) {
    const made = await identityCalls.create(passphrase)
    if (!made.ok) return identityFailureLine(made.reason)
  }
  if (name === null) return null
  return (await shareIpc.setName(name)).ok ? null : 'Aleph couldn’t keep your name. Try again.'
}

/** Asks to join by an invitation link, which its owner's Aleph answers. Null once the request is on its way. */
async function askByInvitation(link: string): Promise<LinkRefused | null> {
  // The room is read before the link is sent: the link is a secret, and only its room's name is kept.
  const room = parseInviteLink(link.trim())?.node
  if (room !== undefined) askedRooms.add(room)
  const sent = await shareIpc.join(link)
  if (sent.ok) return null
  if (room !== undefined) askedRooms.delete(room)
  return { line: joinFailure(sent.reason), next: null }
}

export function useJoinDialog(initialLink: string, open: (node: string) => void): JoinWindow {
  const identity = useIdentity()
  const [profile, setProfile] = useState<SharingProfile | null>(null)
  const [joins, setJoins] = useState<SharedJoin[] | null>(null)
  const [draft, setDraft] = useState('')
  const [link, setLinkState] = useState(initialLink)
  const [error, setError] = useState<string | null>(null)
  const [next, setNext] = useState<JoinNext | null>(null)
  const [busy, setBusy] = useState(false)
  const alive = useRef(true)

  const refresh = useCallback(async () => {
    const nextProfile = await shareIpc.profile()
    if (!alive.current) return
    setProfile(nextProfile)
    setJoins([...windowSharedNodes().joins()])
  }, [])
  useEffect(() => {
    alive.current = true
    const stop = windowSharedNodes().subscribe(() => void refresh())
    return () => {
      alive.current = false
      stop()
    }
  }, [refresh])
  useEffect(() => {
    void refresh()
  }, [refresh, identity])

  const starts = isNew(identity)
  const line = starts ? null : identityLine(identity, 'join')
  const needsName = profile !== null && profile.name === null && line === null
  const needsPassphrase = starts && identity.available && identity.keyStore === 'passphrase'
  // The identity's view is read as the window opens: until it comes, nothing says whether this computer can join.
  const ready = identity.available && profile !== null && joins !== null
  const canSend = ready && !busy && line === null && link.trim() !== '' && !(needsName && draft.trim() === '')

  const run = async (passphrase: string | null) => {
    const stopped = await setUp({ key: starts, name: needsName ? draft.trim() : null, passphrase })
    if (stopped !== null) {
      setError(stopped)
      return
    }
    const privately = parsePrivateLink(link)
    const refused = privately === null ? await askByInvitation(link) : await openByLink(privately, open)
    if (refused !== null && !alive.current) showToast(refused.line)
    setError(refused?.line ?? null)
    setNext(refused?.next ?? null)
    if (refused !== null) return
    setLinkState('')
    await refresh()
  }

  const act = (doing: () => Promise<void>) => {
    setBusy(true)
    void doing()
      .catch(() => {
        setError(joinFailure('failed'))
      })
      .finally(() => {
        if (alive.current) setBusy(false)
      })
  }

  const send = (passphrase: string | null) => {
    if (!canSend) return
    setNext(null)
    act(() => run(passphrase))
  }

  /** The way on that a refused link left, taken. */
  const goOn = () => {
    if (next === null || busy) return
    act(async () => {
      setError(await next.go())
    })
  }

  const dismiss = (room: string) => {
    askedRooms.delete(room)
    void shareIpc.dismissJoin(room).then(refresh)
  }

  const setLink = (value: string) => {
    setError(null)
    setNext(null)
    setLinkState(value)
  }

  return { ready, needsName, draft, setDraft, needsPassphrase, link, setLink, line, error, next, joins: joins ?? [], canSend, send, goOn, dismiss }
}

/**
 * Says when a node this computer asked to join has landed in Network, and
 * hands `onLand` the node so its page opens. A window says it for its own requests,
 * and the focused window for one made before it opened, such as before a
 * restart.
 */
export function useJoinLanding(on: boolean, onLand: (node: string) => void): void {
  const landing = useRef(onLand)
  landing.current = onLand
  useEffect(() => {
    if (!on) return
    let live = true
    const landed = joinLanding(askedRooms, () => document.hasFocus())
    let chain: Promise<void> = Promise.resolve()

    // The state at the mount is what the next is held against: the main process sent the one it held as the page
    // loaded, before the workspace was drawn, or nothing where it held none.
    const store = windowSharedNodes()
    const read = async () => {
      if (!live) return
      for (const { node } of landed(store.joins(), store.nodes())) await welcome(node, landing.current)
    }
    const next = () => {
      chain = chain.then(read).catch(() => {
        // why: the next change of sharing reads again.
      })
    }
    const stop = store.subscribe(next)
    next()
    return () => {
      live = false
      stop()
    }
  }, [on])
}
