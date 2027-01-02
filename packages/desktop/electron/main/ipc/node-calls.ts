// The calls about another person's node (docs/plans/network-2-links.md,
// section 8). One that names an id of theirs is answered from the index that
// holds their node (`../remote/indexes.ts`), by the handler that answers the
// same call about the reader's own rows.
//
// `ANSWERED` lists every channel that may be asked about such an id. Every
// other channel is refused, one that writes and one added later alike, until
// someone writes here how it reads. So nothing the reader does can change the
// index of another person's node, and no id of theirs reaches the workspace.
//
// These calls run outside the workspace's turn, so an instance that is slow to
// answer holds up no call about the reader's rows. A call about both is taken
// apart: the reader's part runs as any call, the other answers from what is
// open or kept, and what the instance brings follows as a change.

import {
  PROPERTIES_BLOCK_ID,
  formatOrgWebLink,
  isRemoteId,
  namesRemoteId,
  referenceAddress,
  remotePropertiesOf,
  remoteRowOf,
  type CopiedRows,
  type CopyRowsRequest,
} from '@aleph/shared'
import { SHARED_BLOCK_ID, SHARED_LABEL } from '@aleph/org'
import { withScratchTables } from '../remote/node-index.js'
import type { RemoteService } from '../remote/service.js'
import { fetchAncestorEntries, getBlockAncestors, getBlockBreadcrumbs, type BlockBreadcrumbs } from '../services/breadcrumbs.js'
import { AppError, type Ctx } from '../services/context.js'
import { copyRows } from '../services/rows-clipboard.js'
import { pluckGet } from '../services/sql-rows.js'

export type NodeReads = Pick<RemoteService, 'answer' | 'answerNow' | 'together'>
type Args = Record<string, unknown>

/** How a channel answers about an id of another person's node. */
type Answered =
  /** It is about the one id that argument `one` holds. `rows`: it reads the rows under it, which its instance is asked for when they never were read. */
  | { one: string; rows?: true }
  /** It is about each entry of the list that argument `each` holds, and answers a value for each in order, a record by id, or a count of them all. */
  | { each: string; as: 'list' | 'record' | 'count'; rows?: true; idOf?: (entry: Args) => unknown }
  /** The path over the id that the argument holds. */
  | { path: string }
  /** The reader's own index answers, as for an id it doesn't hold. */
  | 'own'
  /** An id of theirs is taken to be there. Whether it is, its page says, and no list of ids waits for an instance. */
  | 'there'

const ID: Answered = { one: 'id' }
const BLOCK: Answered = { one: 'blockId' }
const TAG: Answered = { one: 'tagId' }
const NODE: Answered = { one: 'nodeId' }
const RECORD: Answered = { each: 'ids', as: 'record' }

export const ANSWERED: Readonly<Record<string, Answered>> = {
  // A node, its text and its looks.
  get_block: ID,
  get_block_row: BLOCK,
  is_block_trashed: BLOCK,
  is_calendar_block: BLOCK,
  can_tick: BLOCK,
  may_have_other_names: ID,
  get_cover_position: ID,
  get_asset_width: BLOCK,
  get_made_in: ID,
  // Its places.
  get_placement_count: ID,
  get_rendering_count: ID,
  get_place_count: ID,
  is_clone_placement: { one: 'placementId' },
  link_row_clone_of: BLOCK,
  reference_parts: BLOCK,
  get_block_ancestors: { path: 'blockId' },
  get_block_breadcrumbs: { path: 'blockId' },
  // The rows under it.
  get_children: { one: 'parentId', rows: true },
  get_child_under: { one: 'parentId', rows: true },
  child_places: { one: 'parentId' },
  placements_under: { one: 'rootId' },
  get_nodes_inside: NODE,
  get_list_filter_counts: { one: 'list' },
  get_block_view: BLOCK,
  view_field_ids: BLOCK,
  view_picture_field_ids: BLOCK,
  // Its tags and its properties.
  get_block_tags: BLOCK,
  get_tag_child_tag: TAG,
  get_tag_extends: TAG,
  get_tag_task: TAG,
  get_tag_text_by: TAG,
  get_block_properties: BLOCK,
  get_empty_field: BLOCK,
  get_missing_required_props: BLOCK,
  find_property_owner: BLOCK,
  get_property_definition: ID,
  get_property_value_counts: { one: 'propertyId' },
  get_options_container: { one: 'defId' },
  // What points at it, from the rows of its own index.
  get_reference_count: ID,
  get_block_references: BLOCK,
  get_inverse_relations: BLOCK,
  get_unlinked_mentions: BLOCK,
  mentions_unlinked: BLOCK,
  get_related: BLOCK,
  // What a node of a kind the reader's rows have would hold. None of another person's is of one.
  get_drawn_template: NODE,
  get_search_query: BLOCK,
  search_day_of: BLOCK,
  get_trail: ID,
  read_formula_items: ID,
  read_link_formula: ID,
  // Several at once.
  get_children_of: { each: 'parentIds', as: 'list', rows: true },
  read_children_windows: { each: 'reads', as: 'list', rows: true, idOf: (read) => read['parentId'] },
  read_entries_windows: { each: 'reads', as: 'list', idOf: (read) => (read['list'] as Args | undefined)?.['blockId'] },
  get_list_counts: RECORD,
  get_link_tags: RECORD,
  get_place_chains: RECORD,
  made_under: RECORD,
  read_formula_values: RECORD,
  read_sentences: RECORD,
  count_rows_under: { each: 'blockIds', as: 'count' },
  existing_blocks: 'there',
  // The Graph and History hold the reader's nodes alone.
  get_graph_membership: 'own',
  history_versions: 'own',
}

/** How a call is answered: from a node's index, or as any call of the window's. */
export interface Answers {
  from: (ctx: Ctx, args: Args) => unknown
  own: (args: Args) => unknown
}

/** The refusal of a call that names another person's node and isn't one that reads it. */
const refusedForNode = (channel: string): AppError => AppError.invalidInput(`Another person’s node is read-only: ${channel}`)

/**
 * The answer of a call that names another person's node, or null for any other
 * call, which then runs as it always did. Throws for a call that `ANSWERED`
 * doesn't list. `reading` answers null while no node can be read. `wait` tells whether
 * the call may wait for an instance.
 */
export function nodeCall(channel: string, given: Args | undefined, reading: () => NodeReads | null, answers: Answers, wait: boolean): Promise<unknown> | null {
  if (given === undefined || !namesRemoteId(given)) return null
  const how = Object.hasOwn(ANSWERED, channel) ? ANSWERED[channel] : undefined
  if (how === undefined) throw refusedForNode(channel)
  if (how === 'there') return existing(given['ids'] as string[], answers)
  const nodes = how === 'own' ? null : reading()
  if (how === 'own' || nodes === null) return Promise.resolve(answers.own(given))
  if ('each' in how) return each(how, given, nodes, answers, wait)
  const args = published(given)
  const id = args['path' in how ? how.path : how.one]
  if (typeof id !== 'string' || !isRemoteId(id)) throw refusedForNode(channel)
  if ('path' in how) {
    return nodes.answer<unknown>(
      id,
      { rows: false, wait },
      (ctx) => pathTo(ctx, channel, id),
      () => pathTo(null, channel, id),
    )
  }
  const { one, rows } = how
  const properties = rows === true && remotePropertiesOf(id) !== null
  return nodes.answer(
    id,
    { rows: rows === true && !properties, wait },
    (ctx) => answers.from(ctx, properties ? { ...args, [one]: PROPERTIES_BLOCK_ID } : args),
    () => answers.own(given),
  )
}

/** The arguments without the past version in view, which is the reader's: each of these ids has the one version its author published. */
function published({ atVersion: _version, ...args }: Args): Args {
  return args
}

/** The path to `id` in its node's index, or to a node that can't be read, whose page says why. A property's or a tag's runs through the node that names it. */
function pathTo(ctx: Ctx | null, channel: string, id: string): string[] | BlockBreadcrumbs {
  if (ctx !== null && remoteRowOf(id) !== null) return channel === 'get_block_ancestors' ? getBlockAncestors(ctx, id) : getBlockBreadcrumbs(ctx, id)
  const node = ctx === null ? undefined : pluckGet<string>(ctx.db, 'SELECT block_id FROM placements WHERE parent_id = ?', SHARED_BLOCK_ID)
  const ancestors = [SHARED_BLOCK_ID, ...(node === undefined ? [] : [node])]
  if (channel === 'get_block_ancestors') return ancestors
  const ancestorEntries = ctx === null ? [{ blockId: SHARED_BLOCK_ID, content: SHARED_LABEL }] : fetchAncestorEntries(ctx, ancestors)
  return { ancestors, ancestorEntries, solePlace: ancestors }
}

async function existing(ids: readonly string[], answers: Answers): Promise<string[]> {
  const own = ids.filter((id) => !isRemoteId(id))
  const held = new Set(own.length === 0 ? [] : ((await answers.own({ ids: own })) as string[]))
  return ids.filter((id) => isRemoteId(id) || held.has(id))
}

/** One part of a call about several nodes: the entries it is about, by where they stand in the list, and its answer. */
interface Part {
  at: number[]
  value: unknown
}

/** A call about several nodes: the reader's asked in one call, each of another person's asked of the index that holds it, and the answers put together in the order asked. */
async function each(
  { each: list, as, rows, idOf }: Extract<Answered, { each: string }>,
  given: Args,
  nodes: NodeReads,
  answers: Answers,
  wait: boolean,
): Promise<unknown> {
  const args = published(given)
  const asked = args[list] as unknown[]
  const theirs = new Map<string, number[]>()
  const own: number[] = []
  asked.forEach((entry, i) => {
    const id = idOf === undefined ? entry : idOf(entry as Args)
    if (typeof id === 'string' && isRemoteId(id)) theirs.set(id, [...(theirs.get(id) ?? []), i])
    else own.push(i)
  })
  const ask = { rows: rows === true, wait: wait && own.length === 0 }
  const part = (at: number[], value: unknown): Part => ({ at, value })
  const parts: Array<Promise<Part>> = []
  if (own.length > 0) parts.push(Promise.resolve(answers.own({ ...given, [list]: own.map((i) => asked[i]) })).then((value) => part(own, value)))
  // A list that was never read is read by itself. Anything else about the rows of one index is one question to it.
  const groups = ask.rows ? [...theirs.keys()].map((id) => [id]) : nodes.together([...theirs.keys()])
  for (const ids of groups) {
    const at = ids.flatMap((id) => theirs.get(id) ?? [])
    const [first = ''] = ids
    const properties = ask.rows && remotePropertiesOf(first) !== null
    const entries = at.map((i) => asked[i])
    const indexed = properties
      ? entries.map((entry) => (idOf === undefined ? PROPERTIES_BLOCK_ID : { ...(entry as Args), parentId: PROPERTIES_BLOCK_ID }))
      : entries
    const answer = nodes.answer(
      first,
      { ...ask, rows: ask.rows && !properties },
      (ctx) => answers.from(ctx, { ...args, [list]: indexed }),
      () => answers.own({ ...given, [list]: entries }),
    )
    parts.push(answer.then((value) => part(at, value)))
  }
  const answered = await Promise.all(parts)
  if (as === 'count') return answered.reduce((sum, { value }) => sum + (value as number), 0)
  if (as === 'record') return Object.assign({}, ...answered.map(({ value }) => value)) as unknown
  const inOrder = new Array<unknown>(asked.length)
  for (const { at, value } of answered) at.forEach((i, n) => (inOrder[i] = (value as unknown[])[n]))
  return inOrder
}

const LINK = /\[\[id:(remote:[^\]]+)\](?:\[([^\]]*)\])?\]/gu

/**
 * A copy of another person's rows, or null for rows of the reader's. It holds
 * their words, and each link to one of their nodes as its address, from which a
 * paste makes rows of the reader's own. It has none of Aleph's own flavour,
 * which would make the same nodes again under their ids.
 */
export function copyOfNode(request: CopyRowsRequest, nodes: NodeReads | null): CopiedRows | null {
  const theirs = request.rows.filter(({ blockId }) => isRemoteId(blockId))
  const [first] = theirs
  if (first === undefined) return null
  // One copy reads one index, so rows of the reader's own can't go in it.
  if (theirs.length < request.rows.length) throw refusedForNode('copy_rows')
  const copied = nodes?.answerNow(first.blockId, (index) => withScratchTables(index, (ctx) => copyRows(ctx, { ...request, mode: 'copy' }))) ?? null
  if (copied === null) throw AppError.notFound(first.blockId)
  const plain = copied.plain.replace(LINK, (link, to: string, label: string | undefined) => {
    const reference = remoteRowOf(to)
    return reference === null ? link : formatOrgWebLink(referenceAddress(reference), label ?? '')
  })
  return { ...copied, payload: null, plain }
}
