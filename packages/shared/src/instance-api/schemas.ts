// The schema of everything the instance's API says, from which `openapi.ts` makes the public
// document (docs/formats/instance-api.json) and the client takes its types. Each schema is
// declared against the interface it describes, and `schemas.test.ts` holds what it reads
// equal to that interface, optional members included.
// Every object keeps the fields it doesn't know, as a reader of the format does. A rule
// JSON Schema can't state (a real date, no id twice, integers only, the name's rules) is
// added by calling the shape check, so the shape check stays the judge.
// A signed document is accepted by `@aleph/identity` alone; these describe it.

import { z } from 'zod'
import { inboxInvitationProblems } from '../inbox-format.js'
import { inboxDeleteProblems, inboxReadProblems } from '../inbox-request-format.js'
import { linkKeepProblems } from '../link-keep-format.js'
import { OPERATOR_CODE, operatorClaimRequestProblems, operatorOrderRequestProblems } from '../operator-format.js'
import {
  DOMAIN,
  HANDLE_NAME,
  handleClaimProblems,
  handleReleaseProblems,
  nodeReleaseProblems,
  statementProblems,
  tombstoneProblems,
} from '../instance-format.js'
import { BLOCK_PART_CHARS, profileNameProblems, signedBlockProblems, signedProfileProblems, TAG_COLOR } from '../published-format.js'
import { HEX_64, ID, SIGNATURE, WORD } from '../signed-shape.js'
import { STAMP } from '../stamp.js'
import type { PrimitiveType } from '../types/block.js'
import type { DeviceRemoval, DeviceStatement, SignerProof, Statement } from '../types/identity.js'
import type { InboxInvitation, InboxInvitationBody } from '../types/inbox.js'
import type { KeptLinkAnswer, KeptLinkRelease, LinkKeep, LinkKeepAnswer, LinkKeepBody, LinkStanding } from '../types/link-keep.js'
import type { LinkAnswer, RoomOpen } from '../types/shared-node.js'
import {
  MOST_INVITATIONS_PER_INBOX,
  type InboxAnswer,
  type InboxDeleteAnswer,
  type InboxDeleteBody,
  type InboxDeleteRequest,
  type InboxReadBody,
  type InboxReadRequest,
  type InboxWaitAnswer,
  type InvitationAnswer,
} from '../types/inbox-requests.js'
import type {
  InstanceRules,
  ListedKey,
  OperatorAnswer,
  OperatorClaimBody,
  OperatorClaimRequest,
  OperatorOrder,
  OperatorOrderBody,
  OperatorOrderRequest,
} from '../types/operator.js'
import {
  INSTANCE_PROTOCOL,
  MAX_ITEMS_PER_WRITE,
  type AuthorAnswer,
  type BlockListAnswer,
  type BlockSummary,
  type ClaimAnswer,
  type DevicesAnswer,
  type ErrorAnswer,
  type HandleAnswer,
  type HandleClaimBody,
  type HandleReleaseBody,
  type InstanceError,
  type InstanceErrorCode,
  type InstanceInfo,
  type InstanceLimits,
  type ReleaseAnswer,
  type RemovalAnswer,
  type SignedHandleClaim,
  type SignedHandleRelease,
  type SignedNodeRelease,
  type SignedTombstone,
  type NodeReleaseBody,
  type NodeReleaseListAnswer,
  type NodeReleaseSummary,
  type TombstoneBody,
  type TreeAnswer,
  type WellKnownAnswer,
  type WriteBlocksAnswer,
  type WriteBlocksBody,
  type Takedown,
  type TakedownListAnswer,
} from '../types/instance.js'
import {
  GRANT_PURPOSE,
  type ProfileBody,
  type PublishedBlock,
  type PublishedProperty,
  type PublishedTagColor,
  type PublishedValue,
  type PublishGrant,
  type SignedBlock,
  type SignedProfile,
} from '../types/published.js'
import { ERROR_STATUS } from './errors.js'

/** What a schema reads, kept beside its declared type for the type test alone. */
export type Reads<S> = S extends { readonly '~reads'?: infer R } ? R : never

/**
 * Declares a schema as `T`'s. The declared type alone would hide a schema that leaves out an
 * optional member, which is still assignable to `T`.
 */
const describes =
  <T>() =>
  <S extends z.ZodType<T>>(schema: S): z.ZodType<T> & { readonly '~reads'?: z.output<S> } =>
    schema

/** A public key or a SHA-256 digest, as the format writes both. */
export const publicKey = z.string().regex(HEX_64)
/** A block's id. */
export const blockId = z.string().regex(ID)
/** A name on an instance. */
export const handleName = z.string().regex(HANDLE_NAME)
const digest = publicKey
const signature = z.string().regex(SIGNATURE)
const time = z.string().regex(STAMP)
const domain = z.string().regex(DOMAIN)
const word = z.string().regex(WORD)
const count = z.int().nonnegative()
/** The one version of every signed body and statement. */
const version = z.literal(1)

/** One issue for each sentence of a shape check. */
const heldTo =
  (problems: (value: unknown) => string[]) =>
  (value: unknown, context: z.RefinementCtx): void => {
    for (const message of problems(value)) context.addIssue({ code: 'custom', message })
  }

/**
 * `schema`, with the shape check run on the value as it arrived. The parse drops a member
 * named `__proto__`, so a check of its answer would never see one.
 */
const asArrived = <S extends z.ZodType>(problems: (value: unknown) => string[], schema: S) =>
  z.preprocess((value, context) => {
    heldTo(problems)(value, context)
    return value
  }, schema)

// N1's and N2's wire types.

const statementFields = <P extends string>(purpose: z.ZodType<P>) => ({
  v: version,
  purpose,
  issuer: publicKey,
  subject: publicKey,
  issued_at: time,
  sig: signature,
})

export const statement = describes<Statement<string>>()(z.looseObject(statementFields(z.string())))
// A device statement and a removal each hold the shape check, as they arrived, wherever they sit.
export const deviceStatement = describes<DeviceStatement>()(asArrived(statementProblems, z.looseObject(statementFields(z.literal('device')))))
export const deviceRemoval = describes<DeviceRemoval>()(asArrived(statementProblems, z.looseObject(statementFields(z.literal('device-removal')))))
// Any text, so that the schema agrees with the judge on a grant of another purpose that travels
// beside the author's own document, which nobody reads. The cast is what the type test reads.
const grantPurpose = z.string() as z.ZodType<typeof GRANT_PURPOSE>
export const publishGrant = describes<PublishGrant>()(z.looseObject(statementFields(grantPurpose)))
export const signerProof = describes<SignerProof>()(z.looseObject({ device: publicKey, statement: deviceStatement }))

export const publishedValue = describes<PublishedValue>()(
  z.looseObject({
    // Any lowercase word passes, because a reader treats a type it doesn't know as text
    // (docs/formats/signed-block.md, Values). The TypeScript type names today's four, so the
    // cast is what the type test reads here.
    type: word as z.ZodType<PrimitiveType>,
    raw: z.string(),
    refBlockId: blockId.exactOptional(),
  }),
)
export const publishedProperty = describes<PublishedProperty>()(
  z.looseObject({
    name: z.string().min(1),
    values: z.array(publishedValue).min(1),
  }),
)
export const publishedTagColor = describes<PublishedTagColor>()(z.looseObject({ name: z.string().min(1), color: z.string().regex(TAG_COLOR) }))
export const publishedBlock = describes<PublishedBlock>()(
  z.looseObject({
    v: version,
    id: blockId,
    author: publicKey,
    content: z.string(),
    kind: word.exactOptional(),
    calendar: word.exactOptional(),
    children: z.array(blockId).min(1).exactOptional(),
    properties: z.array(publishedProperty).min(1).exactOptional(),
    // The most a part holds is counted in code points, and `.max` counts UTF-16 units, so the
    // most is left to the shape check, which `signedBlock` runs, and told in BEYOND_PARTS. With
    // `.max`, an answer holding a tag of 128 emoji, which every reader accepts, would be refused
    // here: the vector `parts-longest` holds this.
    note: z.string().min(1).exactOptional(),
    task: z.enum(['todo', 'done']).exactOptional(),
    tags: z.array(z.string().min(1)).min(1).exactOptional(),
    tag_colors: z.array(publishedTagColor).min(1).exactOptional(),
    icon: z.string().min(1).exactOptional(),
    code_header: z.string().min(1).exactOptional(),
    created_at: time,
    updated_at: time,
    published_at: time,
  }),
)
export const signedBlock = describes<SignedBlock>()(
  asArrived(signedBlockProblems, z.looseObject({ block: publishedBlock, sig: signature, signer: signerProof, grant: publishGrant.exactOptional() })),
)

export const profileBody = describes<ProfileBody>()(
  z.looseObject({ v: version, author: publicKey, name: z.string().exactOptional(), issued_at: time }).superRefine((card, context) => {
    if (card.name !== undefined) heldTo(profileNameProblems)(card.name, context)
  }),
)
export const signedProfile = describes<SignedProfile>()(
  asArrived(signedProfileProblems, z.looseObject({ profile: profileBody, sig: signature, signer: signerProof, grant: publishGrant.exactOptional() })),
)

// The instance's four signed documents.

export const tombstoneBody = describes<TombstoneBody>()(z.looseObject({ v: version, id: blockId, author: publicKey, unpublished_at: time }))
export const signedTombstone = describes<SignedTombstone>()(
  asArrived(tombstoneProblems, z.looseObject({ tombstone: tombstoneBody, sig: signature, signer: signerProof, grant: publishGrant.exactOptional() })),
)

export const nodeReleaseBody = describes<NodeReleaseBody>()(
  z.looseObject({ v: version, id: blockId, author: publicKey, number: z.int().min(1), announced_at: time.exactOptional(), released_at: time }),
)
export const signedNodeRelease = describes<SignedNodeRelease>()(
  asArrived(nodeReleaseProblems, z.looseObject({ record: nodeReleaseBody, sig: signature, signer: signerProof, grant: publishGrant.exactOptional() })),
)

export const handleClaimBody = describes<HandleClaimBody>()(z.looseObject({ v: version, name: handleName, domain, author: publicKey, claimed_at: time }))
export const signedHandleClaim = describes<SignedHandleClaim>()(
  asArrived(handleClaimProblems, z.looseObject({ claim: handleClaimBody, sig: signature, signer: signerProof, grant: publishGrant.exactOptional() })),
)

export const handleReleaseBody = describes<HandleReleaseBody>()(
  z.looseObject({
    v: version,
    domain,
    author: publicKey,
    released_at: time,
    moved_to: domain.exactOptional(),
  }),
)
export const signedHandleRelease = describes<SignedHandleRelease>()(
  asArrived(handleReleaseProblems, z.looseObject({ release: handleReleaseBody, sig: signature, signer: signerProof })),
)

// An inbox: the invitation left in one, and the two requests about one.

const invitationWrap = z.looseObject({ to: publicKey, box: z.string() })
export const invitationBody = describes<InboxInvitationBody>()(
  z.looseObject({
    v: version,
    to: publicKey,
    from: publicKey,
    handle: handleName,
    domain,
    room: publicKey,
    wraps: z.array(invitationWrap),
    sealed: z.string(),
    sent_at: time,
  }),
)
export const inboxInvitation = describes<InboxInvitation>()(
  asArrived(inboxInvitationProblems, z.looseObject({ invitation: invitationBody, sig: signature, signer: signerProof })),
)
/** What both requests name: the instance, the inbox, when the request was signed and its nonce. */
const asked = { v: version, domain, person: publicKey, asked_at: time, nonce: publicKey }
export const inboxReadBody = describes<InboxReadBody>()(z.looseObject(asked))
export const inboxReadRequest = describes<InboxReadRequest>()(
  asArrived(inboxReadProblems, z.looseObject({ read: inboxReadBody, sig: signature, signer: signerProof })),
)
export const inboxDeleteBody = describes<InboxDeleteBody>()(z.looseObject({ ...asked, from: publicKey, room: publicKey, sent_at: time }))
export const inboxDeleteRequest = describes<InboxDeleteRequest>()(
  asArrived(inboxDeleteProblems, z.looseObject({ delete: inboxDeleteBody, sig: signature, signer: signerProof })),
)

// A node's private link: the two documents of its room the instance keeps, and the write that leaves them.

const nodeLink = z.looseObject({ number: z.int().min(1), public: publicKey })
const nodeSigned = { v: version, issuer: publicKey, seq: count, issued_at: time, sig: signature }
export const roomOpen = describes<RoomOpen>()(z.looseObject({ ...nodeSigned, purpose: z.literal('room-open'), subject: publicKey, node: z.string() }))
const answers = { ...nodeSigned, purpose: z.literal('link-answer'), turn: z.int().min(1), audience: digest }
export const linkAnswer = describes<LinkAnswer>()(
  z.union([
    z.looseObject({ ...answers, opens: z.literal('nothing') }),
    z.looseObject({ ...answers, opens: z.literal('live'), link: nodeLink, relay: z.string(), epoch: count, box: z.string() }),
    z.looseObject({ ...answers, opens: z.literal('release'), link: nodeLink, release: z.int().min(1), digest, box: z.string() }),
  ]),
)
export const linkKeepBody = describes<LinkKeepBody>()(z.looseObject({ v: version, domain, person: publicKey, node: blockId, room: publicKey, answer: digest }))
export const linkKeep = describes<LinkKeep>()(
  asArrived(
    linkKeepProblems,
    z.looseObject({ keep: linkKeepBody, sig: signature, signer: signerProof, open: roomOpen, answer: linkAnswer, sealed: z.string().exactOptional() }),
  ),
)
export const linkStanding = describes<LinkStanding>()(z.looseObject({ turn: count, seq: count, audience: digest }))

// The operator: the claim of an instance, and an order to it.

const admission = z.enum(['listed', 'open'])
const keyList = z.enum(['handles', 'rooms', 'barred'])
/** A limit, which is at least 1. */
const most = z.int().min(1)
export const operatorClaimBody = describes<OperatorClaimBody>()(z.looseObject({ ...asked, code: z.string().regex(OPERATOR_CODE) }))
export const operatorClaimRequest = describes<OperatorClaimRequest>()(
  asArrived(operatorClaimRequestProblems, z.looseObject({ operator_claim: operatorClaimBody, sig: signature, signer: signerProof })),
)
export const operatorOrder = describes<OperatorOrder>()(
  z.union([
    z.looseObject({ do: z.literal('read') }),
    z.looseObject({
      do: z.literal('set'),
      rule: z.enum(['handles', 'rooms', 'blocks_per_author', 'bytes_per_author', 'rooms_per_person']),
      value: z.union([admission, most]),
    }),
    z.looseObject({ do: z.enum(['list', 'unlist']), list: keyList, subject: publicKey }),
    z.looseObject({ do: z.literal('free-name'), name: handleName }),
  ]),
)
export const operatorOrderBody = describes<OperatorOrderBody>()(z.looseObject({ ...asked, order: operatorOrder }))
export const operatorOrderRequest = describes<OperatorOrderRequest>()(
  asArrived(operatorOrderRequestProblems, z.looseObject({ operator_order: operatorOrderBody, sig: signature, signer: signerProof })),
)

// What the instance answers, and what it is sent.

/** `ERROR_STATUS` holds every code, which the compiler holds, so its names are the codes. */
const errorCode = z.enum(Object.keys(ERROR_STATUS) as InstanceErrorCode[])
const item = z.union([z.looseObject({ list: z.enum(['publish', 'unpublish', 'releases']), index: count }), z.looseObject({ list: z.literal('profile') })])

export const takedown = describes<Takedown>()(z.looseObject({ node: blockId, taken_down_at: time, reason: z.string() }))
export const takedownListAnswer = describes<TakedownListAnswer>()(z.looseObject({ takedowns: z.array(takedown) }))
export const instanceError = describes<InstanceError>()(
  z.looseObject({
    code: errorCode,
    message: z.string(),
    item: item.exactOptional(),
    removal: deviceRemoval.exactOptional(),
    takedown: takedown.exactOptional(),
    tombstone: signedTombstone.exactOptional(),
    release: signedHandleRelease.exactOptional(),
    link: linkStanding.exactOptional(),
  }),
)
export const errorAnswer = describes<ErrorAnswer>()(z.looseObject({ error: instanceError }))

export const healthAnswer = z.looseObject({ ok: z.literal(true) })
/** The public document itself, which has no interface of its own. */
export const apiDocumentAnswer = z.looseObject({})

export const instanceLimits = describes<InstanceLimits>()(
  z.looseObject({
    block_bytes: count,
    request_bytes: count,
    blocks_per_author: count,
    bytes_per_author: count,
    names_per_author: count,
    items_per_write: count,
    removals_per_person: count,
    // Optional, as every member added to this answer after the first instances is: a client talks to instances of many versions.
    invitation_bytes: count.exactOptional(),
    invitations_per_inbox: count.exactOptional(),
    invitations_per_sender: count.exactOptional(),
  }),
)
export const instanceInfo = describes<InstanceInfo>()(
  z.looseObject({
    protocol: z.literal(INSTANCE_PROTOCOL),
    domain,
    registration: z.enum(['open', 'listed']),
    limits: instanceLimits,
    source: z.string(),
  }),
)

export const writeBlocksBody = describes<WriteBlocksBody>()(
  z.looseObject({
    publish: z.array(signedBlock).max(MAX_ITEMS_PER_WRITE).exactOptional(),
    unpublish: z.array(signedTombstone).max(MAX_ITEMS_PER_WRITE).exactOptional(),
    releases: z.array(signedNodeRelease).max(MAX_ITEMS_PER_WRITE).exactOptional(),
    profile: signedProfile.exactOptional(),
  }),
)
export const writeBlocksAnswer = describes<WriteBlocksAnswer>()(
  z.looseObject({
    published: z.array(z.enum(['stored', 'resigned', 'unchanged'])),
    unpublished: z.array(z.enum(['unpublished', 'unchanged'])),
    released: z.array(z.enum(['stored', 'resigned', 'unchanged'])).exactOptional(),
    profile: z.enum(['stored', 'resigned', 'unchanged']).exactOptional(),
  }),
)

export const blockSummary = describes<BlockSummary>()(
  z.looseObject({
    id: blockId,
    fingerprint: digest,
    published_at: time,
    updated_at: time,
    signer: publicKey,
    device: publicKey,
    withheld: z.literal(true).exactOptional(),
    taken_down: blockId.exactOptional(),
  }),
)
export const blockListAnswer = describes<BlockListAnswer>()(z.looseObject({ blocks: z.array(blockSummary), more: blockId.exactOptional() }))
export const nodeReleaseSummary = describes<NodeReleaseSummary>()(
  z.looseObject({
    id: blockId,
    number: z.int().min(1),
    announced_at: time.exactOptional(),
    released_at: time,
    fingerprint: digest,
    signer: publicKey,
    device: publicKey,
    withheld: z.literal(true).exactOptional(),
  }),
)
export const nodeReleaseListAnswer = describes<NodeReleaseListAnswer>()(z.looseObject({ releases: z.array(nodeReleaseSummary), more: blockId.exactOptional() }))
export const treeAnswer = describes<TreeAnswer>()(z.looseObject({ blocks: z.array(signedBlock), truncated: z.boolean() }))

export const claimAnswer = describes<ClaimAnswer>()(
  z.looseObject({
    result: z.enum(['claimed', 'renamed', 'unchanged']),
    name: handleName,
    author: publicKey,
  }),
)
export const handleAnswer = describes<HandleAnswer>()(
  z.looseObject({
    name: handleName,
    domain,
    author: publicKey,
    current: handleName,
    claim: signedHandleClaim,
    profile: signedProfile.exactOptional(),
  }),
)
export const authorAnswer = describes<AuthorAnswer>()(
  z.looseObject({
    author: publicKey,
    blocks: count,
    name: handleName.exactOptional(),
    former_names: z.array(handleName).exactOptional(),
    claim: signedHandleClaim.exactOptional(),
    release: signedHandleRelease.exactOptional(),
    profile: signedProfile.exactOptional(),
  }),
)
export const releaseAnswer = describes<ReleaseAnswer>()(z.looseObject({ result: z.enum(['released', 'unchanged']), blocks_removed: count }))
export const devicesAnswer = describes<DevicesAnswer>()(
  z.looseObject({
    person: publicKey,
    // Here a statement arrives by itself. Inside a signer's proof it is judged with the document it signs for.
    statements: z.array(deviceStatement),
    removals: z.array(deviceRemoval),
  }),
)
export const removalAnswer = describes<RemovalAnswer>()(z.looseObject({ result: z.enum(['stored', 'unchanged']) }))
export const wellKnownAnswer = describes<WellKnownAnswer>()(z.looseObject({ names: z.record(handleName, publicKey) }))
export const invitationAnswer = describes<InvitationAnswer>()(z.looseObject({ result: z.enum(['stored', 'unchanged']) }))
export const inboxAnswer = describes<InboxAnswer>()(z.looseObject({ invitations: z.array(inboxInvitation).max(MOST_INVITATIONS_PER_INBOX) }))
export const inboxDeleteAnswer = describes<InboxDeleteAnswer>()(z.looseObject({ result: z.enum(['deleted', 'unchanged']) }))
export const inboxWaitAnswer = describes<InboxWaitAnswer>()(z.looseObject({ result: z.enum(['changed', 'quiet']), mark: count }))
export const linkKeepAnswer = describes<LinkKeepAnswer>()(z.looseObject({ result: z.enum(['stored', 'unchanged']) }))
export const keptLinkAnswer = describes<KeptLinkAnswer>()(z.looseObject({ open: roomOpen, answer: linkAnswer }))
export const keptLinkRelease = describes<KeptLinkRelease>()(z.looseObject({ sealed: z.string() }))

export const instanceRules = describes<InstanceRules>()(
  z.looseObject({ handles: admission, rooms: admission, blocks_per_author: most, bytes_per_author: most, rooms_per_person: most }),
)
export const listedKey = describes<ListedKey>()(z.looseObject({ subject: publicKey, added_at: time, name: handleName.exactOptional() }))
export const operatorAnswer = describes<OperatorAnswer>()(
  z.looseObject({
    rules: instanceRules,
    lists: z.looseObject({ handles: z.array(listedKey), rooms: z.array(listedKey), barred: z.array(listedKey) }),
  }),
)

/** The schemas the public document names, each with its component's id and description. */
export const apiSchemas = z.registry<{ id?: string; description: string }>()
// A member with no id of its own takes its description and stays inside its component.
apiSchemas.add(grantPurpose, {
  description: `Must be \`${GRANT_PURPOSE}\`. It is judged where the grant is read, which answers \`bad-grant\` for any other.`,
})

/** The rules of a signed document that JSON Schema can't state, told to whoever reads the document alone. */
const BEYOND =
  'Beyond this schema, every number in it is an integer from 0 to 2^53 - 1, every string is well-formed text and every time names a date that exists.'
/** The rules of a block's further parts that this schema leaves to the shape check. */
const BEYOND_PARTS =
  `A note holds at most ${BLOCK_PART_CHARS.note.toLocaleString('en')} characters, a tag ${BLOCK_PART_CHARS.tags}, ` +
  `an icon ${BLOCK_PART_CHARS.icon} and a code header ${BLOCK_PART_CHARS.code_header}, each counted in Unicode code points. ` +
  'A note and a code header hold no line break, and an icon holds no white space. ' +
  "Each entry of tag_colors names one of the block's tags, and no tag is named twice."

const COMPONENTS: ReadonlyArray<[z.ZodType, string, string]> = [
  [statement, 'Statement', "A claim by a person's key about another key, signed by the person's key."],
  [deviceStatement, 'DeviceStatement', 'The person approves a device.'],
  [deviceRemoval, 'DeviceRemoval', 'The person removes a device. It is permanent for that device key.'],
  [publishGrant, 'PublishGrant', 'The statement by which the key a block is published under lets a person publish under it.'],
  [signerProof, 'SignerProof', "What a signer attaches to what it signed: its key and the person's statement about that key."],
  [publishedValue, 'PublishedValue', 'One value of a published field.'],
  [publishedProperty, 'PublishedProperty', 'One field of a published block that holds values, by the name its author sees.'],
  [publishedTagColor, 'PublishedTagColor', 'The colour of one tag of a published block.'],
  [
    publishedBlock,
    'PublishedBlock',
    `The body a block's signature and fingerprint cover, every field of it, unknown ones included. ${BEYOND} No child or tag is listed twice. ${BEYOND_PARTS}`,
  ],
  [
    signedBlock,
    'SignedBlock',
    'A block as it travels: the body, a device signature, the proof of that device and, for another key, the grant. See docs/formats/signed-block.md.',
  ],
  [
    profileBody,
    'ProfileBody',
    "The body of a profile card: the name people read beside the author's handle. The name's rules are in docs/formats/signed-block.md, The name's rules.",
  ],
  [signedProfile, 'SignedProfile', `A profile card as it travels, with the same proof a block carries. ${BEYOND}`],
  [tombstoneBody, 'TombstoneBody', 'The body of a request to unpublish: from unpublished_at on, this address holds nothing.'],
  [signedTombstone, 'SignedTombstone', `A request to unpublish as it travels, with the same proof a block carries. ${BEYOND}`],
  [
    nodeReleaseBody,
    'NodeReleaseBody',
    'The body of a release record: at released_at the author gave readers of the node a new version. number is 1 for the first and rises with each. announced_at is the time of the latest release that was announced, so it is earlier than released_at, or absent, for a release made quietly.',
  ],
  [signedNodeRelease, 'SignedNodeRelease', `A release record as it travels, with the same proof a block carries. ${BEYOND}`],
  [handleClaimBody, 'HandleClaimBody', 'The body of a claim of a name: author goes by name on the instance at domain.'],
  [signedHandleClaim, 'SignedHandleClaim', `A claim of a name as it travels, with the same proof a block carries. ${BEYOND}`],
  [handleReleaseBody, 'HandleReleaseBody', 'The body of a request to leave: author has left the instance at domain, and moved_to says where it went.'],
  [signedHandleRelease, 'SignedHandleRelease', `A request to leave as it travels. Only a device of the author's own key may sign it. ${BEYOND}`],
  [instanceError, 'InstanceError', 'What an instance says when it refuses, with the document that lets a reader verify why.'],
  [errorAnswer, 'ErrorAnswer', "The body of every answer that isn't a success."],
  [healthAnswer, 'HealthAnswer', 'The instance is running.'],
  [apiDocumentAnswer, 'ApiDocument', 'This document.'],
  [instanceLimits, 'InstanceLimits', 'The limits an instance holds its callers to, which its operator sets.'],
  [instanceInfo, 'InstanceInfo', "The instance's protocol, its domain, who may take a name, its limits and where its source is."],
  [
    writeBlocksBody,
    'WriteBlocksBody',
    "A write: blocks to publish, requests to unpublish, release records and the author's card, stored together or not at all. It holds 1 to 1,000 items.",
  ],
  [writeBlocksAnswer, 'WriteBlocksAnswer', "One result for each item of a write, in the request's order."],
  [takedown, 'Takedown', "A node the instance's operator took down, when, and what they wrote to its author. The nodes under it went with it."],
  [takedownListAnswer, 'TakedownListAnswer', "The nodes of an author's that the operator took down, in the order of their ids."],
  [blockSummary, 'BlockSummary', "One published block in an author's list, without its body."],
  [blockListAnswer, 'BlockListAnswer', "A page of an author's blocks, in the order of their ids. more is the last id when there are more."],
  [nodeReleaseSummary, 'NodeReleaseSummary', "The latest release of one node in an author's list: what its record says, and who signed it."],
  [
    nodeReleaseListAnswer,
    'NodeReleaseListAnswer',
    "A page of the latest release of each of an author's nodes, in the order of their ids. more is the last id when there are more.",
  ],
  [treeAnswer, 'TreeAnswer', 'A block and the published blocks under it. truncated says that the limit cut the answer short.'],
  [claimAnswer, 'ClaimAnswer', 'The answer of a claim of a name.'],
  [handleAnswer, 'HandleAnswer', "Who a name resolves to. current is the author's name today, which differs from name when name is a former one."],
  [authorAnswer, 'AuthorAnswer', 'What an instance holds about one author.'],
  [releaseAnswer, 'ReleaseAnswer', 'The answer of a request to leave.'],
  [devicesAnswer, 'DevicesAnswer', 'The device statements an instance has seen for a person, and the removals it holds.'],
  [removalAnswer, 'RemovalAnswer', 'The answer of an uploaded removal.'],
  [wellKnownAnswer, 'WellKnownAnswer', 'The key of the name asked for, or no name.'],
  [
    invitationBody,
    'InboxInvitationBody',
    "What the sender of an invitation signs, in clear: who it is for, who shares, the handle and the domain the sender states, the room of the node, a sealed box, and the box's key wrapped for the person's key and for each of their computers.",
  ],
  [
    inboxInvitation,
    'InboxInvitation',
    `An invitation to a shared node as it is left in an inbox. See docs/formats/shared-node.md, An invitation in an inbox. Its sealed box holds at most 4,096 bytes, and it holds at most 17 wraps, each for a key of its own and one of them for the person it is for. ${BEYOND}`,
  ],
  [inboxReadBody, 'InboxReadBody', 'The body of a request to read an inbox: person asks the instance at domain for their inbox, at asked_at.'],
  [inboxReadRequest, 'InboxReadRequest', `A request to read an inbox as it travels. Only a device of its person may sign it. ${BEYOND}`],
  [
    inboxDeleteBody,
    'InboxDeleteBody',
    "The body of a request to delete an invitation: the one in person's inbox from the sender from, for room, that was signed at sent_at.",
  ],
  [
    inboxDeleteRequest,
    'InboxDeleteRequest',
    `A request to delete an invitation as it travels. A device of the inbox's person may sign it, and so may one of the sender. ${BEYOND}`,
  ],
  [invitationAnswer, 'InvitationAnswer', 'The answer of an invitation left in an inbox.'],
  [inboxAnswer, 'InboxAnswer', 'Every invitation in an inbox, as each was stored, the one that arrived first at the top.'],
  [inboxDeleteAnswer, 'InboxDeleteAnswer', 'The answer of a request to delete an invitation.'],
  [
    inboxWaitAnswer,
    'InboxWaitAnswer',
    "The answer of a wait: the inbox changed, or nothing changed in the wait's time. mark is the number the instance raises with each change to the inbox, which the next wait names as after.",
  ],
  [roomOpen, 'RoomOpen', "The first document of a shared node's room: the node's key says which node it is and who owns it. See docs/formats/shared-node.md."],
  [linkAnswer, 'LinkAnswer', "What a node's private link opens, signed by the node's key. See docs/formats/shared-node.md, The link's answer."],
  [
    linkKeepBody,
    'LinkKeepBody',
    "What a computer of the owner's signs to keep a link's answer at an instance. answer is the SHA-256 of the answer's canonical JSON.",
  ],
  [
    linkKeep,
    'LinkKeep',
    `A write of a link as it travels: what the owner's computer signed, the room's open, the answer and, for an answer that opens a release the instance doesn't hold, its sealed bytes as base64. ${BEYOND}`,
  ],
  [linkStanding, 'LinkStanding', "Where the instance stands in a room's answers: the turn, the number and the audience of the last one it took."],
  [linkKeepAnswer, 'LinkKeepAnswer', 'The answer of a write of a link.'],
  [keptLinkAnswer, 'KeptLinkAnswer', "What a link opens: the room's open and the answer that holds."],
  [keptLinkRelease, 'KeptLinkRelease', "The sealed bytes of the release a link opens, as base64. Their SHA-256 is the answer's digest."],
  [operatorClaimBody, 'OperatorClaimBody', 'The body of a claim of an instance: person runs the instance at domain, whose log printed code.'],
  [operatorClaimRequest, 'OperatorClaimRequest', `A claim of an instance as it travels. Only a device of its person may sign it. ${BEYOND}`],
  [
    operatorOrder,
    'OperatorOrder',
    'One order: read answers the rules and lists, set changes a rule (handles and rooms take listed or open, the others a whole number from 1), list and unlist add a key to a list and take it off, and free-name lets go of a handle whose holder has nothing published.',
  ],
  [operatorOrderBody, 'OperatorOrderBody', 'The body of an order: person, who runs the instance at domain, orders order.'],
  [operatorOrderRequest, 'OperatorOrderRequest', `An order as it travels. Only a device of the operator may sign it. ${BEYOND}`],
  [instanceRules, 'InstanceRules', 'What the operator sets while the instance runs.'],
  [listedKey, 'ListedKey', "A key on one of the operator's lists, with the handle it holds here, if any."],
  [operatorAnswer, 'OperatorAnswer', "The instance's rules and lists of keys, as they stand after the claim or the order."],
]
for (const [schema, id, description] of COMPONENTS) apiSchemas.add(schema, { id, description })
