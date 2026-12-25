// The schema of everything the instance's API says, from which `openapi.ts` makes the public
// document (docs/formats/instance-api.json) and the client takes its types. Each schema is
// declared against the interface it describes, so the compiler refuses one that drifts.
// Every object keeps the fields it doesn't know, as a reader of the format does. A rule
// JSON Schema can't state (a real date, no id twice, integers only, the name's rules) is
// added with `superRefine`, which calls the shape check, so the shape check stays the judge.
// A signed document is accepted by `@aleph/identity` alone; these describe it.

import { z } from 'zod'
import { DOMAIN, HANDLE_NAME, handleClaimProblems, handleReleaseProblems, tombstoneProblems } from '../instance-format.js'
import { profileNameProblems, signedBlockProblems, signedProfileProblems } from '../published-format.js'
import { HEX_64, ID, SIGNATURE, WORD } from '../signed-shape.js'
import { STAMP } from '../stamp.js'
import type { PrimitiveType } from '../types/block.js'
import type { DeviceRemoval, DeviceStatement, SignerProof, Statement } from '../types/identity.js'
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
  type SignedTombstone,
  type TombstoneBody,
  type TreeAnswer,
  type WellKnownAnswer,
  type WriteBlocksAnswer,
  type WriteBlocksBody,
} from '../types/instance.js'
import {
  GRANT_PURPOSE,
  type ProfileBody,
  type PublishedBlock,
  type PublishedProperty,
  type PublishedValue,
  type PublishGrant,
  type SignedBlock,
  type SignedProfile,
} from '../types/published.js'
import { ERROR_STATUS } from './errors.js'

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

// N1's and N2's wire types.

const statementFields = <P extends string>(purpose: z.ZodType<P>) => ({
  v: version,
  purpose,
  issuer: publicKey,
  subject: publicKey,
  issued_at: time,
  sig: signature,
})

export const statement: z.ZodType<Statement<string>> = z.looseObject(statementFields(z.string()))
export const deviceStatement: z.ZodType<DeviceStatement> = z.looseObject(statementFields(z.literal('device')))
export const deviceRemoval: z.ZodType<DeviceRemoval> = z.looseObject(statementFields(z.literal('device-removal')))
export const publishGrant: z.ZodType<PublishGrant> = z.looseObject(statementFields(z.literal(GRANT_PURPOSE)))
export const signerProof: z.ZodType<SignerProof> = z.looseObject({ device: publicKey, statement: deviceStatement })

export const publishedValue: z.ZodType<PublishedValue> = z.looseObject({
  // Any lowercase word passes, because a reader treats a type it doesn't know as text
  // (docs/formats/signed-block.md, Values). The TypeScript type names today's four.
  type: word as z.ZodType<PrimitiveType>,
  raw: z.string(),
  refBlockId: blockId.exactOptional(),
})
export const publishedProperty: z.ZodType<PublishedProperty> = z.looseObject({
  name: z.string().min(1),
  values: z.array(publishedValue).min(1),
})
export const publishedBlock: z.ZodType<PublishedBlock> = z.looseObject({
  v: version,
  id: blockId,
  author: publicKey,
  content: z.string(),
  kind: word.exactOptional(),
  children: z.array(blockId).min(1).exactOptional(),
  properties: z.array(publishedProperty).min(1).exactOptional(),
  created_at: time,
  updated_at: time,
  published_at: time,
})
export const signedBlock: z.ZodType<SignedBlock> = z
  .looseObject({ block: publishedBlock, sig: signature, signer: signerProof, grant: publishGrant.exactOptional() })
  .superRefine(heldTo(signedBlockProblems))

export const profileBody: z.ZodType<ProfileBody> = z
  .looseObject({ v: version, author: publicKey, name: z.string().exactOptional(), issued_at: time })
  .superRefine((card, context) => {
    if (card.name !== undefined) heldTo(profileNameProblems)(card.name, context)
  })
export const signedProfile: z.ZodType<SignedProfile> = z
  .looseObject({ profile: profileBody, sig: signature, signer: signerProof, grant: publishGrant.exactOptional() })
  .superRefine(heldTo(signedProfileProblems))

// The instance's three signed documents.

export const tombstoneBody: z.ZodType<TombstoneBody> = z.looseObject({ v: version, id: blockId, author: publicKey, unpublished_at: time })
export const signedTombstone: z.ZodType<SignedTombstone> = z
  .looseObject({ tombstone: tombstoneBody, sig: signature, signer: signerProof, grant: publishGrant.exactOptional() })
  .superRefine(heldTo(tombstoneProblems))

export const handleClaimBody: z.ZodType<HandleClaimBody> = z.looseObject({ v: version, name: handleName, domain, author: publicKey, claimed_at: time })
export const signedHandleClaim: z.ZodType<SignedHandleClaim> = z
  .looseObject({ claim: handleClaimBody, sig: signature, signer: signerProof, grant: publishGrant.exactOptional() })
  .superRefine(heldTo(handleClaimProblems))

export const handleReleaseBody: z.ZodType<HandleReleaseBody> = z.looseObject({
  v: version,
  domain,
  author: publicKey,
  released_at: time,
  moved_to: domain.exactOptional(),
})
export const signedHandleRelease: z.ZodType<SignedHandleRelease> = z
  .looseObject({ release: handleReleaseBody, sig: signature, signer: signerProof })
  .superRefine(heldTo(handleReleaseProblems))

// What the instance answers, and what it is sent.

/** `ERROR_STATUS` holds every code, which the compiler holds, so its names are the codes. */
const errorCode = z.enum(Object.keys(ERROR_STATUS) as InstanceErrorCode[])
const item = z.union([z.looseObject({ list: z.enum(['publish', 'unpublish']), index: count }), z.looseObject({ list: z.literal('profile') })])

export const instanceError: z.ZodType<InstanceError> = z.looseObject({
  code: errorCode,
  message: z.string(),
  item: item.exactOptional(),
  removal: deviceRemoval.exactOptional(),
  tombstone: signedTombstone.exactOptional(),
  release: signedHandleRelease.exactOptional(),
})
export const errorAnswer: z.ZodType<ErrorAnswer> = z.looseObject({ error: instanceError })

export const healthAnswer = z.looseObject({ ok: z.literal(true) })
/** The public document itself, which has no interface of its own. */
export const apiDocumentAnswer = z.looseObject({})

export const instanceLimits: z.ZodType<InstanceLimits> = z.looseObject({
  block_bytes: count,
  request_bytes: count,
  blocks_per_author: count,
  bytes_per_author: count,
  names_per_author: count,
  items_per_write: count,
})
export const instanceInfo: z.ZodType<InstanceInfo> = z.looseObject({
  protocol: z.literal(INSTANCE_PROTOCOL),
  domain,
  registration: z.enum(['open', 'listed']),
  limits: instanceLimits,
  source: z.string(),
})

export const writeBlocksBody: z.ZodType<WriteBlocksBody> = z.looseObject({
  publish: z.array(signedBlock).max(MAX_ITEMS_PER_WRITE).exactOptional(),
  unpublish: z.array(signedTombstone).max(MAX_ITEMS_PER_WRITE).exactOptional(),
  profile: signedProfile.exactOptional(),
})
export const writeBlocksAnswer: z.ZodType<WriteBlocksAnswer> = z.looseObject({
  published: z.array(z.enum(['stored', 'resigned', 'unchanged'])),
  unpublished: z.array(z.enum(['unpublished', 'unchanged'])),
  profile: z.enum(['stored', 'resigned', 'unchanged']).exactOptional(),
})

export const blockSummary: z.ZodType<BlockSummary> = z.looseObject({
  id: blockId,
  fingerprint: digest,
  published_at: time,
  signer: publicKey,
  device: publicKey,
  withheld: z.literal(true).exactOptional(),
})
export const blockListAnswer: z.ZodType<BlockListAnswer> = z.looseObject({ blocks: z.array(blockSummary), more: blockId.exactOptional() })
export const treeAnswer: z.ZodType<TreeAnswer> = z.looseObject({ blocks: z.array(signedBlock), truncated: z.boolean() })

export const claimAnswer: z.ZodType<ClaimAnswer> = z.looseObject({
  result: z.enum(['claimed', 'renamed', 'unchanged']),
  name: handleName,
  author: publicKey,
})
export const handleAnswer: z.ZodType<HandleAnswer> = z.looseObject({
  name: handleName,
  domain,
  author: publicKey,
  current: handleName,
  claim: signedHandleClaim,
  profile: signedProfile.exactOptional(),
})
export const authorAnswer: z.ZodType<AuthorAnswer> = z.looseObject({
  author: publicKey,
  blocks: count,
  name: handleName.exactOptional(),
  former_names: z.array(handleName).exactOptional(),
  claim: signedHandleClaim.exactOptional(),
  release: signedHandleRelease.exactOptional(),
  profile: signedProfile.exactOptional(),
})
export const releaseAnswer: z.ZodType<ReleaseAnswer> = z.looseObject({ result: z.enum(['released', 'unchanged']), blocks_removed: count })
export const devicesAnswer: z.ZodType<DevicesAnswer> = z.looseObject({
  person: publicKey,
  statements: z.array(deviceStatement),
  removals: z.array(deviceRemoval),
})
export const removalAnswer: z.ZodType<RemovalAnswer> = z.looseObject({ result: z.enum(['stored', 'unchanged']) })
export const wellKnownAnswer: z.ZodType<WellKnownAnswer> = z.looseObject({ names: z.record(handleName, publicKey) })

/** The schemas the public document names, each with its component's id and description. */
export const apiSchemas = z.registry<{ id: string; description: string }>()

/** The rules of a signed document that JSON Schema can't state, told to whoever reads the document alone. */
const BEYOND =
  'Beyond this schema, every number in it is an integer from 0 to 2^53 - 1, every string is well-formed text and every time names a date that exists.'

const COMPONENTS: ReadonlyArray<[z.ZodType, string, string]> = [
  [statement, 'Statement', "A claim by a person's key about another key, signed by the person's key."],
  [deviceStatement, 'DeviceStatement', 'The person approves a device.'],
  [deviceRemoval, 'DeviceRemoval', 'The person removes a device. It is permanent for that device key.'],
  [publishGrant, 'PublishGrant', 'The statement by which the key a block is published under lets a person publish under it.'],
  [signerProof, 'SignerProof', "What a signer attaches to what it signed: its key and the person's statement about that key."],
  [publishedValue, 'PublishedValue', 'One value of a published field.'],
  [publishedProperty, 'PublishedProperty', 'One field of a published block that holds values, by the name its author sees.'],
  [
    publishedBlock,
    'PublishedBlock',
    `The body a block's signature and fingerprint cover, every field of it, unknown ones included. ${BEYOND} No child is listed twice.`,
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
    "A write: blocks to publish, requests to unpublish and the author's card, stored together or not at all. It holds 1 to 1,000 items.",
  ],
  [writeBlocksAnswer, 'WriteBlocksAnswer', "One result for each item of a write, in the request's order."],
  [blockSummary, 'BlockSummary', "One published block in an author's list, without its body."],
  [blockListAnswer, 'BlockListAnswer', "A page of an author's blocks, in the order of their ids. more is the last id when there are more."],
  [treeAnswer, 'TreeAnswer', 'A block and the published blocks under it. truncated says that the limit cut the answer short.'],
  [claimAnswer, 'ClaimAnswer', 'The answer of a claim of a name.'],
  [handleAnswer, 'HandleAnswer', "Who a name resolves to. current is the author's name today, which differs from name when name is a former one."],
  [authorAnswer, 'AuthorAnswer', 'What an instance holds about one author.'],
  [releaseAnswer, 'ReleaseAnswer', 'The answer of a request to leave.'],
  [devicesAnswer, 'DevicesAnswer', 'The device statements an instance has seen for a person, and the removals it holds.'],
  [removalAnswer, 'RemovalAnswer', 'The answer of an uploaded removal.'],
  [wellKnownAnswer, 'WellKnownAnswer', 'The key of the name asked for, or no name.'],
]
for (const [schema, id, description] of COMPONENTS) apiSchemas.add(schema, { id, description })
