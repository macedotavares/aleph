// What the Share window shows of one node and what it does
// (docs/plans/shared-node.md, step 9): the person's name, the members and
// their invitations, why the link can't be made yet, and copying one. A node
// is shared by the first link asked for, never by opening the window, since
// SN1 has no way to stop sharing. Before that first link the window asks
// whether the relay answers, which opens no room, so the button stays off and
// the node unshared while it doesn't.

import { useCallback, useEffect, useRef, useState } from 'react'
import { flattenOrgLabel } from '@aleph/org'
import { labelOf, type IdentityView, type SharedInvitation, type SharedNodeDetails, type SharingFailure, type SharingProfile } from '@aleph/shared'
import { shareIpc } from '../lib/shared-ipc.js'
import { COPIED_TOAST, NO_RELAY_LINE, identityLine, memberLine, onlyOwnerLine, shareFailure, unreachableLine } from '../lib/sharing-words.js'
import { showToast } from '../lib/toast.js'
import { localDataService } from '../services/local-data-service.js'
import { useIdentity } from './useIdentity.js'

/** How long a node waits for its relay to hold its room before the window says it can't reach it. */
const REACH_WAIT_MS = 4000
/** How long a connection that is down must last before the line says so: a new node's line is up within it. */
const LINE_DELAY_MS = 1000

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

const detailsOf = async (id: string): Promise<SharedNodeDetails | null> => (await shareIpc.details()).find((node) => node.node === id) ?? null

/** The node's details once its relay holds its room and is connected, null when `REACH_WAIT_MS` passes first. */
function untilReachable(id: string): Promise<SharedNodeDetails | null> {
  return new Promise((resolve) => {
    let done = false
    const finish = (details: SharedNodeDetails | null) => {
      if (done) return
      done = true
      stop()
      window.clearTimeout(timer)
      resolve(details)
    }
    const check = () => {
      void detailsOf(id).then((details) => {
        if (details?.opened === true && details.online) finish(details)
      })
    }
    const stop = shareIpc.onChanged(check)
    const timer = window.setTimeout(() => {
      finish(null)
    }, REACH_WAIT_MS)
    check()
  })
}

const toastFailure = (reason: SharingFailure, step: 'name' | 'share' | 'invite' | 'cancel') => {
  const words = shareFailure(reason, step)
  if (words !== null) showToast(words, [], { failed: true })
}

export interface ShareWindow {
  /** Everything the window draws has been read. */
  ready: boolean
  /** The node's name, '' for one with none. */
  name: string
  /** The field for the person's own name shows: they haven't given one yet. */
  needsName: boolean
  draft: string
  setDraft: (value: string) => void
  /** The members' lines, you first. */
  people: Array<{ key: string; line: string }>
  invitations: SharedInvitation[]
  /** The person may invite: the node isn't shared yet, or is theirs. */
  owner: boolean
  /** Why the link can't be made now, or who may make it; null when nothing stands in the way. */
  line: string | null
  /** The button that copies a link can be pressed. */
  canCopy: boolean
  copy: () => void
  cancel: (invitation: string) => void
}

/** What the window reads of the node and of the person, again at each change of sharing. */
function useShareFacts(nodeId: string) {
  const identity = useIdentity()
  const [profile, setProfile] = useState<SharingProfile | null>(null)
  const [details, setDetails] = useState<SharedNodeDetails | null | undefined>(undefined)
  const [name, setName] = useState<string | null>(null)
  /** Whether the relay new nodes go through answers, asked while the node isn't shared; null before an answer, or with none to give. */
  const [reachable, setReachable] = useState<boolean | null>(null)
  const alive = useRef(true)
  const asked = useRef(false)

  const refresh = useCallback(async () => {
    const [nextProfile, nextDetails] = await Promise.all([shareIpc.profile(), detailsOf(nodeId)])
    let reach: boolean | null = null
    if (nextDetails === null) {
      asked.current = true
      const answer = await shareIpc.reach()
      reach = answer.ok ? answer.online : null
    }
    if (!alive.current) return
    setProfile(nextProfile)
    setDetails(nextDetails)
    setReachable(reach)
  }, [nodeId])

  useEffect(() => {
    alive.current = true
    void nodeName(nodeId).then((read) => {
      if (alive.current) setName(read)
    })
    const stop = shareIpc.onChanged(() => void refresh())
    return () => {
      alive.current = false
      stop()
      if (asked.current) shareIpc.unreach()
    }
  }, [nodeId, refresh])
  // The profile says whether this computer can sign, which the identity's view changes.
  useEffect(() => {
    void refresh()
  }, [refresh, identity])

  return { identity, profile, details, name, reachable, refresh, alive }
}

/**
 * Whether the relay is out of reach now, and whether for long enough to say it: a shared node's
 * line, or, before the node is shared, the answer to whether the relay new nodes go through answers.
 */
function useRelayDown(details: SharedNodeDetails | null | undefined, profile: SharingProfile | null, reachable: boolean | null) {
  const down =
    details === undefined ? false : details === null ? profile !== null && profile.relay !== null && reachable !== true : !(details.online && details.opened)
  const [lasting, setLasting] = useState(false)
  useEffect(() => {
    if (!down) {
      setLasting(false)
      return
    }
    const timer = window.setTimeout(() => {
      setLasting(true)
    }, LINE_DELAY_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [down])
  return { down, lasting }
}

/** The members' lines, you first; before the node is shared, your own alone, once you have a name. */
function peopleOf(node: SharedNodeDetails | null, yourName: string | null): ShareWindow['people'] {
  if (node === null) return yourName === null ? [] : [{ key: 'you', line: memberLine(yourName, true, 'edit') }]
  return node.members.map((member) => {
    const you = member.person === node.you
    return { key: member.person, line: memberLine(member.name ?? (you ? (yourName ?? undefined) : undefined), you, member.role) }
  })
}

/** Why the person can't copy a link now, or who may, and what else follows from it. */
function standing(identity: IdentityView, profile: SharingProfile | null, node: SharedNodeDetails | null, downForLong: boolean) {
  if (node !== null && node.owner !== node.you) {
    const owner = node.members.find((member) => member.person === node.owner)
    return { owner: false, stopped: true, line: onlyOwnerLine(owner?.name), needsName: false }
  }
  const blocker = identityLine(identity, 'share')
  const noRelay = node === null && profile !== null && profile.relay === null
  const stopped = blocker !== null || noRelay
  const address = node?.relay ?? profile?.relay ?? null
  const reach = downForLong && address !== null ? unreachableLine(address) : null
  // Asked only of someone who can share now: a name typed under a line that stops the share goes nowhere.
  const needsName = !stopped && profile !== null && profile.name === null
  return { owner: true, stopped, line: blocker ?? (noRelay ? NO_RELAY_LINE : reach), needsName }
}

/**
 * The name kept, the node shared, then a link made and copied: each step only
 * when the one before it was taken. `wanted` says the window is still open.
 */
async function copyLink(nodeId: string, newName: string | null, refresh: () => Promise<void>, wanted: () => boolean): Promise<void> {
  if (newName !== null) {
    const named = await shareIpc.setName(newName)
    if (!named.ok) {
      toastFailure(named.reason, 'name')
      return
    }
  }
  if ((await detailsOf(nodeId)) === null) {
    const made = await shareIpc.share(nodeId)
    // Shared already: another window did it a moment ago, or the node sits inside a shared one.
    if (!made.ok && !(made.reason === 'already-shared' && (await detailsOf(nodeId)) !== null)) {
      toastFailure(made.reason, 'share')
      return
    }
    await refresh()
  }
  // A link works once the relay holds the node's room, which a new node's takes a moment to.
  // Closed meanwhile: nothing reaches the clipboard that the person no longer asks for.
  if ((await untilReachable(nodeId)) === null || !wanted()) return
  const invited = await shareIpc.invite(nodeId)
  if (!invited.ok) {
    toastFailure(invited.reason, 'invite')
    return
  }
  await navigator.clipboard.writeText(invited.link)
  showToast(COPIED_TOAST)
}

export function useShareDialog(nodeId: string): ShareWindow {
  const { identity, profile, details, name, reachable, refresh, alive } = useShareFacts(nodeId)
  const relay = useRelayDown(details, profile, reachable)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)

  const node = details ?? null
  const { owner, stopped, line, needsName } = standing(identity, profile, node, relay.lasting)
  const ready = profile !== null && details !== undefined && name !== null
  const unnamed = needsName && draft.trim() === ''
  const canCopy = ready && !stopped && !busy && !relay.down && !unnamed

  const copy = () => {
    if (!canCopy) return
    setBusy(true)
    void copyLink(nodeId, needsName ? draft.trim() : null, refresh, () => alive.current)
      .catch(() => {
        showToast('Aleph couldn’t make an invitation link. Try again.', [], { failed: true })
      })
      .finally(() => {
        if (!alive.current) return
        setBusy(false)
        void refresh()
      })
  }

  const cancel = (invitation: string) => {
    void shareIpc.cancelInvite(nodeId, invitation).then((done) => {
      if (!done.ok) toastFailure(done.reason, 'cancel')
      if (alive.current) void refresh()
    })
  }

  const people = peopleOf(node, profile?.name ?? null)
  return { ready, name: name ?? '', needsName, draft, setDraft, people, invitations: node?.invitations ?? [], owner, line, canCopy, copy, cancel }
}
