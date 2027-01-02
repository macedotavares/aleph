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
// Everyone else is `useShareEveryone`'s: its choice waits for the same press,
// and goes last, so a node is made public only once the people are settled. A
// day of the Calendar, and a row inside a shared node, can't be shared with
// people by themselves, so their window has Everyone else alone (`alone`).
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
  type NodeAudience,
  type PublishAccount,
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
import { CAME_NOTE, LINK_TOASTS, waitsLine } from '../lib/link-words.js'
import { BUTTONS, TOASTS } from '../lib/published-words.js'
import { openPublish } from '../lib/publish-open.js'
import { closeSharingDialog } from '../lib/sharing-dialogs.js'
import { showToast } from '../lib/toast.js'
import { localDataService } from '../services/local-data-service.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { useIdentity } from './useIdentity.js'
import { useLasting } from './useLasting.js'
import { useNodesInside, type NodesInside, type PersonHere } from './useNodesInside.js'
import { publishedCalls, usePublishedView } from './usePublished.js'
import { isByLink, type OpenTo } from './useShareLink.js'
import { useShareEveryone, type ShareEveryone } from './useShareEveryone.js'
import { useSharePerson, type SharePerson } from './useSharePerson.js'
import { useShareRoles, type PersonRole, type ShareRoles } from './useShareRoles.js'
import { insideSharedNode, refreshShareState } from './useShareState.js'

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

interface PersonLineOf {
  key: PublicKeyHex
  name: string
  handle: string | null
  note: string | undefined
  /** The owner can take them out from here. */
  removable: boolean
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
  people: Array<PersonLineOf & ({ role: MemberRole } | { standing: string })>
  /** The people named in the window, whom Share shares with, and what each may do. */
  picked: Array<{ person: NetworkPerson; role: MemberRole }>
  /** Chooses what someone may do, which holds from the press of Share. */
  chooseRole: (person: PublicKeyHex, role: MemberRole) => void
  unpick: (person: string) => void
  /** Who can open it beside the people; null for someone who can't choose, on a node that isn't theirs or is still on its way. */
  everyone: ShareEveryone | null
  /** Who besides its people can open the node, for someone in it who isn't its owner. Null for anyone else, and where nobody can. */
  openTo: OpenTo | null
  /** Makes the choice by link hold and copies the link, or opens its page. The window stays open. */
  copyLink: () => void
  openLink: () => void
  /** Nobody can be named in the node, so the window has Everyone else alone. */
  alone: boolean
  /** Something waits for the window's button, with Cancel beside it: someone to share with, rights to change, a handle still in the field, or a choice under Everyone else. */
  waits: boolean
  /** What the press gives: Share, or Done where all it does is make the node private again. */
  gives: boolean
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

/** Whether nobody can be named in the node: a year, a month or a day, or a row inside a shared node, whose people are the node's. */
async function standsAlone(nodeId: string): Promise<boolean> {
  await refreshShareState([nodeId])
  if (insideSharedNode(nodeId)) return true
  try {
    return await localDataService.isCalendarBlock(nodeId)
  } catch {
    // why: with no answer the window offers people, and the service refuses a node that can't be shared.
    return false
  }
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
  const [alone, setAlone] = useState<boolean | null>(null)
  const alive = useRef(true)
  const asked = useRef(false)

  const refresh = useCallback(async () => {
    const nextAlone = await standsAlone(nodeId)
    const nextProfile = await shareIpc.profile()
    const nextDetails = detailsOf(nodeId)
    let reach: RelayReach | null = null
    const nextAwaited = nextDetails === null && (await shareIpc.awaited()).includes(nodeId)
    // A node on its way here is shared already: nothing is asked of the relay new nodes go through.
    if (nextDetails === null && !nextAwaited && !nextAlone) {
      asked.current = true
      const answer = await shareIpc.reach()
      reach = answer.ok ? answer : null
    }
    if (!alive.current) return
    setProfile(nextProfile)
    setDetails(nextDetails)
    setReachable(reach)
    setAwaited(nextAwaited)
    setAlone(nextAlone)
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

  return { identity, profile, details, name, reachable, awaited, alone, refresh, alive }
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
  if (node === null) return [{ key: 'you', ...yourLine(you.name, you.handle), removable: false, standing: memberStanding(true, 'edit') }]
  return node.members.map((member) => {
    const { person } = member
    const handle = fullHandle(member)
    if (person === node.you)
      return {
        key: person,
        ...yourLine(member.name ?? you.name, handle ?? you.handle),
        removable: false,
        standing: memberStanding(person === node.owner, member.role),
      }
    const note = member.byLink === true ? CAME_NOTE : member.waiting === true ? NOT_ACCEPTED_YET : undefined
    const line = { key: person, name: member.name ?? NO_NAME, handle, note, removable: roles !== null }
    // What someone who came by the link may do is the link's to give, so nobody chooses it here.
    if (roles === null || member.byLink === true) return { ...line, standing: memberStanding(person === node.owner, member.role) }
    return { ...line, role: roles.roleOf(person) }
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

/** What a press of Share would do: for the people named or given other rights (`some`), and for everyone else (`opens`). */
interface Press {
  some: boolean
  opens: boolean
  typing: boolean
}

/** Whether Share can be pressed: each half that waits is ready to go, and no handle is half typed. */
function pressable({ some, opens, typing }: Press, held: { addDisabled: boolean; sharing: boolean }, everyone: ShareEveryone | null): boolean {
  if (typing || held.sharing || !(some || opens)) return false
  if (some && held.addDisabled) return false
  return !opens || everyone?.canCommit === true
}

/** The name typed for this person's card, kept where no person is given the node, whose grants carry it. */
async function keepTyped(newName: string | null): Promise<string | null> {
  const kept = await keepName(newName === '' ? null : newName)
  return kept.ok ? null : networkFailure(kept.reason)
}

interface NamingFacts extends Pick<Standing, 'owner' | 'stopped'> {
  unnamed: boolean
  down: boolean
  newName: string | null
  everyone: ShareEveryone | null
}

/** Everyone in the node but this person, and those who wait for Share, with what each may do. */
function peopleHere(node: SharedNodeDetails | null, picked: ShareWindow['picked'], roles: ShareRoles): PersonHere[] {
  const others = node?.members.filter(({ person }) => person !== node.you) ?? []
  return [
    ...others.map(({ person, name, handle }) => ({ person, name: name ?? NO_NAME, reachable: handle !== undefined, role: roles.roleOf(person) })),
    ...picked.map(({ person, role }) => ({ person: person.person, name: personName(person), reachable: true, role })),
  ]
}

/** This person's handle in full, where the node is theirs or the one the account on the instance signs as. */
const ownHandle = (node: SharedNodeDetails | null, account: PublishAccount | undefined): string | null =>
  node === null || account?.author === node.you ? fullHandle({ handle: account?.handle, domain: account?.domain }) : null

/**
 * Naming people by their handle, which only the owner does, and the one press that shares with them. `onClose` hears
 * whether who can open the node beside the people changed.
 */
function useNaming(
  nodeId: string,
  node: SharedNodeDetails | null,
  { owner, stopped, unnamed, down, newName, everyone }: NamingFacts,
  onClose: (opened: boolean) => void,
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
  const inside = useNodesInside(nodeId, owner ? peopleHere(node, picked, roles) : [])
  const some = picked.length + changed.length > 0 || inside.on
  const opens = everyone?.pending === true
  const canShare = pressable({ some, opens, typing }, { addDisabled, sharing }, everyone)
  /** Someone's line goes from the list, or holds what the window shows: nothing of theirs waits any more. */
  const settle = (person: string) => {
    add.unpick(person)
    roles.forget(person)
  }

  /** What the people's part of the press did, for the toast; null where it had none. */
  const peopleWords = (): string | null => {
    if (picked.length > 0) return sharedWith(picked.map(({ person }) => personName(person)))
    if (changed.length === 0) return inside.on ? inside.done : null
    return rolesChanged(changed.map(({ person, role }) => ({ role, name: node?.members.find((member) => member.person === person)?.name ?? NO_NAME })))
  }

  const shareAll = () => {
    if (!canShare) return
    setSharing(true)
    setFailure(null)
    const words = peopleWords()
    const people = some
      ? shareWithEach(nodeId, { named: picked.map(({ person, role }) => ({ person: person.person, role })), changed }, newName, settle).then(
          (why) => why ?? inside.share(),
        )
      : keepTyped(newName)
    void people
      .catch(() => networkFailure('failed'))
      .then(async (why) => {
        // Everyone last, and only once the people are settled. Why it was refused shows under its own choice.
        const settled = why === null && (everyone === null || (await everyone.commit()))
        setSharing(false)
        setFailure(why)
        if (!settled) return
        if (words !== null) showToast(words)
        onClose(opens)
      })
  }

  return {
    add: owner ? add : null,
    addDisabled,
    picked,
    unpick: settle,
    roles: owner ? roles : null,
    yourHandle: ownHandle(node, account),
    chooseRole: roles.choose,
    waits: some || typing || opens,
    gives: some || typing || everyone?.gives === true,
    canShare,
    sharing,
    shareAll,
    failure,
    inside,
  }
}

/** The toast once who can open the node beside its people is what was chosen. `before` is what the window showed as the press was made. */
function toldOthers(before: ShareEveryone, name: string): void {
  const title = before.plan?.title ?? before.closing?.title ?? name
  const { to, link } = before
  if (isByLink(to)) {
    const words = link.reset ? LINK_TOASTS.reset(title) : LINK_TOASTS.opened(to, title)
    showToast(words, [{ label: BUTTONS.copyLink, run: () => void before.readLink().then(copied(to)) }])
    return
  }
  if (to === 'people') {
    // A closing one of the servers hasn't heard of yet is told as it stands: the link still opens the node there.
    const waits = before.stillWaits()
    showToast(before.shuts ? TOASTS.closed(title) : waits === null ? LINK_TOASTS.closed(title) : waitsLine(waits, false))
    return
  }
  const address = before.plan?.address ?? null
  const copy = () => {
    if (address !== null) void navigator.clipboard.writeText(address)
  }
  showToast(TOASTS.opened(title), address === null ? [] : [{ label: BUTTONS.copyLink, run: copy }])
}

/** Puts the link on the clipboard and says who it opens for (backlog #2186). */
const copied = (to: NodeAudience) => async (link: string | null) => {
  if (link === null || !isByLink(to)) return
  await navigator.clipboard.writeText(link)
  showToast(LINK_TOASTS.copied[to])
}

/** The presses that read the node's link. One of them makes the choice hold first, since a link copied before that would open nothing. */
function useLinkPresses(everyone: ShareEveryone, newName: string | null): Pick<ShareWindow, 'copyLink' | 'openLink'> {
  const held = async (): Promise<string | null> => {
    if (everyone.pending && ((await keepTyped(newName)) !== null || !(await everyone.commit()))) return null
    return everyone.readLink()
  }
  return {
    copyLink: () => void held().then(copied(everyone.to)),
    openLink: () =>
      void held().then((link) => {
        if (link !== null) void publishedCalls.openInBrowser(link)
      }),
  }
}

/** The invitation links: making one, which copies it, and cancelling one that waits. */
function useInvitations(
  nodeId: string,
  { canMake, newName }: { canMake: boolean; newName: string | null },
  { refresh, alive }: Pick<ReturnType<typeof useShareFacts>, 'refresh' | 'alive'>,
): Pick<ShareWindow, 'canCopy' | 'copy' | 'copyInside' | 'cancel'> {
  const [busy, setBusy] = useState(false)
  const canCopy = canMake && !busy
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
  return { canCopy, copy, copyInside: copyTo, cancel }
}

/**
 * Whether the window can draw: the identity's view is read as it opens, and until it comes nothing says whether this
 * computer can share.
 */
function allRead(read: {
  available: boolean
  profile: SharingProfile | null
  details: SharedNodeDetails | null | undefined
  name: string | null
  alone: boolean | null
  everyoneRead: boolean
}): boolean {
  const { available, profile, details, name, alone, everyoneRead } = read
  return available && everyoneRead && profile !== null && details !== undefined && name !== null && alone !== null
}

/** A day's full name, with its year, once publishing has answered. */
const dayTitle = (audience: Pick<ShareEveryone, 'plan'>, name: string | null): string => audience.plan?.title ?? name ?? ''

/** A day goes to no relay, so none is ever missing for it. */
const ASKS_NO_RELAY: RelayReach = { online: true, apart: null }

export function useShareDialog(nodeId: string, onClose: () => void): ShareWindow {
  const { identity, profile, details, name, reachable, awaited, alone, refresh, alive } = useShareFacts(nodeId)
  const relay = useRelayDown(details, profile, alone === true ? ASKS_NO_RELAY : reachable)
  const { ready: everyoneRead, ...audience } = useShareEveryone(nodeId, details ?? null, (domain) => {
    // The instance holds no handle of this person's: the set-up asks for one, and ends in this window.
    closeSharingDialog()
    openPublish(nodeId, 'share', { askHandle: true, ...(domain === undefined ? {} : { domain }) })
  })
  const [draft, setDraft] = useState('')

  const node = details ?? null
  const waiting = waitingFor(node, awaited)
  const waitingLong = useLasting(waiting !== null)
  const { owner, stopped, line, needsName } = standing(identity, profile, node, relay, { for: waiting, lasting: waitingLong })
  const ready = allRead({ available: identity.available, profile, details, name, alone, everyoneRead })
  const unnamed = needsName && draft.trim() === ''
  const canMake = ready && !stopped && !relay.down && !unnamed
  const newName = needsName ? draft.trim() : null
  const everyone = owner && identityLine(identity, 'share') === null ? audience : null
  const { roles, yourHandle, ...naming } = useNaming(nodeId, node, { owner, stopped, unnamed, down: relay.down, newName, everyone }, (opened) => {
    if (opened) toldOthers(audience, name ?? '')
    onClose()
  })

  const invitations = useInvitations(nodeId, { canMake, newName }, { refresh, alive })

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
    everyone,
    openTo: openTo(node),
    ...useLinkPresses(audience, newName),
    alone: false,
    invitations: node?.invitations ?? [],
    owner,
    line,
    ...invitations,
    ends: endsBy(node, waiting !== null),
    // A day goes by its full name, as its page's title reads. Nobody is named in it, so no relay and no name is asked for.
    ...(alone === true && { alone, name: dayTitle(audience, name), needsName: false, line: identityLine(identity, 'share') }),
  }
}

/** What someone in the node who isn't its owner is told of everyone else: the owner has the choice itself there. */
function openTo(node: SharedNodeDetails | null): OpenTo | null {
  if (node === null || node.owner === node.you) return null
  if (node.everyone !== undefined) return { everyone: node.everyone }
  return node.link === undefined ? null : { link: node.link }
}

function endsBy(node: SharedNodeDetails | null, waiting: boolean): 'stop' | 'leave' | null {
  if (node === null || waiting) return null
  if (node.owner !== node.you) return 'leave'
  return node.keyed ? 'stop' : null
}
