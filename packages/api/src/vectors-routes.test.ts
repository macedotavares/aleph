// The vectors of the published format, of the instance's three documents, of the inbox's two
// requests and of the invitation left in an inbox, each sent to the real routes of an instance
// as a sender would: every case that passes is stored or answered, and every other is refused
// with the code the case names. The three files are those `@aleph/identity` holds itself to
// (docs/formats/signed-block.md, shared-node.md). Every name and text in them is invented.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { checkSignedBlock, checkSignedProfile, type InstanceVectors, type SignedBlockVectors } from '@aleph/identity'
import type { DeviceRemoval, SignedBlock } from '@aleph/shared'
import { afterEach, describe, expect, it } from 'vitest'
import { addressOf, claimOf, invitationOf, operatorClaimOf } from './test-support/documents.js'
import { startTestInstance, type Orders } from './test-support/instance.js'
import { ana, bea, beaLaptop, beasGrant, bookshops, cai, caiLaptop } from './test-support/parties.js'

const read = (file: string): unknown => JSON.parse(readFileSync(resolve(import.meta.dirname, '../../shared/fixtures', file), 'utf8'))
const published = read('signed-block-vectors.json') as SignedBlockVectors
const documents = read('instance-vectors.json') as InstanceVectors
/** What these tests read of an invitation's case (docs/formats/shared-node.md, The vectors). */
interface InvitationCase {
  name: string
  invitation: { invitation?: Record<string, unknown> }
  /** The party whose inbox it is left in. */
  inbox: 'bea' | 'cai'
  removals: DeviceRemoval[]
  expect: string
}
const { invitations } = read('shared-node-vectors.json') as { invitations: InvitationCase[] }

type Instance = Awaited<ReturnType<typeof startTestInstance>>

/** A case's document as the text it is sent as, and the removals its reader knows. */
interface Case {
  signed?: object
  text?: string
  removals: readonly DeviceRemoval[]
}
const textOf = ({ text, signed }: Case): string => text ?? JSON.stringify(signed)

const started: Instance[] = []
/** How many cases ran, so that a file read as empty, or a group skipped, can't pass. */
let ran = 0

afterEach(async () => {
  await Promise.all(started.splice(0).map((instance) => instance.close()))
})

/** A new instance that knows nobody. */
async function fresh(orders: Orders = []): Promise<Instance> {
  const instance = await startTestInstance({}, orders)
  started.push(instance)
  return instance
}

/** The members the cases read of an answer. */
interface Answer {
  error?: { code: string }
  published?: string[]
  invitations?: unknown[]
  unpublished?: string[]
  profile?: unknown
  result?: string
}

/** Sends JSON text as it stands, and answers what came back with `ok` or its refusal's code. */
async function send(instance: Instance, method: 'GET' | 'POST' | 'PUT', path: string, body?: string) {
  const init = body === undefined ? { method } : { method, body, headers: { 'content-type': 'application/json' } }
  const response = await fetch(`${instance.origin}${path}`, init)
  const answer = (await response.json()) as Answer
  return { answer, verdict: response.status === 200 ? 'ok' : (answer.error?.code ?? String(response.status)) }
}

/** Gives the instance each removal the case's reader knows, whatever it answers to them. */
async function tell(instance: Instance, removals: readonly DeviceRemoval[]): Promise<void> {
  for (const removal of removals) {
    await send(instance, 'PUT', `/v1/people/${removal.issuer}/removals/${removal.subject}`, JSON.stringify(removal))
  }
}

/** An instance on which Ana holds `ana`, and the shared node `bookshops`, claimed by Bea with her grant. */
async function named(anaClaim: unknown = claimOf('ana')): Promise<Instance> {
  const instance = await fresh()
  for (const [name, claim] of [
    ['ana', anaClaim],
    ['bookshops', claimOf('bookshops', { author: bookshops, by: beaLaptop, grant: beasGrant })],
  ] as const) {
    expect((await send(instance, 'PUT', `/v1/handles/${name}`, JSON.stringify(claim))).verdict).toBe('ok')
  }
  return instance
}

describe('the block cases, sent to the write route', () => {
  it.each(published.blocks)('$name', async (vector) => {
    ran++
    const instance = await named()
    await tell(instance, vector.removals)
    const written = await send(instance, 'POST', '/v1/blocks', `{"publish":[${textOf(vector)}]}`)
    expect(written.verdict).toBe(vector.expect)
    if (vector.expect !== 'ok') return
    expect(written.answer.published).toEqual(['stored'])
    const { block } = JSON.parse(textOf(vector)) as SignedBlock
    const stored = await send(instance, 'GET', `/v1/blocks/${block.author}/${block.id}`)
    expect(checkSignedBlock(stored.answer, { removals: [] })).toMatchObject({ ok: true, fingerprint: vector.fingerprint })
  })
})

/** The fingerprint of a card that passes its check, or nothing. */
function cardFingerprint(card: unknown): string | undefined {
  const checked = checkSignedProfile(card, { removals: [] })
  return checked.ok ? checked.fingerprint : undefined
}

async function cardHeld(instance: Instance, author: string): Promise<string | undefined> {
  const { answer } = await send(instance, 'GET', `/v1/authors/${author}`)
  return cardFingerprint(answer.profile)
}

const writeCard = (instance: Instance, text: string) => send(instance, 'POST', '/v1/blocks', `{"profile":${text}}`)

describe('the card cases, sent to the write route', () => {
  it.each(published.profiles.filter((vector) => vector.other === undefined))('$name', async (vector) => {
    ran++
    const instance = await named()
    await tell(instance, vector.removals)
    const written = await writeCard(instance, textOf(vector))
    expect(written.verdict).toBe(vector.expect)
    if (vector.expect !== 'ok') return
    expect(written.answer.profile).toBe('stored')
    expect(await cardHeld(instance, vector.author ?? '')).toBe(vector.fingerprint)
  })

  it.each(published.profiles.filter((vector) => vector.other !== undefined))('$name, in either order', async (vector) => {
    ran++
    const cards = [vector.signed, vector.other]
    for (const [first, second] of [cards, [...cards].reverse()]) {
      const instance = await named()
      await tell(instance, vector.removals)
      expect((await writeCard(instance, JSON.stringify(first))).answer.profile).toBe('stored')
      const next = await writeCard(instance, JSON.stringify(second))
      const kept = cardFingerprint(second) === vector.fingerprint
      expect(next.verdict === 'ok' ? next.answer.profile : next.verdict).toBe(kept ? 'stored' : 'stale')
      expect(await cardHeld(instance, vector.author ?? '')).toBe(vector.fingerprint)
    }
  })
})

/** A member of a case's body, read from the text it is sent as. */
const inBody = (vector: Case, body: string, member: string): string =>
  (JSON.parse(textOf(vector)) as Record<string, Record<string, string>>)[body]?.[member] ?? ''

describe('the instance’s own cases, each sent to its route', () => {
  it.each(documents.tombstones)('$name', async (vector) => {
    ran++
    const instance = await named()
    await tell(instance, vector.removals)
    const written = await send(instance, 'POST', '/v1/blocks', `{"unpublish":[${textOf(vector)}]}`)
    expect(written.verdict).toBe(vector.expect)
    expect(written.answer.unpublished).toEqual(vector.expect === 'ok' ? ['unpublished'] : undefined)
  })

  it.each(documents.node_releases)('$name', async (vector) => {
    ran++
    const instance = await named()
    await tell(instance, vector.removals)
    const written = await send(instance, 'POST', '/v1/blocks', `{"releases":[${textOf(vector)}]}`)
    // The instance holds no such node, which it says of a record that passes its check.
    expect(written.verdict).toBe(vector.expect === 'ok' ? 'not-found' : vector.expect)
  })

  it.each(documents.claims)('$name', async (vector) => {
    ran++
    // A claim that passes needs its name free. A refused one is judged the same on an instance with names, and a removal is stored only for someone known.
    const instance = vector.expect === 'ok' ? await fresh() : await named()
    await tell(instance, vector.removals)
    const name = encodeURIComponent(inBody(vector, 'claim', 'name'))
    const claimed = await send(instance, 'PUT', `/v1/handles/${name}`, textOf(vector))
    expect(claimed.verdict).toBe(vector.expect)
    expect(claimed.answer.result).toBe(vector.expect === 'ok' ? 'claimed' : undefined)
  })

  it.each(documents.releases)('$name', async (vector) => {
    ran++
    // Ana holds the name of the file's own claim, signed before every release in it.
    const instance = await named(documents.claims[0]?.signed)
    await tell(instance, vector.removals)
    const left = await send(instance, 'POST', `/v1/authors/${inBody(vector, 'release', 'author')}/release`, textOf(vector))
    expect(left.verdict).toBe(vector.expect)
    expect(left.answer.result).toBe(vector.expect === 'ok' ? 'released' : undefined)
  })
})

/** A key a case's body names, or `otherwise` when the body holds no key there, as a malformed one may. */
const keyIn = (vector: Case, body: string, member: string, otherwise: string): string => {
  const named = inBody(vector, body, member)
  return /^[0-9a-f]{64}$/.test(named) ? named : otherwise
}

describe('the inbox’s cases, each sent to its route', () => {
  // The requests were signed thirty seconds before the test instance's clock, for its domain.
  it.each(documents.inbox_reads)('$name', async (vector) => {
    ran++
    const instance = await named()
    await tell(instance, vector.removals)
    const asked = await send(instance, 'POST', `/v1/people/${keyIn(vector, 'read', 'person', ana.key)}/inbox/read`, textOf(vector))
    expect(asked.verdict).toBe(vector.expect)
    expect(asked.answer.invitations).toEqual(vector.expect === 'ok' ? [] : undefined)
  })

  it.each(documents.inbox_deletes)('$name', async (vector) => {
    ran++
    const instance = await named()
    await tell(instance, vector.removals)
    // The invitation the requests name: Bea's, for the shared node, signed at a quarter past ten on the 23rd.
    const held = invitationOf({ at: Date.parse('2026-12-23T10:15:00Z') })
    const { person, from, room } = addressOf(held)
    const address = `/v1/people/${person}/inbox/${from}/${room}`
    expect((await send(instance, 'PUT', address, JSON.stringify(held))).answer.result).toBe('stored')
    const path = ['person', 'from', 'room'].map((member) => keyIn(vector, 'delete', member, ana.key)).join('/')
    const deleted = await send(instance, 'POST', `/v1/people/${path.replace('/', '/inbox/')}/delete`, textOf(vector))
    expect(deleted.verdict).toBe(vector.expect)
    expect(deleted.answer.result).toBe(vector.expect === 'ok' ? 'deleted' : undefined)
  })

  /** An instance that gives a name to anyone, on which Ana, Bea and Cai each took one. */
  async function everyoneNamed(): Promise<Instance> {
    const instance = await fresh([{ do: 'set', rule: 'handles', value: 'open' }])
    for (const claim of [claimOf('ana'), claimOf('bea', { author: bea, by: beaLaptop }), claimOf('cai', { author: cai, by: caiLaptop })]) {
      expect((await send(instance, 'PUT', `/v1/handles/${claim.claim.name}`, JSON.stringify(claim))).verdict).toBe('ok')
    }
    return instance
  }

  it.each(invitations)('$name', async (vector) => {
    ran++
    const instance = await everyoneNamed()
    await tell(instance, vector.removals)
    const signed: Case = { signed: vector.invitation, removals: vector.removals }
    const inbox = vector.inbox === 'bea' ? bea.key : cai.key
    const address = `/v1/people/${inbox}/inbox/${keyIn(signed, 'invitation', 'from', ana.key)}/${keyIn(signed, 'invitation', 'room', bookshops.key)}`
    const left = await send(instance, 'PUT', address, textOf(signed))
    // The path names the inbox, so an invitation for another inbox is one for another address.
    expect(left.verdict).toBe(vector.expect === 'wrong-inbox' ? 'address-mismatch' : vector.expect)
    expect(left.answer.result).toBe(vector.expect === 'ok' ? 'stored' : undefined)
  })
})

describe('the operator’s cases, each sent to its route', () => {
  it.each(documents.operator_claims)('$name', async (vector) => {
    ran++
    const instance = await named()
    await tell(instance, vector.removals)
    const claimed = await send(instance, 'POST', '/v1/operator/claim', textOf(vector))
    // The instance printed a code of its own, so a claim that passes its check holds the wrong one.
    expect(claimed.verdict).toBe(vector.expect === 'ok' ? 'wrong-code' : vector.expect)
  })

  it.each(documents.operator_orders)('$name', async (vector) => {
    ran++
    const instance = await named()
    expect((await send(instance, 'POST', '/v1/operator/claim', JSON.stringify(operatorClaimOf(instance.code())))).verdict).toBe('ok')
    await tell(instance, vector.removals)
    expect((await send(instance, 'POST', '/v1/operator/orders', textOf(vector))).verdict).toBe(vector.expect)
  })
})

it('ran every case of the three files', () => {
  const { blocks, profiles } = published
  const {
    tombstones,
    node_releases: nodeReleases,
    claims,
    releases,
    inbox_reads: reads,
    inbox_deletes: deletes,
    operator_claims: taken,
    operator_orders: orders,
  } = documents
  expect(ran).toBe(
    [blocks, profiles, tombstones, nodeReleases, claims, releases, reads, deletes, taken, orders, invitations].reduce((sum, group) => sum + group.length, 0),
  )
  expect(ran).toBeGreaterThan(150)
})
