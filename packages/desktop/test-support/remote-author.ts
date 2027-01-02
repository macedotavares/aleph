// Another person who publishes, for the tests of reading their nodes (the N5
// plan's step 4). The author is made with `@aleph/identity` alone, a person's
// key and one computer's key, and writes to a scratch instance through the
// shared `instanceClient`, as `published/send.test.ts` does with the app's own
// identity. `publishAs` publishes rows and changes them afterwards, and
// `publishHostile` publishes the nodes a hostile author would. Every name,
// handle and text is invented.

import { makeDeviceStatement, makeProfile, makeRemoval, newSeed, publicKeyOf, publishedBlock, signBlock } from '@aleph/identity'
import { signHandleClaim, signHandleRelease, signProfile, signTombstone, stampOf } from '@aleph/identity'
import { addressOf, MAX_ITEMS_PER_WRITE, newBlockId, present, type PublicKeyHex, type PublishedBlock, type SignerProof } from '@aleph/shared'
import { instanceClient, type InstanceClient } from '@aleph/shared/instance-api'
import { BOOKS, LIST, NOTES, TITLES } from './reading-list.js'
import type { ScratchInstance } from './scratch-instance.js'

/** One row to publish, with the rows under it. A row with no `id` gets a new one. */
export interface AuthorRow {
  id?: string
  content: string
  note?: string
  task?: 'todo' | 'done'
  tags?: string[]
  icon?: string
  properties?: NonNullable<Parameters<typeof publishedBlock>[0]['properties']>
  children?: AuthorRow[]
}

/** The seeds of an author: the person's and their computer's. A second instance takes the same author with them. */
export interface AuthorKeys {
  person: Uint8Array
  device: Uint8Array
}

export interface PublishInput {
  handle: string
  /** The name on the author's card, which readers show beside the handle. */
  name: string
  /** The nodes to publish, each with the rows under it. */
  rows: AuthorRow[]
  /** An author made before, to publish as the same person again. */
  keys?: AuthorKeys
}

export interface RemoteAuthorFixture {
  author: PublicKeyHex
  keys: AuthorKeys
  /** The ids of the published rows, each node before the rows under it, in the order given. */
  ids: string[]
  /** The page address of node `id`. */
  address(id: string): string
  /** Publishes node `id` again with another text. */
  rename(id: string, text: string): Promise<void>
  /** Unpublishes node `id` and the rows under it, and publishes its parent again without it. */
  unpublish(id: string): Promise<void>
  /** Leaves the instance, naming `movedTo` when it is given. */
  leave(movedTo?: string): Promise<void>
  /** Removes the computer that signs now, after which the instance holds back every block it signed. */
  removeDevice(): Promise<void>
  /** Signs from now on with a new computer of the same person, which the person's key vouches for. */
  addComputer(): void
  /** Claims another name on the instance, after which the name before is a former one. */
  claimHandle(name: string): Promise<void>
  setName(name: string): Promise<void>
}

/** The answer's value, or an error that names what the instance refused. */
function answered<T>(what: string, result: { ok: true; value: T } | { ok: false; code: string; message: string }): T {
  if (!result.ok) throw new Error(`${what} answered ${result.code}: ${result.message}`)
  return result.value
}

/** The author's state as the functions below read it. */
interface Writer {
  client: InstanceClient
  domain: string
  author: PublicKeyHex
  keys: AuthorKeys
  signer: SignerProof
  /** What is published now, by id. */
  blocks: Map<string, PublishedBlock>
  /** The time of the next document, at least a second past the one before, because the format cuts times to the second. */
  next(): number
}

type Write = NonNullable<Parameters<InstanceClient['writeBlocks']>[0]['body']>

/** Sends `publish` or `unpublish` in as many writes as the instance's items allow, and the card with the first. */
async function write(on: Writer, { publish = [], unpublish = [], profile }: Write): Promise<void> {
  // One item of each write is kept for the card.
  const share = MAX_ITEMS_PER_WRITE - 1
  for (let at = 0; at === 0 || at < Math.max(publish.length, unpublish.length); at += share) {
    const body: Write = { publish: publish.slice(at, at + share), unpublish: unpublish.slice(at, at + share) }
    if (at === 0 && profile !== undefined) body.profile = profile
    answered('writeBlocks', await on.client.writeBlocks({ body }))
  }
}

const sign = (on: Writer, block: PublishedBlock) => signBlock(block, on.keys.device, on.signer)

const cardOf = (on: Writer, name: string) => signProfile(makeProfile({ author: on.author, name, issuedAt: on.next() }), on.keys.device, on.signer)

/** The bodies of `rows` and of the rows under them, each node before its children. */
function bodiesOf(author: PublicKeyHex, rows: AuthorRow[], at: number): PublishedBlock[] {
  const named = (row: AuthorRow) => ({ row, id: row.id ?? newBlockId() })
  const under = ({ row, id }: ReturnType<typeof named>): PublishedBlock[] => {
    const rowsUnder = (row.children ?? []).map(named)
    const children = rowsUnder.map((child) => child.id)
    const block = publishedBlock({ ...row, id, author, children, createdAt: at, updatedAt: at, publishedAt: at })
    return [block, ...rowsUnder.flatMap(under)]
  }
  return rows.map(named).flatMap(under)
}

/** Publishes `block` again with `change` made to it, signed later than before. */
async function republish(on: Writer, block: PublishedBlock, change: Partial<PublishedBlock>): Promise<void> {
  const at = stampOf(on.next())
  const next = { ...block, ...change, updated_at: at, published_at: at }
  if (next.children?.length === 0) delete next.children
  await write(on, { publish: [sign(on, next)] })
  on.blocks.set(next.id, next)
}

const held = (on: Writer, id: string): PublishedBlock => present(on.blocks.get(id), `nothing is published at ${id}`)

/** `id` and every id under it. */
const under = (on: Writer, id: string): string[] => [id, ...(held(on, id).children ?? []).flatMap((child) => under(on, child))]

async function unpublish(on: Writer, id: string): Promise<void> {
  const gone = under(on, id)
  const at = on.next()
  await write(on, { unpublish: gone.map((each) => signTombstone({ id: each, author: on.author, unpublishedAt: at }, on.keys.device, on.signer)) })
  for (const each of gone) on.blocks.delete(each)
  for (const parent of on.blocks.values()) {
    if (parent.children?.includes(id) === true) await republish(on, parent, { children: parent.children.filter((child) => child !== id) })
  }
}

/** A writer for `instance`, as the author of `keys` or a new one. */
function writerOn(instance: Pick<ScratchInstance, 'domain' | 'origin'>, given: AuthorKeys | undefined): Writer {
  const keys = given ?? { person: newSeed(), device: newSeed() }
  const device = publicKeyOf(keys.device)
  let last = 0
  return {
    client: instanceClient({ origin: instance.origin }),
    domain: instance.domain,
    author: publicKeyOf(keys.person),
    keys,
    signer: { device, statement: makeDeviceStatement(keys.person, device, Date.now()) },
    blocks: new Map(),
    next: () => (last = Math.max(Date.now(), last + 1000)),
  }
}

/** A new author who claims `handle` on `instance`, puts `name` on their card and publishes `rows`. */
export async function publishAs(instance: Pick<ScratchInstance, 'domain' | 'origin'>, input: PublishInput): Promise<RemoteAuthorFixture> {
  const { handle, name, rows } = input
  const on = writerOn(instance, input.keys)
  const { author, keys, signer, domain, client } = on
  const claim = signHandleClaim({ name: handle, domain, author, claimedAt: on.next() }, keys.device, signer)
  answered('claimHandle', await client.claimHandle({ params: { name: handle }, body: claim }))
  const bodies = bodiesOf(author, rows, on.next())
  await write(on, { publish: bodies.map((block) => sign(on, block)), profile: cardOf(on, name) })
  for (const block of bodies) on.blocks.set(block.id, block)
  return {
    author,
    keys,
    ids: bodies.map((block) => block.id),
    address: (id) => addressOf(domain, handle, id),
    rename: (id, text) => republish(on, held(on, id), { content: text }),
    unpublish: (id) => unpublish(on, id),
    async leave(movedTo): Promise<void> {
      const moved = movedTo === undefined ? {} : { movedTo }
      const release = signHandleRelease({ domain, author, releasedAt: on.next(), ...moved }, on.keys.device, on.signer)
      answered('leave', await client.leave({ params: { author }, body: release }))
    },
    async removeDevice(): Promise<void> {
      const removal = makeRemoval(keys.person, on.signer.device, on.next())
      answered('removeDevice', await client.removeDevice({ params: { person: author, device: on.signer.device }, body: removal }))
    },
    setName: (next) => write(on, { profile: cardOf(on, next) }),
    async claimHandle(next): Promise<void> {
      const renamed = signHandleClaim({ name: next, domain, author, claimedAt: on.next() }, on.keys.device, on.signer)
      answered('claimHandle', await client.claimHandle({ params: { name: next }, body: renamed }))
    },
    addComputer(): void {
      const device = newSeed()
      on.keys = { ...on.keys, device }
      on.signer = { device: publicKeyOf(device), statement: makeDeviceStatement(on.keys.person, publicKeyOf(device), Date.now()) }
    },
  }
}

/** Ana's reading list as rows: the list, its 12 books and 27 notes under them, with `reading-list.ts`'s ids and titles. */
export function readingListRows(): AuthorRow {
  const note = (n: number): AuthorRow => ({ id: present(NOTES[n]), content: `Note ${n + 1}` })
  const books = TITLES.map((title, b): AuthorRow => {
    // Three notes under each of the first three books, and two under each of the others.
    const first = b < 3 ? b * 3 : 9 + (b - 3) * 2
    const children = Array.from({ length: b < 3 ? 3 : 2 }, (_, i) => note(first + i))
    return { id: present(BOOKS[b]), content: title, children }
  })
  books[0] = {
    ...present(books[0]),
    note: 'Bea lent me this',
    task: 'done',
    tags: ['book'],
    icon: '🌒',
    properties: [{ name: 'Rating', values: [{ type: 'number', raw: '5' }] }],
  }
  return { id: LIST, content: 'Reading list', icon: '📚', children: books }
}

/** The characters of the hostile node's name, the levels of the chain, the rows of the wide node and the size of the heavy block. */
export const HOSTILE = { nameChars: 10_000, levels: 60, rows: 1_200, bytes: 300 * 1024 } as const

/** A name that tries to end a link, start a heading and reverse the reading direction, repeated to `HOSTILE.nameChars`. */
const hostileName = (): string => 'Reading list\n* Heading ]] "quoted" } \u202e '.repeat(300).slice(0, HOSTILE.nameChars)

/** The nodes a hostile spec reads, by what each tries. */
export interface HostileNodes {
  name: string
  /** `HOSTILE.levels` rows, each under the one before, under this node. */
  chain: string
  /** `HOSTILE.rows` rows right under this node. */
  wide: string
  /** A node with a small row, a block of `HOSTILE.bytes` and another small row under it. */
  heavy: string
  /** A text holding a formula, a link to a file and an `aleph://` address. */
  formula: string
}

function chainUnder(levels: number): AuthorRow[] {
  let rows: AuthorRow[] = []
  for (let level = levels; level > 0; level--) rows = [{ content: `Level ${level}`, children: rows }]
  return rows
}

/**
 * The nodes of a hostile author on `instance`. Its default limits (1 MiB a
 * block, 8 MiB a request) take the heavy block, so an instance started with
 * tighter ones must still allow it.
 */
export async function publishHostile(instance: Pick<ScratchInstance, 'domain' | 'origin'>): Promise<RemoteAuthorFixture & { nodes: HostileNodes }> {
  const nodes: HostileNodes = { name: newBlockId(), chain: newBlockId(), wide: newBlockId(), heavy: newBlockId(), formula: newBlockId() }
  const rows: AuthorRow[] = [
    { id: nodes.name, content: hostileName() },
    { id: nodes.chain, content: 'A chain of notes', children: chainUnder(HOSTILE.levels) },
    { id: nodes.wide, content: 'A very long list', children: Array.from({ length: HOSTILE.rows }, (_, i) => ({ content: `Entry ${i + 1}` })) },
    {
      id: nodes.heavy,
      content: 'A heavy list',
      children: [{ content: 'Before' }, { content: 'x'.repeat(HOSTILE.bytes) }, { content: 'After' }],
    },
    { id: nodes.formula, content: 'Counting {=1+1} and [[file:/etc/hosts][a file]] and [[aleph://node/1][a node]]' },
  ]
  return { ...(await publishAs(instance, { handle: 'marlow', name: 'Marlow', rows })), nodes }
}
