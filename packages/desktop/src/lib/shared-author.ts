import { parseRemoteRowId } from '@aleph/shared'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { headOf } from './remote-nodes.js'

/** Whose node `node` is, by name, or by handle with no @: who shared it with this person, or made it public. Null for this person's own node, for one nobody shares, and for a public one the window holds no answer of. */
export function sharedAuthor(node: string | undefined): string | null {
  if (node === undefined) return null
  const reference = parseRemoteRowId(node)
  if (reference !== null) {
    const author = headOf(reference)?.author
    return named(author?.name) ?? named(author?.handle)
  }
  const held = windowSharedNodes().detailsOf(node)
  if (held === undefined || held.owner === held.you) return null
  const owner = held.members.find((member) => member.person === held.owner)
  return named(owner?.name) ?? named(owner?.handle)
}

const named = (said: string | null | undefined): string | null => (said === undefined || said === null || said === '' ? null : said)
