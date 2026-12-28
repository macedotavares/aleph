import { windowSharedNodes } from '../services/shared-nodes.js'

/** Who shared the node `node` with this person, by name; null for this person's own node, and for one nobody shares. */
export function sharedAuthor(node: string | undefined): string | null {
  const held = node === undefined ? undefined : windowSharedNodes().detailsOf(node)
  if (held === undefined || held.owner === held.you) return null
  const owner = held.members.find((member) => member.person === held.owner)
  return owner?.name ?? owner?.handle ?? null
}
