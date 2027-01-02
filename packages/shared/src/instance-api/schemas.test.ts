import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, expectTypeOf, it } from 'vitest'
import type { z } from 'zod'
import type { DeviceRemoval, DeviceStatement, SignerProof, Statement } from '../types/identity.js'
import type { InboxInvitation, InboxInvitationBody } from '../types/inbox.js'
import type * as inbox from '../types/inbox-requests.js'
import type * as instance from '../types/instance.js'
import type * as links from '../types/link-keep.js'
import type * as operator from '../types/operator.js'
import type {
  ProfileBody,
  PublishedBlock,
  PublishedProperty,
  PublishedTagColor,
  PublishedValue,
  PublishGrant,
  SignedBlock,
  SignedProfile,
} from '../types/published.js'
import type { LinkAnswer, RoomOpen } from '../types/shared-node.js'
import { openApiDocument } from './openapi.js'
import * as schemas from './schemas.js'
import {
  inboxDeleteRequest,
  inboxInvitation,
  inboxReadRequest,
  operatorClaimRequest,
  operatorOrderRequest,
  signedBlock,
  signedHandleClaim,
  signedHandleRelease,
  signedProfile,
  signedTombstone,
  type Reads,
} from './schemas.js'

// The schema of each signed document is held to `@aleph/identity`'s judge over the vectors:
// what the judge accepts fits the schema, and what it calls malformed or of an unknown version
// doesn't. A case refused for another reason may go either way, since the schema names a
// statement's purpose, which the judge reports as `bad-statement`.

interface Case {
  name: string
  expect: string
  signed?: unknown
  text?: string
  other?: unknown
}

const here = import.meta.dirname

/** The groups `names` of a vectors file. A case of `invitations` holds its document under `invitation`, and the others under `signed`. */
function groupsOf(file: string, names: readonly string[]): Record<string, Case[]> {
  const read = JSON.parse(readFileSync(path.resolve(here, '../../fixtures', file), 'utf8')) as Record<string, Array<Case & { invitation?: unknown }>>
  return Object.fromEntries(names.map((name) => [name, (read[name] ?? []).map((held) => ({ ...held, signed: held.signed ?? held.invitation }))]))
}

// N2's `changes` are left out, because no route carries a change.
const GROUPS: Record<string, Case[]> = {
  ...groupsOf('signed-block-vectors.json', ['blocks', 'profiles']),
  ...groupsOf('instance-vectors.json', ['tombstones', 'claims', 'releases', 'inbox_reads', 'inbox_deletes', 'operator_claims', 'operator_orders']),
  ...groupsOf('shared-node-vectors.json', ['invitations']),
}

const SCHEMAS: ReadonlyArray<[string, z.ZodType]> = [
  ['blocks', signedBlock],
  ['profiles', signedProfile],
  ['tombstones', signedTombstone],
  ['claims', signedHandleClaim],
  ['releases', signedHandleRelease],
  ['inbox_reads', inboxReadRequest],
  ['inbox_deletes', inboxDeleteRequest],
  ['operator_claims', operatorClaimRequest],
  ['operator_orders', operatorOrderRequest],
  ['invitations', inboxInvitation],
]

/** The documents a case holds: its one, parsed from text when held so, and the second card of the case that has two. */
function documentsOf(vector: Case): unknown[] {
  const first: unknown = vector.text === undefined ? vector.signed : JSON.parse(vector.text)
  return vector.other === undefined ? [first] : [first, vector.other]
}

describe.each(SCHEMAS)('the schema of %s', (group, schema) => {
  const cases = GROUPS[group] ?? []

  it('accepts every case the judge accepts', () => {
    const refused = cases.filter((vector) => vector.expect === 'ok' && documentsOf(vector).some((value) => !schema.safeParse(value).success))
    expect(refused.map((vector) => vector.name)).toEqual([])
  })

  it('refuses every case the judge calls malformed or of an unknown version', () => {
    const accepted = cases.filter(
      (vector) =>
        (vector.expect === 'malformed' || vector.expect === 'unknown-version') && documentsOf(vector).some((value) => schema.safeParse(value).success),
    )
    expect(accepted.map((vector) => vector.name)).toEqual([])
  })
})

describe('the schemas', () => {
  it('read more than 100 cases, so an empty file cannot pass', () => {
    expect(Object.values(GROUPS).flat().length).toBeGreaterThan(100)
  })

  it('take a grant of another purpose, which the judge refuses only where it reads the grant', () => {
    const blocks = GROUPS['blocks'] ?? []
    const read = blocks.find((vector) => vector.name === 'grant-wrong-purpose')
    expect(read?.expect).toBe('bad-grant')
    expect(signedBlock.safeParse(read?.signed).success).toBe(true)
    const stray = blocks.find((vector) => vector.name === 'own-block-with-grant')?.signed as { grant: object }
    expect(signedBlock.safeParse({ ...stray, grant: { ...stray.grant, purpose: 'device' } }).success).toBe(true)
    expect(signedBlock.safeParse({ ...stray, grant: { ...stray.grant, purpose: 1 } }).success).toBe(false)
  })

  it('hold a statement that arrives by itself to a statement’s shape, as it arrived', () => {
    const key = 'a'.repeat(64)
    const made = { v: 1, issuer: key, subject: key, issued_at: '2026-12-23T10:15:00Z', sig: 'b'.repeat(128) }
    const removal = { ...made, purpose: 'device-removal' }
    const devices = (statements: object[], removals: object[]) => schemas.devicesAnswer.safeParse({ person: key, statements, removals }).success
    expect(devices([{ ...made, purpose: 'device' }], [removal])).toBe(true)
    expect(schemas.deviceRemoval.safeParse(removal).success).toBe(true)
    // An object literal would set the prototype, so the member is parsed, as it arrives.
    const held = JSON.parse('{ "__proto__": 1 }') as object
    for (const extra of [held, { later: 0.5 }]) {
      expect(schemas.deviceRemoval.safeParse({ ...removal, ...extra }).success).toBe(false)
      expect(schemas.deviceStatement.safeParse({ ...made, purpose: 'device', ...extra }).success).toBe(false)
      expect(devices([{ ...made, purpose: 'device', ...extra }], [])).toBe(false)
      expect(devices([], [{ ...removal, ...extra }])).toBe(false)
    }
  })

  it('take neither . nor .. as an id, in a path or in a body', () => {
    expect(['.', '..'].filter((id) => schemas.blockId.safeParse(id).success)).toEqual([])
    expect(schemas.blockId.safeParse('...').success).toBe(true)
  })

  it('stay out of the main entry of the package', () => {
    expect(readFileSync(path.resolve(here, '../index.ts'), 'utf8')).not.toContain('instance-api')
  })
})

/**
 * A type without the index signature by which a loose object keeps the fields it doesn't know.
 * The interface goes through it too, which writes an intersection such as `PublishedValue` as
 * the one object `toEqualTypeOf` can compare.
 */
type Known<T> = T extends readonly unknown[]
  ? { [I in keyof T]: Known<T[I]> }
  : T extends object
    ? { [K in keyof T as string extends K ? (unknown extends T[K] ? never : K) : K]: Known<T[K]> }
    : T
type Read<S> = Known<Reads<S>>
type S = typeof schemas

// Checked by `pnpm typecheck`: vitest runs these lines without reading a type.
/** The type lines of N1’s and N2’s wire types. */
function wireTypes(): void {
  expectTypeOf<Read<S['statement']>>().toEqualTypeOf<Known<Statement<string>>>()
  expectTypeOf<Read<S['deviceStatement']>>().toEqualTypeOf<Known<DeviceStatement>>()
  expectTypeOf<Read<S['deviceRemoval']>>().toEqualTypeOf<Known<DeviceRemoval>>()
  expectTypeOf<Read<S['publishGrant']>>().toEqualTypeOf<Known<PublishGrant>>()
  expectTypeOf<Read<S['signerProof']>>().toEqualTypeOf<Known<SignerProof>>()
  // `type` is cast to `PrimitiveType` in the schema, which passes any lowercase word.
  expectTypeOf<Read<S['publishedValue']>>().toEqualTypeOf<Known<PublishedValue>>()
  expectTypeOf<Read<S['publishedProperty']>>().toEqualTypeOf<Known<PublishedProperty>>()
  expectTypeOf<Read<S['publishedTagColor']>>().toEqualTypeOf<Known<PublishedTagColor>>()
  expectTypeOf<Read<S['publishedBlock']>>().toEqualTypeOf<Known<PublishedBlock>>()
  expectTypeOf<Read<S['signedBlock']>>().toEqualTypeOf<Known<SignedBlock>>()
  expectTypeOf<Read<S['profileBody']>>().toEqualTypeOf<Known<ProfileBody>>()
  expectTypeOf<Read<S['signedProfile']>>().toEqualTypeOf<Known<SignedProfile>>()
}

/** The type lines of the instance’s documents. */
function instanceDocuments(): void {
  expectTypeOf<Read<S['tombstoneBody']>>().toEqualTypeOf<Known<instance.TombstoneBody>>()
  expectTypeOf<Read<S['signedTombstone']>>().toEqualTypeOf<Known<instance.SignedTombstone>>()
  expectTypeOf<Read<S['handleClaimBody']>>().toEqualTypeOf<Known<instance.HandleClaimBody>>()
  expectTypeOf<Read<S['signedHandleClaim']>>().toEqualTypeOf<Known<instance.SignedHandleClaim>>()
  expectTypeOf<Read<S['handleReleaseBody']>>().toEqualTypeOf<Known<instance.HandleReleaseBody>>()
  expectTypeOf<Read<S['signedHandleRelease']>>().toEqualTypeOf<Known<instance.SignedHandleRelease>>()
}

/** The type lines of what an instance answers and is sent. */
function answers(): void {
  expectTypeOf<Read<S['instanceError']>>().toEqualTypeOf<Known<instance.InstanceError>>()
  expectTypeOf<Read<S['errorAnswer']>>().toEqualTypeOf<Known<instance.ErrorAnswer>>()
  expectTypeOf<Read<S['instanceLimits']>>().toEqualTypeOf<Known<instance.InstanceLimits>>()
  expectTypeOf<Read<S['instanceInfo']>>().toEqualTypeOf<Known<instance.InstanceInfo>>()
  expectTypeOf<Read<S['writeBlocksBody']>>().toEqualTypeOf<Known<instance.WriteBlocksBody>>()
  expectTypeOf<Read<S['writeBlocksAnswer']>>().toEqualTypeOf<Known<instance.WriteBlocksAnswer>>()
  expectTypeOf<Read<S['blockSummary']>>().toEqualTypeOf<Known<instance.BlockSummary>>()
  expectTypeOf<Read<S['takedown']>>().toEqualTypeOf<Known<instance.Takedown>>()
  expectTypeOf<Read<S['takedownListAnswer']>>().toEqualTypeOf<Known<instance.TakedownListAnswer>>()
  expectTypeOf<Read<S['blockListAnswer']>>().toEqualTypeOf<Known<instance.BlockListAnswer>>()
  expectTypeOf<Read<S['treeAnswer']>>().toEqualTypeOf<Known<instance.TreeAnswer>>()
  expectTypeOf<Read<S['claimAnswer']>>().toEqualTypeOf<Known<instance.ClaimAnswer>>()
  expectTypeOf<Read<S['handleAnswer']>>().toEqualTypeOf<Known<instance.HandleAnswer>>()
  expectTypeOf<Read<S['authorAnswer']>>().toEqualTypeOf<Known<instance.AuthorAnswer>>()
  expectTypeOf<Read<S['releaseAnswer']>>().toEqualTypeOf<Known<instance.ReleaseAnswer>>()
  expectTypeOf<Read<S['devicesAnswer']>>().toEqualTypeOf<Known<instance.DevicesAnswer>>()
  expectTypeOf<Read<S['removalAnswer']>>().toEqualTypeOf<Known<instance.RemovalAnswer>>()
  expectTypeOf<Read<S['wellKnownAnswer']>>().toEqualTypeOf<Known<instance.WellKnownAnswer>>()
}

/** The type lines of a node's release: the record and an author's list of them. */
function nodeReleaseTypes(): void {
  expectTypeOf<Read<S['nodeReleaseBody']>>().toEqualTypeOf<Known<instance.NodeReleaseBody>>()
  expectTypeOf<Read<S['signedNodeRelease']>>().toEqualTypeOf<Known<instance.SignedNodeRelease>>()
  expectTypeOf<Read<S['nodeReleaseSummary']>>().toEqualTypeOf<Known<instance.NodeReleaseSummary>>()
  expectTypeOf<Read<S['nodeReleaseListAnswer']>>().toEqualTypeOf<Known<instance.NodeReleaseListAnswer>>()
}

/** The type lines of an inbox: the invitation, the two requests and the four answers. */
function inboxTypes(): void {
  expectTypeOf<Read<S['invitationBody']>>().toEqualTypeOf<Known<InboxInvitationBody>>()
  expectTypeOf<Read<S['inboxInvitation']>>().toEqualTypeOf<Known<InboxInvitation>>()
  expectTypeOf<Read<S['inboxReadBody']>>().toEqualTypeOf<Known<inbox.InboxReadBody>>()
  expectTypeOf<Read<S['inboxReadRequest']>>().toEqualTypeOf<Known<inbox.InboxReadRequest>>()
  expectTypeOf<Read<S['inboxDeleteBody']>>().toEqualTypeOf<Known<inbox.InboxDeleteBody>>()
  expectTypeOf<Read<S['inboxDeleteRequest']>>().toEqualTypeOf<Known<inbox.InboxDeleteRequest>>()
  expectTypeOf<Read<S['invitationAnswer']>>().toEqualTypeOf<Known<inbox.InvitationAnswer>>()
  expectTypeOf<Read<S['inboxAnswer']>>().toEqualTypeOf<Known<inbox.InboxAnswer>>()
  expectTypeOf<Read<S['inboxDeleteAnswer']>>().toEqualTypeOf<Known<inbox.InboxDeleteAnswer>>()
  expectTypeOf<Read<S['inboxWaitAnswer']>>().toEqualTypeOf<Known<inbox.InboxWaitAnswer>>()
}

/** The type lines of a node's private link: its room's two documents, the write, and what it answers. */
function linkTypes(): void {
  expectTypeOf<Read<S['roomOpen']>>().toEqualTypeOf<Known<RoomOpen>>()
  expectTypeOf<Read<S['linkAnswer']>>().toEqualTypeOf<Known<LinkAnswer>>()
  expectTypeOf<Read<S['linkKeepBody']>>().toEqualTypeOf<Known<links.LinkKeepBody>>()
  expectTypeOf<Read<S['linkKeep']>>().toEqualTypeOf<Known<links.LinkKeep>>()
  expectTypeOf<Read<S['linkStanding']>>().toEqualTypeOf<Known<links.LinkStanding>>()
  expectTypeOf<Read<S['linkKeepAnswer']>>().toEqualTypeOf<Known<links.LinkKeepAnswer>>()
  expectTypeOf<Read<S['keptLinkAnswer']>>().toEqualTypeOf<Known<links.KeptLinkAnswer>>()
  expectTypeOf<Read<S['keptLinkRelease']>>().toEqualTypeOf<Known<links.KeptLinkRelease>>()
}

/** The type lines of the operator: the two requests and what both answer. */
function operatorTypes(): void {
  expectTypeOf<Read<S['operatorClaimBody']>>().toEqualTypeOf<Known<operator.OperatorClaimBody>>()
  expectTypeOf<Read<S['operatorClaimRequest']>>().toEqualTypeOf<Known<operator.OperatorClaimRequest>>()
  expectTypeOf<Read<S['operatorOrder']>>().toEqualTypeOf<Known<operator.OperatorOrder>>()
  expectTypeOf<Read<S['operatorOrderBody']>>().toEqualTypeOf<Known<operator.OperatorOrderBody>>()
  expectTypeOf<Read<S['operatorOrderRequest']>>().toEqualTypeOf<Known<operator.OperatorOrderRequest>>()
  expectTypeOf<Read<S['instanceRules']>>().toEqualTypeOf<Known<operator.InstanceRules>>()
  expectTypeOf<Read<S['listedKey']>>().toEqualTypeOf<Known<operator.ListedKey>>()
  expectTypeOf<Read<S['operatorAnswer']>>().toEqualTypeOf<Known<operator.OperatorAnswer>>()
}

describe('the types of the schemas', () => {
  it('are held for every component, optional members included', () => {
    wireTypes()
    instanceDocuments()
    nodeReleaseTypes()
    answers()
    inboxTypes()
    linkTypes()
    operatorTypes()
    // 66 lines above, and `healthAnswer` and `apiDocumentAnswer`, which no interface describes.
    const { components } = openApiDocument() as { components: { schemas: object } }
    expect(Object.keys(components.schemas)).toHaveLength(68)
  })
})
