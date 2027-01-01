// Remove signs again (docs/plans/n4-publish.md, 4.9, D18 and D19). Before a
// computer of the person's is removed, this one reads what that computer
// published on each instance the person uses (`listBlocks` with its `device`),
// and builds each block's body again from the workspace with the times the
// list gives. A body whose fingerprint equals the listed one is `matching`,
// and this computer signs it again with the same times, which the instance
// answers `resigned`: the block keeps its address, its fingerprint and its
// time. A block the workspace holds with another fingerprint is `changed`, and
// is never signed again by itself, since a thief's edit on a stolen computer
// lands there. A block the workspace doesn't hold is `elsewhere`. The person
// chooses for the two groups: a changed block goes as a new version of the
// workspace's text or is unpublished, and a block elsewhere is unpublished or
// left, which the instance withholds from the removal on. A release record the
// computer signed is signed again as it stands, for a node that stays public.
//
// The order is the rule: every write that signs again lands before the
// removal is signed and sent, so a block that matches the workspace never
// passes through the state the instance withholds. An instance that doesn't
// answer is named in the plan, and only "Remove anyway" goes on without it:
// the removal is then kept, the next reconcile carries it, and the blocks
// signed by the removed computer make their nodes changed, which Publish
// changes signs again.

import type { Database } from 'better-sqlite3'
import { laterProfile, publishedBlock, stampOf, timeOf } from '@aleph/identity'
import {
  PUBLISH_UNIT_MS,
  type BlockSummary,
  type DeviceRemoval,
  type IdentityFailure,
  type IdentityResult,
  type IdentityView,
  type InstanceLimits,
  type NodeReleaseSummary,
  type PublicKeyHex,
  type PublishedBlock,
  type PublishFailure,
  type PublishingResult,
  type ResignChoice,
  type ResignOutcome,
  type ResignPlan,
  type SignedProfile,
} from '@aleph/shared'
import { statement } from '../db/statements.js'
import type { Ctx } from '../services/context.js'
import { inLine } from '../services/write-line.js'
import { infoOf } from './account.js'
import type { PublishClient } from './client.js'
import type { DeviceKeyHolder } from './device-key.js'
import { compareInUnits, stampedAt } from './diff.js'
import { apart } from './apart.js'
import { rowsUnder } from './plan.js'
import { releasesOf, sameRelease } from './releases.js'
import { blockItem, packRequests, releaseItem, sendRequests, tombstoneItem, type Item } from './requests.js'
import { rowInput } from './row-input.js'
import { tagColorsByName } from '../services/tag-colors.js'
import { nodeName } from './node-name.js'
import { type Call } from './send.js'
import { holdsPublished, type Receipt } from './store.js'
import { eachInUnits, nextUnit } from './units.js'

const SECOND_MS = 1000
/** The most addresses one page of the list holds, as text, since a query's values are. */
const LIST_PAGE = '1000'
/** How many times a read the index was replaced under is started again. */
const AGAIN = 3
/** How many titles of changed nodes the dialog names. */
const TITLES = 3
const never = (): boolean => false
const DONE: PublishingResult = { ok: true, value: null }

/** What signing again needs of the identity service. */
interface ResignIdentity extends DeviceKeyHolder {
  view: () => Promise<IdentityView>
  /** N1's removal: signed by the person's key and kept in `known.json` and the folder. */
  remove: (device: PublicKeyHex) => Promise<IdentityResult>
  knownRemovals: () => Promise<readonly DeviceRemoval[]>
  /** A new card of the display name, signed by this computer. */
  setName: (name: string | null) => Promise<IdentityResult>
}

/** What a plan and a signing again work with. */
export interface Resigner {
  /** The publishing cache, `published.db`, with the receipts the reconcile before read. */
  db: Database
  /** The open workspace, or null with none open. */
  getCtx: () => Ctx | null
  identity: ResignIdentity
  clientFor: (domain: string) => PublishClient
  /** The person's key, the author of what they publish. */
  author: PublicKeyHex
  /** Each instance the person uses: the domains this computer has used and the ones its published nodes name. */
  domains: readonly string[]
  /** The display name's latest card on this computer. */
  card: () => SignedProfile | null
  /** The app's clock, in Unix milliseconds. */
  clock: () => number
}

/** What the removed device published on one instance, sorted against the workspace. */
interface Sorted {
  domain: string
  /** The bodies equal to the workspace's, with the listed times: signed again as they are. */
  matching: PublishedBlock[]
  /** The workspace's bodies of the blocks that differ, with the row's own times. */
  changed: PublishedBlock[]
  /** Listed blocks the workspace doesn't hold. */
  elsewhere: BlockSummary[]
  /** What the list says of each block, by id. */
  listed: ReadonlyMap<string, BlockSummary>
  /** The release records the removed device signed, each the latest of its node. */
  releases: NodeReleaseSummary[]
  /** The card the instance holds, when the removed device signed it. */
  card: SignedProfile | null
}

/** What was read of every instance. */
interface Read {
  sorted: Sorted[]
  unreachable: string[]
  /** The display name's card that has to be made again, the latest that the removed device signed, or null. */
  card: SignedProfile | null
}

interface Failed {
  ok: false
  reason: PublishFailure
  domain?: string
  limit?: number
}
const no = (reason: PublishFailure, domain?: string): Failed => ({ ok: false, reason, ...(domain === undefined ? {} : { domain }) })

/** An instance that answers that it holds nothing of the person's: no account there, so nothing to sign again. */
const holdsNothing = (code: PublishFailure): boolean => code === 'not-found' || code === 'released'

/** Why this computer can't remove `device` now, or null. Checked before anything is signed, so nothing is signed again for a removal that won't happen. */
function mayRemove(view: IdentityView, device: PublicKeyHex): PublishFailure | null {
  if (!view.available || !('status' in view)) return 'no-identity'
  if (view.status === 'removed') return 'removed-here'
  if (view.status !== 'ready') return 'no-identity'
  if (view.locked) return 'locked'
  const known = view.devices.find((one) => one.device === device)
  return view.holdsKey && known !== undefined && !known.thisDevice ? null : 'no-identity'
}

/** An identity refusal told as publishing's. */
const fromIdentity = (reason: IdentityFailure): PublishFailure => (reason === 'locked' ? 'locked' : 'no-identity')

/** Every block `device` signed for the person on the client's instance, a page of 1,000 at a time. */
async function listedBy(client: PublishClient, author: PublicKeyHex, device: PublicKeyHex): Promise<PublishingResult<BlockSummary[]>> {
  const out: BlockSummary[] = []
  let after: string | undefined
  do {
    const page = await client.listBlocks({ params: { author }, query: { limit: LIST_PAGE, device, ...(after === undefined ? {} : { after }) } })
    if (!page.ok) return no(page.code, client.domain)
    // One the operator took down takes no signature until it is let back. It is withheld then, and a release signs it again.
    for (const block of page.value.blocks) if (block.taken_down === undefined) out.push(block)
    const next = page.value.more
    // A page that doesn't move past the last would be read for ever.
    if (next !== undefined && after !== undefined && next <= after) return no('bad-answer', client.domain)
    after = next
  } while (after !== undefined)
  return { ok: true, value: out }
}

const holds = (db: Database, id: string): boolean => statement(db, 'SELECT 1 FROM blocks WHERE id = ?').get(id) !== undefined

/**
 * The workspace's body of each listed block, in units of `PUBLISH_UNIT_MS`,
 * each at its turn in the write line, or null for a block it doesn't hold.
 * A link stays a link when its node is public: one the removed device
 * listed, or one the instance holds, unless a shared node keeps it apart. A reload that replaced the index
 * between two units starts the read again.
 */
async function bodiesOf(r: Resigner, domain: string, listed: readonly BlockSummary[]): Promise<PublishingResult<Array<PublishedBlock | null>>> {
  const ids = new Set(listed.map((block) => block.id))
  const owner = { domain, author: r.author }
  const isPublic = (id: string): boolean => ids.has(id) || holdsPublished(r.db, owner, id)
  const now = r.clock()
  for (let read = 0; read <= AGAIN; read++) {
    const out: Array<PublishedBlock | null> = []
    let db: Database | null = null
    let colors: ReadonlyMap<string, string> | null = null
    let replaced = false
    while (out.length < listed.length && !replaced) {
      const open = r.getCtx()
      if (open === null) return no('no-workspace')
      const unit = await inLine(open, (): 'gone' | 'again' | 'more' => {
        const ctx = r.getCtx()
        if (ctx === null) return 'gone'
        if (db !== null && ctx.db !== db) return 'again'
        db = ctx.db
        colors ??= tagColorsByName(ctx.db)
        const until = performance.now() + PUBLISH_UNIT_MS
        for (let next = listed[out.length]; next !== undefined; next = listed[out.length]) {
          const { id } = next
          const children = holds(ctx.db, id) ? rowsUnder(ctx.db, id) : null
          const known = { author: r.author, isPublic: (target: string) => isPublic(target) && !apart(ctx.db, id, target), colors, publishedAt: now }
          out.push(children === null ? null : publishedBlock(rowInput(ctx, id, { ...known, children }).input))
          if (performance.now() >= until) break
        }
        return 'more'
      })
      if (unit === 'gone') return no('no-workspace')
      replaced = unit === 'again'
      if (!replaced) await nextUnit()
    }
    if (!replaced) return { ok: true, value: out }
  }
  return no('changed-while-reading')
}

/** The list's word on one block, as the comparison takes it. */
function receiptsOf(listed: readonly BlockSummary[]): Map<string, Receipt> {
  const out = new Map<string, Receipt>()
  for (const { id, fingerprint, published_at: publishedAt, updated_at: updatedAt, device, withheld } of listed) {
    out.set(id, { id, fingerprint, publishedAt, updatedAt, device, withheld: withheld === true, takenDown: null })
  }
  return out
}

/**
 * What `device` published on the instance of `domain`, sorted against the
 * workspace by section 4.5's comparison: every listed block was signed by the
 * device being removed, so one whose body matches goes to be signed again,
 * with the times the list gives.
 */
async function sortOn(r: Resigner, domain: string, device: PublicKeyHex): Promise<PublishingResult<Sorted>> {
  const client = r.clientFor(domain)
  const listed = await listedBy(client, r.author, device)
  if (!listed.ok) return listed
  const author = await client.readAuthor({ params: { author: r.author } })
  if (!author.ok) return no(author.code, domain)
  const releases = await releasesOf(client, r.author)
  if (!releases.ok) return releases
  const built = await bodiesOf(r, domain, listed.value)
  if (!built.ok) return built
  const bodies = built.value.filter((body): body is PublishedBlock => body !== null)
  const compared = await compareInUnits(bodies, receiptsOf(listed.value), [], never, () => true)
  const held = author.value.profile
  return {
    ok: true,
    value: {
      domain,
      matching: compared.resign,
      changed: compared.send,
      elsewhere: listed.value.filter((_, at) => built.value[at] === null),
      listed: new Map(listed.value.map((block) => [block.id, block])),
      releases: (releases.value ?? []).filter((one) => one.device === device),
      card: held?.signer.device === device ? held : null,
    },
  }
}

/** The latest of `cards`, or null with none. */
const latestOf = (cards: ReadonlyArray<SignedProfile | null>): SignedProfile | null =>
  cards.reduce<SignedProfile | null>((later, card) => (card === null ? later : later === null ? card : laterProfile(later, card)), null)

/** Each instance read and sorted. An instance that doesn't answer is named in `unreachable`; one that holds nothing of the person's is passed by. */
async function readAll(r: Resigner, device: PublicKeyHex): Promise<PublishingResult<Read>> {
  const sorted: Sorted[] = []
  const unreachable: string[] = []
  for (const domain of r.domains) {
    const one = await sortOn(r, domain, device)
    if (one.ok) sorted.push(one.value)
    else if (one.reason === 'no-workspace' || one.reason === 'changed-while-reading') return one
    else if (!holdsNothing(one.reason)) unreachable.push(domain)
  }
  // A card the removed device signed, here or on an instance, is made again, with the name on the latest card.
  const local = r.card()
  const signedThere = local?.signer.device === device || sorted.some((one) => one.card !== null)
  const card = signedThere ? latestOf([local, ...sorted.map((one) => one.card)]) : null
  return { ok: true, value: { sorted, unreachable, card } }
}

/** `published:resign-plan` (4.9): what `device` published on every instance the person uses, sorted against the workspace. */
export async function resignPlan(r: Resigner, device: PublicKeyHex): Promise<PublishingResult<ResignPlan>> {
  if (r.domains.length === 0) return no('no-account')
  const read = await readAll(r, device)
  if (!read.ok) return read
  const { sorted, unreachable, card } = read.value
  const changed = sorted.flatMap((one) => one.changed)
  const count = (of: (one: Sorted) => number): number => sorted.reduce((sum, one) => sum + of(one), 0)
  return {
    ok: true,
    value: {
      device,
      signed: count((one) => one.listed.size),
      matching: count((one) => one.matching.length),
      changed: { count: changed.length, titles: changed.slice(0, TITLES).map((body) => nodeName(r.getCtx()?.db, body.id, body.content)) },
      elsewhere: count((one) => one.elsewhere.length),
      card: card !== null,
      unreachable,
    },
  }
}

/** The time a listed block was published, in Unix milliseconds. */
const listedAt = (one: Sorted, id: string): number => timeOf(one.listed.get(id)?.published_at) ?? 0

/** One instance's documents for `choice`, and what each comes to. A block's is made in units, with its size and fingerprint. */
async function itemsFor(one: Sorted, choice: ResignChoice, now: number): Promise<{ items: Item[]; outcome: ResignOutcome }> {
  const outcome: ResignOutcome = { resigned: one.matching.length, published: 0, unpublished: 0, left: 0 }
  const items: Item[] = []
  await eachInUnits(one.matching, (body) => {
    items.push(blockItem(body, false))
  })
  await eachInUnits(one.changed, (body) => {
    const held = listedAt(one, body.id)
    if (choice.changed === 'publish-mine') {
      // A new version, one second past the one the removed device signed (D13).
      items.push(blockItem(stampedAt(body, stampOf(Math.max(now, held + SECOND_MS))), false))
      outcome.published += 1
    } else {
      // A tie between a block and a request to unpublish goes to the request.
      items.push(tombstoneItem(body.id, Math.max(now, held)))
      outcome.unpublished += 1
    }
  })
  for (const block of one.elsewhere) {
    if (choice.elsewhere === 'unpublish') {
      items.push(tombstoneItem(block.id, Math.max(now, listedAt(one, block.id))))
      outcome.unpublished += 1
    } else outcome.left += 1
  }
  const notPublic = new Set([...items.flatMap((item) => (item.kind === 'tombstone' ? [item.id] : [])), ...one.elsewhere.map((block) => block.id)])
  for (const held of one.releases) if (!notPublic.has(held.id)) items.push(releaseItem(sameRelease(held)))
  return { items, outcome }
}

/** What signing again on one instance sends with, besides the instance's own limits. */
interface Signing {
  device: PublicKeyHex
  choice: ResignChoice
  /** The card made again, which an instance gets when the one it holds is the removed device's. */
  card: SignedProfile | null
  call: Call
}

/** Signs again and sends one instance's documents for the choice. Answers what each came to, and the instance's limits. */
async function signOn(r: Resigner, one: Sorted, s: Signing): Promise<PublishingResult<{ outcome: ResignOutcome; limits: InstanceLimits }>> {
  const client = r.clientFor(one.domain)
  const info = await infoOf(client)
  if (!info.ok) return info
  const { limits } = info.value
  const { items, outcome } = await itemsFor(one, s.choice, r.clock())
  const card = one.card === null ? null : s.card
  const requests = packRequests(items, card, limits)
  const run = await sendRequests({ identity: r.identity, client, author: r.author, root: s.device, ...s.call, stored: () => undefined }, requests)
  if (!run.ok) return no(run.reason, one.domain)
  if (requests.length === 0 && card !== null) {
    const sent = await client.writeBlocks({ body: { profile: card } })
    if (!sent.ok) return no(sent.code, one.domain)
  }
  return { ok: true, value: { outcome, limits } }
}

/** The display name's card made again with the same name and a new time, signed by this computer, when the latest was the removed device's. */
async function cardAgain(r: Resigner, card: SignedProfile | null): Promise<PublishingResult<SignedProfile | null>> {
  if (card === null) return { ok: true, value: null }
  const made = await r.identity.setName(card.profile.name ?? null)
  if (!made.ok) return no(fromIdentity(made.reason))
  return { ok: true, value: r.card() }
}

/**
 * The removal sent to each instance that answered (D19). One that has gone
 * away since gets it at the next reconcile. A refusal is answered, with the
 * most removals the instance holds for one person when that is the reason.
 */
async function carry(r: Resigner, device: PublicKeyHex, sent: ReadonlyArray<{ domain: string; limits: InstanceLimits }>): Promise<PublishingResult> {
  const removal = (await r.identity.knownRemovals()).find((one) => one.subject === device)
  if (removal === undefined) return DONE
  for (const { domain, limits } of sent) {
    const answer = await r.clientFor(domain).removeDevice({ params: { person: r.author, device }, body: removal })
    if (answer.ok || answer.code === 'unreachable') continue
    return { ...no(answer.code, domain), ...(answer.code === 'over-quota' ? { limit: limits.removals_per_person } : {}) }
  }
  return DONE
}

const add = (a: ResignOutcome, b: ResignOutcome): ResignOutcome => ({
  resigned: a.resigned + b.resigned,
  published: a.published + b.published,
  unpublished: a.unpublished + b.unpublished,
  left: a.left + b.left,
})

/**
 * `published:resign` (4.9): the plan read again, then what matches signed
 * again and the rest done as `choice` says, on every instance that answers,
 * and only then the removal, signed by N1's `remove` and sent to each of them.
 * With an instance that doesn't answer, nothing is done unless `anyway`.
 * A write that fails stops the call before the removal, which a second try
 * finds still to do, with what was signed again no longer listed.
 */
export async function resign(
  r: Resigner,
  device: PublicKeyHex,
  choice: ResignChoice,
  how: { anyway: boolean; call: Call },
): Promise<PublishingResult<ResignOutcome>> {
  const refused = mayRemove(await r.identity.view(), device)
  if (refused !== null) return no(refused)
  const read = await readAll(r, device)
  if (!read.ok) return read
  const { sorted, unreachable } = read.value
  const [away] = unreachable
  if (away !== undefined && !how.anyway) return no('unreachable', away)
  const card = await cardAgain(r, read.value.card)
  if (!card.ok) return card
  let outcome: ResignOutcome = { resigned: 0, published: 0, unpublished: 0, left: 0 }
  const sent: Array<{ domain: string; limits: InstanceLimits }> = []
  for (const one of sorted) {
    const signed = await signOn(r, one, { device, choice, card: card.value, call: how.call })
    if (!signed.ok) return signed
    outcome = add(outcome, signed.value.outcome)
    sent.push({ domain: one.domain, limits: signed.value.limits })
  }
  const removed = await r.identity.remove(device)
  if (!removed.ok) return no(fromIdentity(removed.reason))
  const carried = await carry(r, device, sent)
  return carried.ok ? { ok: true, value: outcome } : carried
}
