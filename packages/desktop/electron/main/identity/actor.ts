// This computer as it acts for its person outside the identity service
// (docs/plans/shared-node.md, step 6, D31): what a shared node needs
// signed, sealed or opened with this computer's keys, each as a function, so
// no seed leaves this folder. The sharing service is its one caller.
//
// Each call opens the sealed seed for that one operation and wipes it after,
// as every other use of a key here does (`context.ts`). The actor names the
// person and the device it was made for: after a recovery gives this computer
// a new device key, a call answers `stale` and its caller asks for a new
// actor. A call that can't reach its key throws an `ActorError`, whose
// message is a reason's name and never what a key or a document held.

import { randomBytes } from 'node:crypto'
import {
  joinAnswerCard,
  makeInboxInvitation,
  makeJoinRequest,
  makeLinkJoin,
  makeMemberLeave,
  makeMemberAccept,
  makeProfile,
  makeRelayHello,
  makeWrap,
  openInboxInvitation,
  openKeyWrap,
  openOwnerWrap,
  openPassedInvitation,
  passInvitationKey,
  publicKeyOf,
  sealChange,
  sealReading,
  signInboxDelete,
  signInboxNote,
  signInboxRead,
  signLinkKeep,
  signProfile,
  type InboxNoteInput,
  type Invitation,
  type InvitationInput,
  type ReadingInput,
  type RecordInput,
  type WrapInput,
} from '@aleph/identity'
import type {
  DeviceRemoval,
  InboxDeleteRequest,
  InboxInvitation,
  InboxNote,
  InboxReadRequest,
  InvitationWrap,
  JoinAnswer,
  JoinRequest,
  KeyWrap,
  LinkAnswer,
  LinkJoin,
  LinkKeep,
  MemberLeave,
  MemberAccept,
  OpenedInvitation,
  OwnerWrap,
  PublicKeyHex,
  RelayHello,
  RoomOpen,
  SignedChange,
  SignedProfile,
  SignerProof,
} from '@aleph/shared'
import { isRemoved, localNow, withPersonKey, withSealed, type Context } from './context.js'
import { removalsFor } from './removals.js'
import { readProfile, writeProfile } from './store.js'

/** Why an actor's call did no work: the key store's reasons, or a device key that is no longer the one the actor was made for. */
class ActorError extends Error {
  constructor(readonly reason: 'locked' | 'unavailable' | 'key-store' | 'stale') {
    super(reason)
    this.name = 'ActorError'
  }
}

/** This computer, acting for its person. Every function that needs a key opens it for that call alone. */
export interface Actor {
  readonly person: PublicKeyHex
  readonly device: PublicKeyHex
  /** The proof that this device signs as the person. */
  readonly proof: SignerProof
  /** Whether the person checked their recovery sheet, through which a node's key is recovered (D23). */
  readonly sheetConfirmed: boolean
  /** The person's other computers, approved and not removed, by their keys: each is given the key of every node the person owns (D23). */
  readonly devices: readonly PublicKeyHex[]
  /** One record: `input.bytes` sealed under this device's key for the room and `epochKey`, in a signed envelope (D20, D21). */
  sealChange(input: RecordInput, epochKey: Uint8Array): Promise<{ signed: SignedChange; sealed: Uint8Array }>
  /** The copy a page reads through a link that lets people edit, sealed as a record is (docs/formats/shared-node.md, The reading copy). */
  sealReading(input: ReadingInput, epochKey: Uint8Array): Promise<{ signed: SignedChange; sealed: Uint8Array }>
  /** The content key a wrap holds, opened with this device's key or, on a computer that holds it, the person's; null when it opens with neither. */
  openWrap(wrap: KeyWrap): Promise<Uint8Array | null>
  /**
   * The seed of `room`'s key that an owner wrap holds (D23), for the caller to wipe: opened with this device's key when the wrap
   * names it, or with the person's on a computer that holds it, as one does after a recovery; null when it opens with neither.
   */
  openOwnerWrap(wrap: OwnerWrap, room: PublicKeyHex): Promise<Uint8Array | null>
  /** `bytes` sealed by this computer's key store, as the JSON a file holds; null when the store can't seal now. */
  seal(bytes: Uint8Array): Promise<unknown>
  /** The bytes `seal` sealed, for the caller to wipe; null for anything this store didn't seal. */
  unseal(sealed: unknown): Promise<Uint8Array | null>
  /** A content key wrapped for a person's or a device's key, signed by this device (D25, D26). */
  wrap(input: WrapInput & { epochKey: Uint8Array }): Promise<KeyWrap>
  /** This person's leave of `room`, signed by this device (D24): it gives up the membership the statement numbered `grant` gave. */
  leave(input: { room: PublicKeyHex; grant: number; at: number }): Promise<MemberLeave>
  /** This device's word that the person took the node of `room`, naming the grant that holds for them (docs/formats/shared-node.md, Accepting). */
  accept(input: { room: PublicKeyHex; grant: number; at: number }): Promise<MemberAccept>
  /** This device's hello to a relay (D36). */
  hello(input: { challenge: string; relay: string }): Promise<RelayHello>
  /** A request to join by an invitation, with the person's card sealed for the owner (D32). */
  joinRequest(input: { link: Invitation; card: SignedProfile; at: number }): Promise<JoinRequest>
  /** This person's join of `room` by the link whose key `linkSeed` is, for the audience numbered `turn` (docs/formats/shared-node.md, The link). */
  linkJoin(input: { room: PublicKeyHex; turn: number; at: number }, linkSeed: Uint8Array): Promise<LinkJoin>
  /** The owner's card an answer to this device's request carries, opened with this device's key; null when it holds none that opens and checks. */
  answerCard(answer: JoinAnswer): Promise<SignedProfile | null>
  /** An invitation for a person's inbox at their instance, signed by this device (docs/formats/shared-node.md, An invitation in an inbox). */
  invite(input: InvitationInput): Promise<InboxInvitation>
  /**
   * What an invitation in this person's inbox says, opened with the wrap made for this device or, on a computer that
   * holds it, the one made for the person's key. When neither opens it, each of `boxes` is tried with this device's key:
   * they are the invitation's key as the person's other computers passed it, and a false one opens nothing. An
   * invitation nothing here opens answers `no-wrap`, or the reason a wrap that was there gave. `invitation` passed its
   * check already.
   */
  openInvitation(invitation: InboxInvitation, boxes?: readonly string[]): Promise<OpenedInvitation>
  /**
   * The key of an invitation in this person's inbox wrapped for each of the computers in `to`, for a note that passes it
   * to them: read through this device's wrap, the person's key or one of `boxes`, in that order. Empty when none opens it.
   */
  passKeys(invitation: InboxInvitation, to: readonly PublicKeyHex[], boxes?: readonly string[]): Promise<InvitationWrap[]>
  /** This device's note for its person's other computers, which the workspace's folder carries (docs/plans/network-1-people.md, section 10). */
  inboxNote(input: InboxNoteInput): Promise<InboxNote>
  /** This device's request to read its person's inbox at the instance at `domain` (docs/formats/instance-api.md, The two requests). */
  inboxRead(input: { domain: string; at: number }): Promise<InboxReadRequest>
  /**
   * This device's request to delete one invitation from `person`'s inbox at `domain`: the one from `from` for `room`
   * signed at `sentAt`. This person is the inbox's, or the invitation's sender.
   */
  inboxDelete(input: { domain: string; person: PublicKeyHex; from: PublicKeyHex; room: PublicKeyHex; sentAt: string; at: number }): Promise<InboxDeleteRequest>
  /** This device's write of what the link of its person's node opens, for the instance at `domain` (docs/formats/instance-api.md, The links). */
  keepLink(input: { domain: string; open: RoomOpen; answer: LinkAnswer; sealed?: Uint8Array }): Promise<LinkKeep>
  /** The person's profile card, null before they gave a name. */
  card(): SignedProfile | null
  /** Signs a card with `name` and keeps it as the person's. Throws for a name the card's rules refuse. */
  setName(name: string): Promise<SignedProfile>
  /** The removals a check of `signer`'s signature takes on this computer. */
  removalsFor(signer: SignerProof): DeviceRemoval[]
}

/** 64 lowercase hex characters drawn at random, so two requests of one second are two documents. */
const nonce = (): string => randomBytes(32).toString('hex')

/** The person's card `profile.json` holds, when it is this person's. A card's signature is checked by whoever reads it from another. */
function cardOf(ctx: Context, person: PublicKeyHex): SignedProfile | null {
  const card = readProfile(ctx.dir)
  return card !== null && card.profile.author === person ? card : null
}

/** The keys an invitation in the person's inbox is opened with on one computer. */
export interface InvitationKeys {
  device: PublicKeyHex
  /** `task` with this device's seed. */
  withDevice<T>(task: (seed: Uint8Array) => T): Promise<T>
  /** `task` with the person's seed, or null on a computer that doesn't hold it. */
  withPerson<T>(task: (seed: Uint8Array) => T): Promise<T | null>
  removalsFor(signer: SignerProof): DeviceRemoval[]
}

/**
 * The first answer `attempt` gives that isn't null, through each key that may open `invitation`: this device's, when the
 * sender wrapped for it, then the person's, then each of `boxes` with this device's. A computer approved with the code
 * words holds its own key alone, and one approved after the invitation was made needs a box.
 */
async function throughEach<T>(
  keys: InvitationKeys,
  invitation: InboxInvitation,
  boxes: readonly string[],
  attempt: (seed: Uint8Array, box?: string) => T | null,
): Promise<T | null> {
  const wrapped = invitation.invitation.wraps.some((wrap) => wrap.to === keys.device)
  const own = (wrapped ? await keys.withDevice((seed) => attempt(seed)) : null) ?? (await keys.withPerson((seed) => attempt(seed)))
  if (own !== null || boxes.length === 0) return own
  return keys.withDevice((seed) => {
    for (const box of boxes) {
      const through = attempt(seed, box)
      if (through !== null) return through
    }
    return null
  })
}

/** The actor's two calls that need an invitation's key, over the keys of one computer. The tests' actor takes them too, so the order of the keys has one home. */
export function invitationCalls(keys: InvitationKeys): Pick<Actor, 'openInvitation' | 'passKeys'> {
  return {
    async openInvitation(invitation, boxes = []) {
      const known = { removals: keys.removalsFor(invitation.signer) }
      let refused: OpenedInvitation & { ok: false } = { ok: false, reason: 'no-wrap' }
      const opened = await throughEach(keys, invitation, boxes, (seed, box) => {
        const read = box === undefined ? openInboxInvitation(invitation, seed, known) : openPassedInvitation(invitation, box, seed, known)
        if (read.ok) return read
        // What a wrap of the sender's own answers is kept: no box that arrives later mends it. A box that fails says nothing of the invitation.
        if (box === undefined && refused.reason === 'no-wrap') refused = read
        return null
      })
      return opened ?? refused
    },
    async passKeys(invitation, to, boxes = []) {
      if (to.length === 0) return []
      const passed = await throughEach(keys, invitation, boxes, (seed, box) => {
        const wraps = passInvitationKey(invitation, seed, to, box)
        return wraps.length > 0 ? wraps : null
      })
      return passed ?? []
    },
  }
}

/**
 * This computer's actor, or null when it can't act: no identity here, one
 * that doesn't read, a removed computer, or a passphrase store still locked.
 */
export async function actorOf(ctx: Context): Promise<Actor | null> {
  const local = await localNow(ctx)
  if (local.kind !== 'identity' || isRemoved(local.known, local.state.device) || ctx.store.locked()) return null
  const { person, device, statement, sheetConfirmed } = local.state
  const proof: SignerProof = { device, statement }
  const devices = [...new Set(local.known.devices.map((record) => record.statement.subject))]
    .filter((other) => other !== device && !isRemoved(local.known, other))
    .sort()
  /** `use` with this device's seed, opened for it alone. */
  const withDevice = async <T>(use: (seed: Uint8Array) => T): Promise<T> => {
    const done = await withSealed(ctx, 'device', (seed) => {
      if (publicKeyOf(seed) !== device) throw new ActorError('stale')
      return use(seed)
    })
    if (!done.ok) throw new ActorError(done.reason === 'locked' || done.reason === 'unavailable' ? done.reason : 'key-store')
    return done.value
  }
  return {
    person,
    device,
    proof,
    sheetConfirmed,
    devices,
    sealChange: (input, epochKey) => withDevice((seed) => sealChange(input, epochKey, seed, proof)),
    sealReading: (input, epochKey) => withDevice((seed) => sealReading(input, epochKey, seed, proof)),
    async openWrap(wrap) {
      if (wrap.wrap.kind === 'device') return wrap.wrap.to === device ? withDevice((seed) => openKeyWrap(wrap, seed)) : null
      if (wrap.wrap.to !== person) return null
      const opened = await withPersonKey(ctx, person, (seed) => openKeyWrap(wrap, seed))
      return opened.ok ? opened.value : null
    },
    async openOwnerWrap(wrap, room) {
      if (wrap.kind === 'device') return wrap.subject === device ? withDevice((seed) => openOwnerWrap(wrap, seed, room)) : null
      if (wrap.subject !== person) return null
      const opened = await withPersonKey(ctx, person, (seed) => openOwnerWrap(wrap, seed, room))
      return opened.ok ? opened.value : null
    },
    async seal(bytes) {
      const sealed = await ctx.store.seal(bytes)
      return sealed.ok ? sealed.sealed : null
    },
    async unseal(sealed) {
      const opened = await ctx.store.open(sealed)
      if (!opened.ok) return null
      try {
        return opened.secret.use((bytes) => new Uint8Array(bytes))
      } finally {
        opened.secret.wipe()
      }
    },
    wrap: (input) => withDevice((seed) => makeWrap(input, seed, proof)),
    leave: (input) => withDevice((seed) => makeMemberLeave(input, seed, proof)),
    accept: (input) => withDevice((seed) => makeMemberAccept(input, seed, proof)),
    hello: (input) => withDevice((seed) => makeRelayHello(input, seed, proof)),
    joinRequest: (input) => withDevice((seed) => makeJoinRequest(input, seed, proof)),
    linkJoin: (input, linkSeed) => withDevice((seed) => makeLinkJoin(input, linkSeed, seed, proof)),
    answerCard: (answer) => withDevice((seed) => joinAnswerCard(answer, seed)),
    invite: (input) => withDevice((seed) => makeInboxInvitation(input, seed, proof)),
    ...invitationCalls({
      device,
      withDevice,
      async withPerson(task) {
        const done = await withPersonKey(ctx, person, task)
        return done.ok ? done.value : null
      },
      removalsFor: (signer) => removalsFor(ctx, signer),
    }),
    inboxNote: (input) => withDevice((seed) => signInboxNote(input, seed, proof)),
    inboxRead: ({ domain, at }) => withDevice((seed) => signInboxRead({ domain, person, askedAt: at, nonce: nonce() }, seed, proof)),
    inboxDelete: ({ at, ...named }) => withDevice((seed) => signInboxDelete({ ...named, askedAt: at, nonce: nonce() }, seed, proof)),
    keepLink: (input) => withDevice((seed) => signLinkKeep(input, seed, proof)),
    card: () => cardOf(ctx, person),
    async setName(name) {
      const profile = makeProfile({ author: person, name: name.trim(), issuedAt: ctx.clock() })
      const card = await withDevice((seed) => signProfile(profile, seed, proof))
      writeProfile(ctx.dir, card)
      return card
    },
    removalsFor: (signer) => removalsFor(ctx, signer),
  }
}
