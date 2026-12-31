// The release record a publish sends with a node (docs/formats/instance-api.md,
// A release): the number after the one the instance holds, at the call's time.
// The number comes from the instance each time, so two computers of one person
// count together, and a cache lost or rebuilt changes nothing.

import { timeOf } from '@aleph/identity'
import type { NodeReleaseSummary, PublicKeyHex, PublishingResult } from '@aleph/shared'
import type { PublishClient } from './client.js'
import type { NodeRelease } from './requests.js'

const SECOND_MS = 1000
/** The most records one page of the list holds, as text, since a query's values are. */
const LIST_PAGE = '1000'

/**
 * The latest release of each of the author's nodes the instance holds, by id,
 * a page of 1,000 at a time, up to the node `until` when one is given. Null
 * from an instance of a version before the records, which has no such route.
 */
export async function releasesOf(client: PublishClient, author: PublicKeyHex, until?: string): Promise<PublishingResult<NodeReleaseSummary[] | null>> {
  const { domain } = client
  const out: NodeReleaseSummary[] = []
  let after: string | undefined
  do {
    const page = await client.listReleases({ params: { author }, query: { limit: LIST_PAGE, ...(after === undefined ? {} : { after }) } })
    if (!page.ok) return page.code === 'not-found' ? { ok: true, value: null } : { ok: false, reason: page.code, domain }
    out.push(...page.value.releases)
    const next = page.value.more
    // A page that doesn't move past the last would be read for ever.
    if (next !== undefined && after !== undefined && next <= after) return { ok: false, reason: 'bad-answer', domain }
    after = next
  } while (after !== undefined && (until === undefined || after < until))
  return { ok: true, value: out }
}

/** The record the instance lists, to be signed again as it stands. */
export const sameRelease = ({ id, number, announced_at, released_at }: NodeReleaseSummary): NodeRelease => ({
  id,
  number,
  announcedAt: timeOf(announced_at),
  releasedAt: timeOf(released_at) ?? 0,
})

/** The earliest time the release after `held` is signed at: a second past it. */
export const pastRelease = (held: NodeReleaseSummary | undefined): number => (held === undefined ? 0 : (timeOf(held.released_at) ?? 0) + SECOND_MS)
