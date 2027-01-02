// The shapes of a link's reading copy and of the request for it (`types/link-reading.ts`), checked with no key.

import { blocksProblems } from './link-release-format.js'
import { signedProfileProblems } from './published-format.js'
import { isRelayUrl } from './shared-node-link.js'
import { deepProblems, HEX_64, isObj, matches, SIGNATURE } from './signed-shape.js'
import { timeOf } from './stamp.js'

/** What is wrong with `value` as a reading copy; empty when its shape is one. Of its blocks, the first with a problem is named. */
export function linkReadingProblems(value: unknown): string[] {
  if (!isObj(value)) return ['the reading copy is not an object']
  const out: string[] = []
  if (value['v'] !== 1) out.push('v is not 1')
  if (timeOf(value['made_at']) === null) out.push('made_at is not a time such as 2027-01-02T14:05:00Z')
  if (value['card'] !== undefined) out.push(...signedProfileProblems(value['card']).map((problem) => `card: ${problem}`))
  return [...out, ...blocksProblems(value['blocks'])]
}

/** What is wrong with `value` as a link's request to read a room; empty when its shape is one. No signature is checked. */
export function linkReadProblems(value: unknown): string[] {
  if (!isObj(value)) return ['the request is not an object']
  const out: string[] = []
  const read = value['read']
  if (isObj(read)) {
    if (read['v'] !== 1) out.push('read.v is not 1')
    if (!matches(read['room'], HEX_64)) out.push('read.room is not 64 lowercase hex characters')
    if (typeof read['relay'] !== 'string' || !isRelayUrl(read['relay'])) out.push("read.relay is not a relay's address the app connects to")
    if (timeOf(read['asked_at']) === null) out.push('read.asked_at is not a time such as 2027-01-02T14:06:10Z')
  } else out.push('read is not an object')
  if (!matches(value['sig'], SIGNATURE)) out.push('sig is not 128 lowercase hex characters')
  deepProblems(value, '', out, 'the request')
  return [...new Set(out)]
}
