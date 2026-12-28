// The public nodes of someone this person follows (docs/plans/network.md,
// rule 23), read from that person's instance.
//
// A prototype: an instance lists every block someone published and says
// nothing of which are nodes made public by themselves, so this reads each
// block for the ones under it. The finished build asks the instance for the
// releases instead (section 4 of the plan), and reads nothing twice.

import type { PublicKeyHex, PublicNode } from '@aleph/shared'
import type { PublishClient } from '../published/client.js'

/** As many blocks as one look reads. */
const MOST = 300
const AT_ONCE = 8

/** Every node of `author` that is under no other, the one with the latest release first. Null when their instance doesn't answer. */
export async function publicNodesOf(client: PublishClient, author: PublicKeyHex, seen: Readonly<Record<string, string>>): Promise<PublicNode[] | null> {
  const page = await client.listBlocks({ params: { author }, query: { limit: String(MOST) } })
  if (!page.ok) return null
  const listed = page.value.blocks.filter((block) => block.withheld !== true)
  const under = new Map<string, readonly string[]>()
  for (let from = 0; from < listed.length; from += AT_ONCE) {
    const read = await Promise.all(listed.slice(from, from + AT_ONCE).map(({ id }) => client.readBlock({ params: { author, id } })))
    for (const answer of read) if (answer.ok) under.set(answer.value.block.id, answer.value.block.children ?? [])
  }
  const inside = new Set([...under.values()].flat())
  const times = new Map(listed.map((block) => [block.id, block.published_at]))
  /** The latest time anything in the node reached readers. */
  const latest = (id: string, path: ReadonlySet<string>): string =>
    (under.get(id) ?? [])
      .filter((child) => !path.has(child))
      .reduce(
        (at, child) => {
          const theirs = latest(child, new Set([...path, child]))
          return theirs > at ? theirs : at
        },
        times.get(id) ?? '',
      )
  return listed
    .filter((block) => !inside.has(block.id))
    .map(({ id }): PublicNode => {
      const at = latest(id, new Set([id]))
      const read = seen[id]
      return { reference: { domain: client.domain, author, id }, at, mark: read === undefined ? 'new' : read < at ? 'updated' : null }
    })
    .sort((a, b) => b.at.localeCompare(a.at))
}
