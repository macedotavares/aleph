// What the Join window shows and does (docs/plans/shared-node.md, step 9, D32
// to D34), and what follows a request wherever the window is by then: the
// node lands on today's page once the owner's Aleph answers, which may be
// days later, so the toast and the page that opens come from a watcher that
// stays mounted (`useJoinLanding`). The requests and the nodes come from the
// window's store (`services/shared-nodes.ts`), which asks nothing.
//
// Someone with nothing set up joins with a name alone (docs/plans/network.md,
// rule 26): their key is made here, quietly, and the recovery sheet waits for
// the first node they share. A computer with no key store asks for a
// passphrase too, since the key can't rest there without one.

import { useCallback, useEffect, useRef, useState } from 'react'
import { parseInviteLink, type IdentityView, type SharedJoin, type SharedNodeDetails, type SharingProfile } from '@aleph/shared'
import { failureLine as identityFailureLine } from '../lib/identity-words.js'
import { joinLanding } from '../lib/join-landing.js'
import { shareIpc } from '../lib/shared-ipc.js'
import { closeSharingDialog, openJoin } from '../lib/sharing-dialogs.js'
import { WAITING_AT_ROW, identityLine, joinFailure, joinedToast } from '../lib/sharing-words.js'
import { showToast } from '../lib/toast.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { identityCalls, useIdentity } from './useIdentity.js'
import { nodeName } from './useShareDialog.js'

/** The rooms this window asked to join, so it is the one that says they landed. */
const asked = new Set<string>()

/** What a row does with the node its pasted link brings; false when the row is gone. */
type PlaceNode = (node: string, title: string) => Promise<boolean>
/** The rows that wait for the node of a room, by the room. */
const placing = new Map<string, PlaceNode>()
/** How long a pasted link waits before the row says what it waits for. */
const SAY_WAITING_MS = 2000

/** The node a link opens, where this person has it already. */
export function heldNode(link: string): SharedNodeDetails | undefined {
  const room = parseInviteLink(link)?.node
  return room === undefined
    ? undefined
    : windowSharedNodes()
        .nodes()
        .find((node) => node.room === room)
}

/**
 * A node's link pasted alone on a row (docs/plans/network.md, rule 16):
 * `place` puts the node there, at once when this person has it, and once its
 * owner's Aleph lets them in otherwise. Someone who can't ask yet, with no
 * name or a locked key, finishes in the window for links.
 */
export async function openLinkAtRow(link: string, place: PlaceNode): Promise<void> {
  const room = parseInviteLink(link)?.node
  if (room === undefined) return
  const store = windowSharedNodes()
  const here = heldNode(link)
  if (here !== undefined) {
    await place(here.node, here.title)
    return
  }
  asked.add(room)
  placing.set(room, place)
  const sent = await shareIpc.join(link)
  if (sent.ok) {
    setTimeout(() => {
      if (placing.has(room) && store.joins().some((join) => join.room === room && join.state === 'waiting')) showToast(WAITING_AT_ROW)
    }, SAY_WAITING_MS)
    return
  }
  asked.delete(room)
  if (sent.reason === 'failed' || sent.reason === 'bad-link' || sent.reason === 'already-member') {
    placing.delete(room)
    showToast(joinFailure(sent.reason), [], { failed: true })
  } else openJoin(link)
}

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
  /** The requests that wait, and those that ended unanswered. */
  joins: SharedJoin[]
  canSend: boolean
  send: (passphrase?: string | null) => void
  dismiss: (room: string) => void
}

/** Whether this person has no key anywhere Aleph can see, so one can be made for them. A folder with an identity already asks for that one, in Settings. */
const isNew = (identity: IdentityView): boolean =>
  identity.available && identity.status === 'none' && identity.folderIdentity === null && identity.request === null

export function useJoinDialog(initialLink: string, onHeld: (link: string) => void = openJoin): JoinWindow {
  const identity = useIdentity()
  const [profile, setProfile] = useState<SharingProfile | null>(null)
  const [joins, setJoins] = useState<SharedJoin[] | null>(null)
  const [draft, setDraft] = useState('')
  const [link, setLinkState] = useState(initialLink)
  const [error, setError] = useState<string | null>(null)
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
    if (starts) {
      const made = await identityCalls.create(passphrase)
      if (!made.ok) {
        setError(identityFailureLine(made.reason))
        return
      }
    }
    if (needsName) {
      const named = await shareIpc.setName(draft.trim())
      if (!named.ok) {
        setError('Aleph couldn’t keep your name. Try again.')
        return
      }
    }
    if (heldNode(link.trim()) !== undefined) {
      onHeld(link.trim())
      return
    }
    // The room is read before the link is sent: the link is a secret, and only its room's name is kept.
    const room = parseInviteLink(link.trim())?.node
    if (room !== undefined) asked.add(room)
    const sent = await shareIpc.join(link)
    if (!sent.ok) {
      if (room !== undefined) asked.delete(room)
      setError(joinFailure(sent.reason))
      return
    }
    setError(null)
    setLinkState('')
    await refresh()
  }

  const send = (passphrase: string | null = null) => {
    if (!canSend) return
    setBusy(true)
    void run(passphrase)
      .catch(() => {
        setError(joinFailure('failed'))
      })
      .finally(() => {
        if (alive.current) setBusy(false)
      })
  }

  const dismiss = (room: string) => {
    asked.delete(room)
    void shareIpc.dismissJoin(room).then(refresh)
  }

  const setLink = (value: string) => {
    setError(null)
    setLinkState(value)
  }

  return { ready, needsName, draft, setDraft, needsPassphrase, link, setLink, line, error, joins: joins ?? [], canSend, send, dismiss }
}

/**
 * Says when a node this computer asked to join has landed on today's page, and
 * hands `onLand` the node so it opens. A window says it for its own requests,
 * and the focused window for one made before it opened, such as before a
 * restart.
 */
export function useJoinLanding(on: boolean, onLand: (node: string) => void): void {
  const landing = useRef(onLand)
  landing.current = onLand
  useEffect(() => {
    if (!on) return
    let live = true
    const landed = joinLanding(asked, () => document.hasFocus())
    let chain: Promise<void> = Promise.resolve()

    // The state at the mount is what the next is held against: the main process sent the one it held as the page
    // loaded, before the workspace was drawn, or nothing where it held none.
    const store = windowSharedNodes()
    const read = async () => {
      if (!live) return
      for (const node of landed(store.joins(), store.nodes())) {
        const name = await nodeName(node.node)
        const place = placing.get(node.room ?? '')
        if (place !== undefined) {
          placing.delete(node.room ?? '')
          if (await place(node.node, name)) {
            closeSharingDialog()
            continue
          }
        }
        showToast(joinedToast(name, node.members.find((member) => member.person === node.owner)?.name))
        landing.current(node.node)
      }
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
