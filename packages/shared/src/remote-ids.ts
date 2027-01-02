// The ids in the index of another person's node (docs/plans/network-2-links.md,
// section 8). Every one begins as `remoteRowId`'s do, with the instance and the
// author's key, so none is ever the id of a block of the reader's, nor of
// another author's. A row's id ends with its published id. What has no published
// id is told apart by a `~`, which no published id holds: a tag or a property,
// which the author's nodes know by name alone, a part of a row (one of its
// values, the words that end its list), and the list of the properties a node
// names.
//
// The main process reads from these ids which index answers a call, and refuses
// every call that would write one (`namesRemoteId`).

import { DOMAIN } from './instance-format.js'
import { parseRemoteRowId } from './remote-reference.js'
import type { RemoteReference } from './types/remote.js'

/** Whose an id is: the instance and the key it names. */
export type RemoteAuthorId = Pick<RemoteReference, 'domain' | 'author'>

const BEGINS = /^remote:([^/\s]+)\/([0-9a-f]{64})\/./u

/** The instance and the author an id of another person's node names; null for any other text. */
export function remoteAuthorOf(id: string): RemoteAuthorId | null {
  if (!id.startsWith('remote:')) return null
  const [, domain, author] = BEGINS.exec(id) ?? []
  return domain === undefined || author === undefined || !DOMAIN.test(domain) ? null : { domain, author }
}

/** Whether `id` is of another person's node: a row, a place of one, or a tag or a property it names. No id of the reader's is. */
export const isRemoteId = (id: string): boolean => remoteAuthorOf(id) !== null

/** The id of a tag or a property, which an author's nodes know by its name. */
export const remoteNamedId = ({ domain, author }: RemoteAuthorId, kind: 'property' | 'tag', name: string): string =>
  `remote:${domain}/${author}/~${kind}:${encodeURIComponent(name)}`

/** The id of a part of `id` that its author gave none: one of a row's values, or the words its list ends with. */
export const remotePartId = (id: string, part: string): string => `${id}.~${part}`

/** The id of the place `id` has under `parentId`: the same in the index of a newer copy. */
export const remotePlaceId = (id: string, parentId: string): string => `${id}@${parentId}`

const PROPERTIES = '/~properties'

/** The list of the properties that the node holding the row `rowId` names, as the reader's own are listed under Properties. */
export const remotePropertiesId = (rowId: string): string => `${rowId}${PROPERTIES}`

/** The row whose node's properties the list `id` holds; null for any other id. */
export const remotePropertiesOf = (id: string): string | null => (id.endsWith(PROPERTIES) && isRemoteId(id) ? id.slice(0, -PROPERTIES.length) : null)

/** The published row an id is about: the row itself, or the one whose place, part or list of properties it is. Null for a tag's or a property's id, and for any other text. */
export function remoteRowOf(id: string): RemoteReference | null {
  const [placed = ''] = id.split('@', 1)
  return parseRemoteRowId((remotePropertiesOf(placed) ?? placed).replace(/\.~.*$/u, ''))
}

const NAMED_IN_TEXT = /remote:[^/\s]+\/[0-9a-f]{64}\//u

/**
 * Whether a call's arguments name another person's node anywhere: as an id, in
 * a list, in an object at any depth, as an object's key, or inside a text, as a
 * link to it or a pasted outline holds it. A text a person types that only
 * begins with `remote:` names nothing, since an id holds an author's whole key.
 */
export function namesRemoteId(value: unknown): boolean {
  if (typeof value === 'string') return value.includes('remote:') && NAMED_IN_TEXT.test(value)
  // A file's bytes hold no id, and a walk over each of them would take seconds.
  if (typeof value !== 'object' || value === null || ArrayBuffer.isView(value)) return false
  if (Array.isArray(value)) return value.some(namesRemoteId)
  return Object.entries(value).some(([key, held]) => namesRemoteId(key) || namesRemoteId(held))
}
