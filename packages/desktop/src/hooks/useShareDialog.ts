// What the Share window shows of one node and what it does
// (docs/plans/shared-node.md, step 9): the person's name, the members and
// their invitations, naming people by their handle (`useSharePerson`), why the
// link can't be made yet, and copying one. The people named are shared with at
// one press, one after another, and the window closes once all of them are
// (backlog #2182); one who couldn't be stays in the list with why. What each
// may do, new or in the node already, holds from that press too
// (`useShareRoles`). A node is
// shared by that press or by the first link asked for, never by opening the
// window, since SN1 has no way to stop sharing. Before that first link the window asks
// whether the relay answers, which opens no room, so the button stays off and
// the node unshared while it doesn't.
//
// On another of the person's computers the window waits (D11, D23): for the
// node's rows, while this computer holds the node as shared and is still
// getting it from the relay, and then, where the person owns the node, for
// the node's key, which a computer that holds it sends. Each wait has its
// line and keeps the button off, and the window becomes the one that invites
// when what it waited for arrives, since the service sends the new state.
//
// The node's details come from the window's store (`services/shared-nodes.ts`),
// which the main process keeps current. A call that changes them answers once
// the new state has reached the window, so a read after it sees the change.

import { useCallback, useEffect, useRef, useState } from 'react'
import { flattenOrgLabel } from '@aleph/org'
import {
  labelOf,
  type IdentityView,
  type MemberRole,
  type RelayApart,
  type RelayReach,
  type NetworkPerson,
  type PublicKeyHex,
  type SharedInvitation,
  type SharedNodeDetails,
  type SharingFailure,
  type SharingProfile,
  type SharingResult,
} from '@aleph/shared'
import { fullHandle, networkFailure, personName, rolesChanged, sharedWith } from '../lib/network-words.js'
import { shareIpc } from '../lib/shared-ipc.js'
import {
  apartLine,
  COPIED_TOAST,
  KEY_WAITING_LINE,
  NODE_WAITING_LINE,
  NOT_ACCEPTED_YET,
  NO_NAME,
  NO_RELAY_LINE,
  YOU,
  YOU_NOTE,
  identityLine,
  memberStanding,
  onlyOwnerLine,
  shareFailure,
  unreachableLine,
} from '../lib/sharing-words.js'
import { showToast } from '../lib/toast.js'
import { localDataService } from '../services/local-data-service.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { useIdentity } from './useIdentity.js'
import { useLasting } from './useLasting.js'
import { useNodesInside, type NodesInside } from './useNodesInside.js'
import { usePublishedView } from './usePublished.js'
import { useSharePerson, type SharePerson } from './useSharePerson.js'
import { useShareRoles, type PersonRole, type ShareRoles } from './useShareRoles.js'

/** How long a node waits for its relay to hold its room before the window says it can't reach it. */
const REACH_WAIT_MS = 4000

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

/** The node's details as the window's store holds them, null for a node not shared. */
const detailsOf = (id: string): SharedNodeDetails | null => windowSharedNodes().detailsOf(id) ?? null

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
      const details = detailsOf(id)
      if (details?.opened === true && details.online) finish(details)
    }
    const stop = windowSharedNodes().subscribe(check)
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
  /** The members, you first. The owner chooses what each may do (`role`); a line with `standing` alone says it. */
  people: Array<{ key: PublicKeyHex; name: string; handle: string | null; note: string | undefined } & ({ role: MemberRole } | { standing: string })>
  /** The people named in the window, whom Share shares with, and what each may do. */
  picked: Array<{ person: NetworkPerson; role: MemberRole }>
  /** Chooses what someone may do, which holds from the press of Share. */
  chooseRole: (person: PublicKeyHex, role: MemberRole) => void
  unpick: (person: string) => void
  /** Someone waits for Share, someone's rights would change, or a handle is still in the field: the window's button is Share, not Done. */
  waits: boolean
  /** Share can be pressed: there is something to do, and no handle is left in the field for the press to pass over. */
  canShare: boolean
  sharing: boolean
  /** Shares with everyone who waits and changes what the others may do, then closes the window. */
  shareAll: () => void
  /** Why the last press didn't share with all of them. */
  failure: string | null
  /** The nodes inside that the people here don't have, and the choice to share them too. */
  inside: NodesInside
  /** The field that names someone by their handle; null for someone who can't share the node. */
  add: SharePerson | null
  /** The field waits, for what `line` says. */
  addDisabled: boolean
  invitations: SharedInvitation[]
  /** The person may invite: the node isn't shared yet, or is theirs. False while this computer is still getting the node. */
  owner: boolean
  /** Why the link can't be made now, or who may make it; null when nothing stands in the way. */
  line: string | null
  /** The button that copies a link can be pressed. */
  canCopy: boolean
  copy: () => void
  /** Copies a link to a node inside, for someone the window's Share can't reach (#2261). */
  copyInside: (node: string) => void
  cancel: (invitation: string) => void
  /** How this person ends the node's sharing from here: its owner, on a computer that holds its key, stops it, and anyone else in it leaves. Null for a node not shared, or still on its way. */
  ends: 'stop' | 'leave' | null
}

/** What the window reads of the node and of the person, again at each change of sharing. */
function useShareFacts(nodeId: string) {
  const identity = useIdentity()
  const [profile, setProfile] = useState<SharingProfile | null>(null)
  const [details, setDetails] = useState<SharedNodeDetails | null | undefined>(undefined)
  const [name, setName] = useState<string | null>(null)
  /** Whether the relay new nodes go through answers, asked while the node isn't shared; null before an answer, or with none to give. */
  const [reachable, setReachable] = useState<RelayReach | null>(null)
  /** This computer holds the node as shared and no document of it yet: another of the person's computers shared or joined it. */
  const [awaited, setAwaited] = useState(false)
  const alive = useRef(true)
  const asked = useRef(false)

  const refresh = useCallback(async () => {
    const nextProfile = await shareIpc.profile()
    const nextDetails = detailsOf(nodeId)
    let reach: RelayReach | null = null
    const nextAwaited = nextDetails === null && (await shareIpc.awaited()).includes(nodeId)
    // A node on its way here is shared already: nothing is asked of the relay new nodes go through.
    if (nextDetails === null && !nextAwaited) {
      asked.current = true
      const answer = await shareIpc.reach()
      reach = answer.ok ? answer : null
    }
    if (!alive.current) return
    setProfile(nextProfile)
    setDetails(nextDetails)
    setReachable(reach)
    setAwaited(nextAwaited)
  }, [nodeId])

  useEffect(() => {
    alive.current = true
    void nodeName(nodeId).then((read) => {
      if (alive.current) setName(read)
    })
    const stop = windowSharedNodes().subscribe(() => void refresh())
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

  return { identity, profile, details, name, reachable, awaited, refresh, alive }
}

/**
 * Whether the relay is out of reach now, and whether for long enough to say it: a shared node's
 * line, or, before the node is shared, the answer to whether the relay new nodes go through answers.
 */
function useRelayDown(details: SharedNodeDetails | null | undefined, profile: SharingProfile | null, reachable: RelayReach | null) {
  const down =
    details === undefined
      ? false
      : details === null
        ? profile !== null && profile.relay !== null && reachable?.online !== true
        : !(details.online && details.opened)
  return { down, lasting: useLasting(down), apart: details?.apart ?? reachable?.apart ?? null }
}

/** What the window waits for on another of the person's computers: the node's rows, the node's key, or nothing. */
type Waiting = 'node' | 'key' | null

const waitingFor = (node: SharedNodeDetails | null, awaited: boolean): Waiting =>
  node === null ? (awaited ? 'node' : null) : node.owner === node.you && !node.keyed ? 'key' : null

/** Your own line: your name, or You before you have one, which needs no note to say so. */
const yourLine = (name: string | null, handle: string | null): Pick<ShareWindow['people'][number], 'name' | 'handle' | 'note'> =>
  name === null || name === '' ? { name: YOU, handle, note: undefined } : { name, handle, note: YOU_NOTE }

/** The members, you first; before the node is shared, you alone, since it is yours already (backlog #2187). */
function peopleOf(node: SharedNodeDetails | null, you: { name: string | null; handle: string | null }, roles: ShareRoles | null): ShareWindow['people'] {
  if (node === null) return [{ key: 'you', ...yourLine(you.name, you.handle), standing: memberStanding(true, 'edit') }]
  return node.members.map((member) => {
    const { person } = member
    const handle = fullHandle(member)
    if (person === node.you)
      return { key: person, ...yourLine(member.name ?? you.name, handle ?? you.handle), standing: memberStanding(person === node.owner, member.role) }
    const line = { key: person, name: member.name ?? NO_NAME, handle, note: member.waiting === true ? NOT_ACCEPTED_YET : undefined }
    return roles === null ? { ...line, standing: memberStanding(person === node.owner, member.role) } : { ...line, role: roles.roleOf(person) }
  })
}

/** What the window does about a link: who may make one, whether anything stops it, the line that says why, and whether the name is asked. */
interface Standing {
  owner: boolean
  stopped: boolean
  line: string | null
  needsName: boolean
}

/** A member who isn't the owner, or a node still on its way from the relay: no link is made here. Null for anyone else. */
function standingApart(node: SharedNodeDetails | null, waiting: { for: Waiting; lasting: boolean }): Standing | null {
  // The node is on its way from the relay: whose it is, and who is in it, isn't known here yet.
  if (waiting.for === 'node') return { owner: false, stopped: true, line: waiting.lasting ? NODE_WAITING_LINE : null, needsName: false }
  if (node === null || node.owner === node.you) return null
  const owner = node.members.find((member) => member.person === node.owner)
  return { owner: false, stopped: true, line: onlyOwnerLine(owner?.name), needsName: false }
}

/** Why the relay at `address` doesn't answer, as far as this computer knows. */
function downLine(address: string | null, apart: RelayApart | null): string | null {
  if (address === null) return null
  return apart === null ? unreachableLine(address) : apartLine(address, apart)
}

/** Why the person can't copy a link now, or who may, and what else follows from it. */
function standing(
  identity: IdentityView,
  profile: SharingProfile | null,
  node: SharedNodeDetails | null,
  relay: { lasting: boolean; apart: RelayApart | null },
  waiting: { for: Waiting; lasting: boolean },
): Standing {
  const apart = standingApart(node, waiting)
  if (apart !== null) return apart
  const blocker = identityLine(identity, 'share')
  const noRelay = node === null && profile !== null && profile.relay === null
  const stopped = blocker !== null || noRelay
  const reach = relay.lasting ? downLine(node?.relay ?? profile?.relay ?? null, relay.apart) : null
  // The owner's other computer, before the node's key reaches it: the button waits, and the line says for what.
  if (blocker === null && waiting.for === 'key') {
    return { owner: true, stopped: true, line: reach ?? (waiting.lasting ? KEY_WAITING_LINE : null), needsName: false }
  }
  // Asked only of someone who can share now: a name typed under a line that stops the share goes nowhere.
  const needsName = !stopped && profile !== null && profile.name === null
  return { owner: true, stopped, line: blocker ?? (noRelay ? NO_RELAY_LINE : reach), needsName }
}

/** The name typed in the window kept, before the node is first shared; nothing to do for someone who has one. */
const keepName = (newName: string | null): Promise<SharingResult> => (newName === null ? Promise.resolve({ ok: true }) : shareIpc.setName(newName))

/**
 * The name kept, the node shared, then a link made and copied: each step only
 * when the one before it was taken. `wanted` says the window is still open.
 */
async function copyLink(nodeId: string, newName: string | null, refresh: () => Promise<void>, wanted: () => boolean): Promise<void> {
  const named = await keepName(newName)
  if (!named.ok) {
    toastFailure(named.reason, 'name')
    return
  }
  if (detailsOf(nodeId) === null) {
    const made = await shareIpc.share(nodeId)
    // Shared already: another window did it a moment ago, or the node sits inside a shared one.
    if (!made.ok && !(made.reason === 'already-shared' && detailsOf(nodeId) !== null)) {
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

/**
 * The name kept, then the node shared with each of `named` in turn and what
 * each of `changed` may do changed, `done` told of each. Null once all of them
 * are, else why the first who couldn't be wasn't: the ones before them are
 * done, the rest aren't.
 */
async function shareWithEach(
  nodeId: string,
  { named, changed }: { named: readonly PersonRole[]; changed: readonly PersonRole[] },
  newName: string | null,
  done: (person: string) => void,
): Promise<string | null> {
  const kept = await keepName(newName)
  if (!kept.ok) return networkFailure(kept.reason)
  for (const { person, role } of named) {
    let answer = await shareIpc.network({ do: 'share', node: nodeId, person, role })
    // In the node already: another of the person's windows or computers shared with them meanwhile. They get what was chosen here.
    if (!answer.ok && answer.reason === 'already-member') answer = await shareIpc.network({ do: 'role', node: nodeId, person, role })
    if (!answer.ok) return networkFailure(answer.reason)
    done(person)
  }
  for (const { person, role } of changed) {
    const answer = await shareIpc.network({ do: 'role', node: nodeId, person, role })
    if (!answer.ok) return networkFailure(answer.reason)
    done(person)
  }
  return null
}

/** Naming people by their handle, which only the owner does, and the one press that shares with them. */
function useNaming(
  nodeId: string,
  node: SharedNodeDetails | null,
  { owner, stopped, unnamed, down }: Pick<Standing, 'owner' | 'stopped'> & { unnamed: boolean; down: boolean },
  newName: string | null,
  onClose: () => void,
) {
  const [account] = usePublishedView().accounts
  const add = useSharePerson(node)
  const roles = useShareRoles(node)
  const [sharing, setSharing] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const picked = add.picked.map((person) => ({ person, role: roles.roleOf(person.person) }))
  const { changed } = roles
  const typing = add.typed.trim() !== ''
  // A node that is shared already takes a person while the relay is away: their grant waits with everything else.
  const addDisabled = stopped || unnamed || sharing || (node === null && down)
  const others = node?.members.filter(({ person }) => person !== node.you) ?? []
  const inside = useNodesInside(
    nodeId,
    owner
      ? [
          ...others.map(({ person, name, handle }) => ({ person, name: name ?? NO_NAME, reachable: handle !== undefined, role: roles.roleOf(person) })),
          ...picked.map(({ person, role }) => ({ person: person.person, name: personName(person), reachable: true, role })),
        ]
      : [],
  )
  const some = picked.length + changed.length > 0 || inside.on
  const canShare = some && !typing && !addDisabled
  /** Someone's line goes from the list, or holds what the window shows: nothing of theirs waits any more. */
  const settle = (person: string) => {
    add.unpick(person)
    roles.forget(person)
  }

  const shareAll = () => {
    if (!canShare) return
    setSharing(true)
    setFailure(null)
    const words =
      picked.length > 0
        ? sharedWith(picked.map(({ person }) => personName(person)))
        : changed.length === 0
          ? inside.done
          : rolesChanged(changed.map(({ person, role }) => ({ role, name: node?.members.find((member) => member.person === person)?.name ?? NO_NAME })))
    void shareWithEach(nodeId, { named: picked.map(({ person, role }) => ({ person: person.person, role })), changed }, newName, settle)
      .then((why) => why ?? inside.share())
      .catch(() => networkFailure('failed'))
      .then((why) => {
        setSharing(false)
        setFailure(why)
        if (why !== null) return
        showToast(words)
        onClose()
      })
  }

  return {
    add: owner ? add : null,
    addDisabled,
    picked,
    unpick: settle,
    roles: owner ? roles : null,
    yourHandle: node === null || account?.author === node.you ? fullHandle({ handle: account?.handle, domain: account?.domain }) : null,
    chooseRole: roles.choose,
    waits: some || typing,
    canShare,
    sharing,
    shareAll,
    failure,
    inside,
  }
}

export function useShareDialog(nodeId: string, onClose: () => void): ShareWindow {
  const { identity, profile, details, name, reachable, awaited, refresh, alive } = useShareFacts(nodeId)
  const relay = useRelayDown(details, profile, reachable)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)

  const node = details ?? null
  const waiting = waitingFor(node, awaited)
  const waitingLong = useLasting(waiting !== null)
  const { owner, stopped, line, needsName } = standing(identity, profile, node, relay, { for: waiting, lasting: waitingLong })
  // The identity's view is read as the window opens: until it comes, nothing says whether this computer can share.
  const ready = identity.available && profile !== null && details !== undefined && name !== null
  const unnamed = needsName && draft.trim() === ''
  const canCopy = ready && !stopped && !busy && !relay.down && !unnamed
  const newName = needsName ? draft.trim() : null
  const { roles, yourHandle, ...naming } = useNaming(nodeId, node, { owner, stopped, unnamed, down: relay.down }, newName, onClose)

  const copyTo = (node: string) => {
    if (!canCopy) return
    setBusy(true)
    void copyLink(node, newName, refresh, () => alive.current)
      .catch(() => {
        showToast('Aleph couldn’t make an invitation link. Try again.', [], { failed: true })
      })
      .finally(() => {
        if (!alive.current) return
        setBusy(false)
        void refresh()
      })
  }

  const copy = () => {
    copyTo(nodeId)
  }

  const cancel = (invitation: string) => {
    void shareIpc.cancelInvite(nodeId, invitation).then((done) => {
      if (!done.ok) toastFailure(done.reason, 'cancel')
      if (alive.current) void refresh()
    })
  }

  // Still on its way from the relay: whose the node is isn't known here yet.
  const people = waiting === 'node' ? [] : peopleOf(node, { name: profile?.name ?? newName, handle: yourHandle }, roles)
  return {
    ready,
    name: name ?? '',
    needsName,
    draft,
    setDraft,
    people,
    ...naming,
    invitations: node?.invitations ?? [],
    owner,
    line,
    canCopy,
    copy,
    copyInside: copyTo,
    cancel,
    ends: endsBy(node, waiting !== null),
  }
}

function endsBy(node: SharedNodeDetails | null, waiting: boolean): 'stop' | 'leave' | null {
  if (node === null || waiting) return null
  if (node.owner !== node.you) return 'leave'
  return node.keyed ? 'stop' : null
}
