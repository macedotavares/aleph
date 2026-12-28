// The public nodes of someone this person follows (docs/plans/network.md,
// rule 23), read from that person's instance. While Following is open it is
// asked again and again, so a node its author stops sharing leaves the list,
// so each ask is one request, whose answer has no body while nothing changed,
// and a block is read again only once its fingerprint moved.
//
// A prototype: an instance lists every block someone published and says
// nothing of which are nodes made public by themselves, so this reads each
// block for the ones under it. The finished build asks the instance for the
// releases instead (section 4 of the plan), and reads nothing twice.

import type { BlockListAnswer, PublicKeyHex, PublicNode } from '@aleph/shared'
import type { PublishClient } from '../published/client.js'

/** As many blocks as one look reads. */
const MOST = 300
const AT_ONCE = 8

type Listed = BlockListAnswer['blocks']

/** One person's list as last read, with each block's children under the fingerprint they were read at. */
interface HeldList {
  tag: string | null
  listed: Listed
  under: Map<string, { fingerprint: string; children: readonly string[] }>
}

/** Every node of `held` that is under no other, the one with the latest release first. */
function nodesOf(held: HeldList, domain: string, author: PublicKeyHex, seen: Readonly<Record<string, string>>): PublicNode[] {
  const childrenOf = (id: string): readonly string[] => held.under.get(id)?.children ?? []
  const inside = new Set(held.listed.flatMap(({ id }) => childrenOf(id)))
  const times = new Map(held.listed.map((block) => [block.id, block.published_at]))
  /** The latest time anything in the node reached readers. */
  const latest = (id: string, path: ReadonlySet<string>): string =>
    childrenOf(id)
      .filter((child) => !path.has(child))
      .reduce(
        (at, child) => {
          const theirs = latest(child, new Set([...path, child]))
          return theirs > at ? theirs : at
        },
        times.get(id) ?? '',
      )
  return held.listed
    .filter((block) => !inside.has(block.id))
    .map(({ id }): PublicNode => {
      const at = latest(id, new Set([id]))
      const read = seen[id]
      return { reference: { domain, author, id }, at, mark: read === undefined ? 'new' : read < at ? 'updated' : null }
    })
    .sort((a, b) => b.at.localeCompare(a.at))
}

/** `listed` with the children of each block, read from the instance where `before` holds none at the block's fingerprint. */
async function withChildren(
  client: PublishClient,
  author: PublicKeyHex,
  page: { tag: string | null; blocks: Listed },
  before: HeldList | undefined,
): Promise<HeldList> {
  const listed = page.blocks.filter((block) => block.withheld !== true)
  const under: HeldList['under'] = new Map()
  const unread: Listed = []
  for (const block of listed) {
    const known = before?.under.get(block.id)
    if (known?.fingerprint === block.fingerprint) under.set(block.id, known)
    else unread.push(block)
  }
  for (let from = 0; from < unread.length; from += AT_ONCE) {
    await Promise.all(
      unread.slice(from, from + AT_ONCE).map(async ({ id, fingerprint }) => {
        const answer = await client.readBlock({ params: { author, id } })
        if (answer.ok) under.set(id, { fingerprint, children: answer.value.block.children ?? [] })
      }),
    )
  }
  // A block that wasn't read is asked for again with the next list, so the list isn't named as held.
  return { tag: under.size === listed.length ? page.tag : null, listed, under }
}

/** What the people followed made public, kept from one ask to the next. */
export class PublicLists {
  private readonly held = new Map<string, HeldList>()

  /** `author`'s public nodes now, each marked by what `seen` says this person has read. Null when their instance doesn't answer. */
  async of(client: PublishClient, author: PublicKeyHex, seen: Readonly<Record<string, string>>): Promise<PublicNode[] | null> {
    const key = `${client.domain} ${author}`
    const before = this.held.get(key)
    const page = await client.listChanged(author, MOST, before?.tag ?? null)
    if (page === null) return null
    const now = page === 'same' ? before : await withChildren(client, author, page, before)
    if (now === undefined) return null
    this.held.set(key, now)
    return nodesOf(now, client.domain, author, seen)
  }
}
