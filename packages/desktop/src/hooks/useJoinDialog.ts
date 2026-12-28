// Opening a shared node's link (docs/plans/network.md, rules 16 and 26):
// pasted alone on a row, where the node comes to the row, or clicked, where
// it opens as a page. The owner's Aleph answers, which may be days later, so
// what follows a request is a watcher that stays mounted (`useJoinLanding`).
// The requests and the nodes come from the window's store
// (`services/shared-nodes.ts`), which asks nothing.
//
// Someone with nothing set up joins with a name alone (rule 26): their key is
// made here, quietly, and the recovery sheet waits for the first node they
// share. A computer with no key store asks for a passphrase too, since the
// key can't rest there without one.

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  formatOrgWebLink,
  linkPage,
  now,
  parseInviteLink,
  parsePageAddress,
  referenceAddress,
  type IdentityView,
  type SharedJoin,
  type SharedNodeDetails,
  type SharingProfile,
} from '@aleph/shared'
import { failureLine as identityFailureLine } from '../lib/identity-words.js'
import { joinLanding } from '../lib/join-landing.js'
import { shareIpc } from '../lib/shared-ipc.js'
import { openJoin } from '../lib/sharing-dialogs.js'
import { identityLine, joinFailure, joinLine, joinedToast, landedAtRow } from '../lib/sharing-words.js'
import { showToast } from '../lib/toast.js'
import { joinOf, leaveRow, pastedLinkAt, putNodeAtRow, rewriteRow, rowsWaitingFor, waitAtRow, type PastedLink } from '../services/pasted-links.js'
import { publishedDataService } from '../services/published-data-service.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { identityCalls, useIdentity } from './useIdentity.js'
import { nodeName } from './useShareDialog.js'

/** The rooms this window asked to join, so it is the one that says they landed. */
const asked = new Set<string>()
/** A node that comes to its row later than this says so in a toast: the person may be elsewhere by then. */
const SAY_LANDED_MS = 3000

/** The node an address opens, where this person has it already: a shared node's link, or the address of its page. */
export function heldNode(address: string): SharedNodeDetails | undefined {
  const room = parseInviteLink(address)?.node
  const id = (linkPage(address) ?? parsePageAddress(address))?.id
  return windowSharedNodes()
    .nodes()
    .find((node) => (room === undefined ? node.node === id : node.room === room))
}

/** The public node at a page's address, or null when there is none to read, whatever the reason. */
async function publicAt(address: string) {
  try {
    const read = await publishedDataService.resolveRemote(address)
    return read.ok ? read : null
  } catch {
    // why: a window with no reading bridge reads no public node.
    return null
  }
}

/** Sends the request `link` makes, for whatever waits on it in this window. Null once it is on its way, `setup` when the person has to be asked something first, or why it isn't. */
async function ask(link: string): Promise<string | null> {
  // The room is read before the link is sent: the link is a secret, and only its room's name is kept.
  const room = parseInviteLink(link)?.node
  if (room !== undefined) asked.add(room)
  const sent = await shareIpc.join(link)
  // A node on its way here answers `already-member`, and lands as one asked for.
  if (sent.ok || sent.reason === 'already-member') return null
  if (room !== undefined) asked.delete(room)
  return sent.reason === 'failed' || sent.reason === 'bad-link' ? joinFailure(sent.reason) : 'setup'
}

/**
 * A node's link pasted alone on a row, where this person doesn't have the
 * node yet. A public one is there at once, as a row that is the node; any
 * other comes once its owner's Aleph lets them in. Someone who can't ask yet,
 * with no name or a locked key, is asked for it in a window first.
 */
export async function openLinkAtRow(
  link: string,
  row: Omit<PastedLink, 'at' | 'refused'> & {
    /** The row's text changed under its open editor. */
    show: (text: string) => void
  },
): Promise<void> {
  const page = linkPage(link)
  const open = page === null ? null : await publicAt(page.address)
  if (open !== null) {
    if (open.own !== null) {
      await putNodeAtRow({ ...row, at: now(), refused: null }, { node: open.own }, open.name)
      return
    }
    const text = formatOrgWebLink(referenceAddress(open.reference), open.name)
    if (!(await rewriteRow(row.blockId, row.typed, text))) return
    row.show(text)
    // Its rows are read now, so the whole of it stays if its author stops sharing it.
    void publishedDataService.remoteUnder(open.reference, open.reference.id, 0)
    return
  }
  const waiting: PastedLink = { ...row, at: now(), refused: null }
  waitAtRow(waiting)
  const why = await ask(link)
  if (why === 'setup') openJoin(link, row.blockId)
  else if (why !== null) waitAtRow({ ...waiting, refused: why })
}

export interface JoinWindow {
  /** What the link's page is, once it is known; `private` for a node only its owner's Aleph opens. */
  public: { reference: Extract<Awaited<ReturnType<typeof publicAt>>, object>['reference']; name: string } | 'private' | null
  needsName: boolean
  draft: string
  setDraft: (value: string) => void
  /** The passphrase the window asks for: a new one, where a key is made on a computer with no key store, or the one that opens the key. */
  passphrase: 'choose' | 'unlock' | null
  /** Why this computer can't ask now. */
  line: string | null
  /** Why the link wasn't sent. */
  error: string | null
  /** What the request stands at, once it was sent. */
  join: SharedJoin | undefined
  canSend: boolean
  send: (passphrase: string | null) => void
  /** The window closes with nothing sent: the row the link was pasted on is as it was before. */
  cancel: () => void
}

/** Whether this person has no key anywhere Aleph can see, so one can be made for them. A folder with an identity already asks for that one, in Settings. */
const isNew = (identity: IdentityView): boolean =>
  identity.available && identity.status === 'none' && identity.folderIdentity === null && identity.request === null

/** What this computer asks before it can ask anyone else: a key, its passphrase, a name. */
function setupOf(identity: IdentityView, profile: SharingProfile | null): Pick<JoinWindow, 'needsName' | 'passphrase' | 'line'> & { starts: boolean } {
  const starts = isNew(identity)
  const locked = identity.available && identity.status === 'ready' && identity.keyStore === 'passphrase' && identity.locked
  const line = starts || locked ? null : identityLine(identity, 'join')
  const passphrase = locked ? 'unlock' : starts && identity.available && identity.keyStore === 'passphrase' ? 'choose' : null
  return { starts, passphrase, line, needsName: !locked && profile?.name == null && line === null }
}

export function useJoinDialog(link: string, row: string | null, onDone: () => void): JoinWindow {
  const identity = useIdentity()
  const [profile, setProfile] = useState<SharingProfile | null>(null)
  const [open, setOpen] = useState<JoinWindow['public']>(row === null ? null : 'private')
  const [join, setJoin] = useState<SharedJoin | undefined>(undefined)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const sent = useRef(false)
  const alive = useRef(true)
  const room = parseInviteLink(link)?.node

  const refresh = useCallback(async () => {
    const next = await shareIpc.profile()
    if (!alive.current) return
    setProfile(next)
    setJoin(room === undefined || !sent.current ? undefined : joinOf(room))
  }, [room])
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
  // A node's page may be public, and then there is nobody to ask.
  useEffect(() => {
    if (row !== null) return
    const address = linkPage(link)?.address ?? (room === undefined ? link : null)
    void (address === null ? Promise.resolve(null) : publicAt(address)).then((read) => {
      if (alive.current) setOpen(read ?? 'private')
    })
  }, [link, room, row])

  const { starts, needsName, passphrase, line } = setupOf(identity, profile)
  const canSend = identity.available && profile !== null && !busy && line === null && !sent.current && !(needsName && draft.trim() === '')

  /** Null once the request is on its way, or why it isn't. */
  const run = async (typed: string | null): Promise<string | null> => {
    if (passphrase === 'unlock') {
      const unlocked = await identityCalls.unlock(typed ?? '')
      if (!unlocked.ok) return identityFailureLine(unlocked.reason)
    } else if (starts) {
      const made = await identityCalls.create(typed)
      if (!made.ok) return identityFailureLine(made.reason)
    }
    if (needsName && !(await shareIpc.setName(draft.trim())).ok) return 'Aleph couldn’t keep your name. Try again.'
    const why = await ask(link)
    // The key that opened has no name yet: the window asks for it next.
    if (why === 'setup') return passphrase === 'unlock' ? '' : joinFailure('failed')
    return why
  }

  const send = (typed: string | null) => {
    if (!canSend) return
    setBusy(true)
    void run(typed)
      .catch(() => joinFailure('failed'))
      .then(async (why) => {
        if (why === null) sent.current = true
        // The row says what the request waits for.
        if (why === null && row !== null) onDone()
        if (!alive.current) return
        setError(why === '' ? null : why)
        setBusy(false)
        await refresh()
      })
  }

  const cancel = () => {
    const held = row === null || sent.current ? null : pastedLinkAt(row)
    if (held !== null) {
      leaveRow(held.blockId)
      void rewriteRow(held.blockId, held.typed, '')
    }
    onDone()
  }

  return { public: open, needsName, draft, setDraft, passphrase, line, error, join, canSend, send, cancel }
}

/** Says why once for each request of this window nobody will answer. */
function sayEnded(joins: readonly SharedJoin[]): void {
  for (const join of joins) {
    if (join.state === 'waiting' || !asked.delete(join.room)) continue
    // A row just pasted on says it under itself, in front of the person.
    if (!rowsWaitingFor(join.room).some((row) => now() - row.at <= SAY_LANDED_MS)) showToast(joinLine(join), [], { failed: true })
  }
}

/** A node that landed goes to each row its link was pasted on, or opens as the page `open` opens. */
async function arrive(node: SharedNodeDetails, open: (node: string) => void): Promise<void> {
  const name = await nodeName(node.node)
  const rows = rowsWaitingFor(node.room ?? '')
  const here: PastedLink[] = []
  for (const row of rows) if (await putNodeAtRow(row, node, name)) here.push(row)
  if (here.some((row) => now() - row.at > SAY_LANDED_MS)) showToast(landedAtRow(name))
  if (here.length > 0) return
  showToast(joinedToast(name, node.members.find((member) => member.person === node.owner)?.name))
  // A row taken away meanwhile asked for the node there and nowhere else: it waits in Network.
  if (rows.length === 0) open(node.node)
}

/**
 * Says when a node this computer asked to join has landed: on the row its
 * link was pasted on, or, for a link that was clicked, as the page `onLand`
 * opens. A request that nobody will answer says why once, wherever the window
 * is by then. A window says it for its own requests, and the focused window
 * for one made before it opened, such as before a restart.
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
      sayEnded(store.joins())
      for (const node of landed(store.joins(), store.nodes())) await arrive(node, landing.current)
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
