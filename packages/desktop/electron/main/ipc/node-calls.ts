// The calls about another person's node (docs/plans/network-2-links.md,
// section 8): one that names a row of theirs answers from that node's own index
// (`../remote/indexes.ts`), by the handler that answers it for the reader's
// rows. The index is a copy of what the author published, so such a call only
// reads. It may wait for the author's instance, so it runs outside the
// workspace's turn, which no read of the network holds up.

import {
  PROPERTIES_BLOCK_ID,
  formatOrgWebLink,
  parseRemoteNamedId,
  parseRemoteRowId,
  referenceAddress,
  remoteIdIn,
  remotePropertiesOf,
  type CopiedRows,
  type CopyRowsRequest,
} from '@aleph/shared'
import { SHARED_BLOCK_ID, SHARED_LABEL } from '@aleph/org'
import type { RemoteService } from '../remote/service.js'
import { CHANNELS, READ, UPKEEP } from '../services/activity-channels.js'
import { fetchAncestorEntries, getBlockAncestors, getBlockBreadcrumbs, type BlockBreadcrumbs } from '../services/breadcrumbs.js'
import { AppError, type Ctx } from '../services/context.js'
import { copyRows } from '../services/rows-clipboard.js'
import { pluckGet } from '../services/sql-rows.js'

export type NodeReads = Pick<RemoteService, 'index' | 'indexNow'>
type Args = Record<string, unknown>

/** How a call is answered: from a node's index, or as any call of the window's. */
export interface Answers {
  from: (ctx: Ctx, args: Args) => unknown
  live: (args: Args) => unknown
}

/** The reads of the rows under a node, which are read from its instance first when they never were. */
const LISTS: ReadonlySet<string> = new Set(['get_children', 'get_child_under', 'get_children_of', 'read_children_windows'])

/** The reads about several nodes at once, by the argument that lists them and what they answer: a value for each in its order, one by its id, or a count. */
const SEVERAL: Readonly<Record<string, readonly [list: string, answers: 'in order' | 'by id' | 'count']>> = {
  get_children_of: ['parentIds', 'in order'],
  read_children_windows: ['reads', 'in order'],
  get_list_counts: ['ids', 'by id'],
  get_link_tags: ['ids', 'by id'],
  get_place_chains: ['ids', 'by id'],
  made_under: ['ids', 'by id'],
  read_formula_values: ['ids', 'by id'],
  read_sentences: ['ids', 'by id'],
  count_rows_under: ['blockIds', 'count'],
}

/** The reads of a path. A property's or a tag's runs through the node that names it: Properties and Tags are pages of the reader's own. */
const PATHS: ReadonlySet<string> = new Set(['get_block_ancestors', 'get_block_breadcrumbs'])

/** The path to `id` in a node's index, or to a node that can't be read, whose page says why. */
function pathTo(ctx: Ctx | null, channel: string, id: string): string[] | BlockBreadcrumbs {
  if (ctx !== null && parseRemoteNamedId(id) === null) return channel === 'get_block_ancestors' ? getBlockAncestors(ctx, id) : getBlockBreadcrumbs(ctx, id)
  const node = ctx === null ? undefined : pluckGet<string>(ctx.db, 'SELECT block_id FROM placements WHERE parent_id = ?', SHARED_BLOCK_ID)
  const ancestors = [SHARED_BLOCK_ID, ...(node === undefined ? [] : [node])]
  if (channel === 'get_block_ancestors') return ancestors
  return {
    ancestors,
    ancestorEntries: ctx === null ? [{ blockId: SHARED_BLOCK_ID, content: SHARED_LABEL }] : fetchAncestorEntries(ctx, ancestors),
    solePlace: ancestors,
  }
}

/** `args` as the index reads them: the list of the properties a node names is, in its index, the one under Properties. */
function asIndexed(args: Args): Args {
  const indexed = (value: unknown): unknown => {
    if (typeof value === 'string') return remotePropertiesOf(value) === null ? value : PROPERTIES_BLOCK_ID
    if (Array.isArray(value)) return value.map(indexed)
    return typeof value === 'object' && value !== null && 'parentId' in value ? { ...value, parentId: indexed(value.parentId) } : value
  }
  return Object.fromEntries(Object.entries(args).map(([key, value]) => [key, indexed(value)]))
}

/** The answer of a call about another person's node, or null for any other call. Throws for one that would change the node. */
export function nodeCall(channel: string, given: Args | undefined, nodes: NodeReads, answers: Answers): Promise<unknown> | null {
  if (given === undefined || remoteIdIn(given) === null || channel.startsWith('history_')) return null
  if (CHANNELS[channel] !== READ && CHANNELS[channel] !== UPKEEP) throw AppError.invalidInput(`Another person’s node is read-only: ${channel}`)
  const { atVersion: _version, ...args } = given
  const ofNode = async (id: string, about: Args): Promise<unknown> => answers.from(await nodes.index(id, LISTS.has(channel)), asIndexed(about))
  // A block of theirs is taken to be there: whether it is, its page says, and no list of ids waits for an instance.
  if (channel === 'existing_blocks') return existing(args['ids'] as string[], answers)
  const several = SEVERAL[channel]
  if (several !== undefined) return each(several, args, ofNode, answers)
  // A list among the arguments of any other read qualifies the one node it is about.
  const id = remoteIdIn(Object.fromEntries(Object.entries(args).filter(([, value]) => typeof value === 'string')))
  if (id === null) return null
  if (PATHS.has(channel))
    return nodes
      .index(id, false)
      .catch(() => /* why: a node that can't be read has a page all the same, under Network. */ null)
      .then((ctx) => pathTo(ctx, channel, id))
  return ofNode(id, args)
}

async function existing(ids: readonly string[], answers: Answers): Promise<string[]> {
  const theirs = ids.filter((id) => remoteIdIn({ id }) !== null)
  const own = ids.filter((id) => !theirs.includes(id))
  return [...(own.length === 0 ? [] : ((await answers.live({ ids: own })) as string[])), ...theirs]
}

/** A read about several nodes, each of another person's asked of its own index and the rest in one call. One whose index can't be read answers as a block that isn't there. */
async function each(
  [list, answer]: readonly [string, 'in order' | 'by id' | 'count'],
  args: Args,
  ofNode: (id: string, about: Args) => Promise<unknown>,
  answers: Answers,
): Promise<unknown> {
  const asked = args[list] as unknown[]
  const own: number[] = []
  const parts: Array<Promise<{ at: number[]; value: unknown }>> = []
  const ask = async (at: number[], id: string | null): Promise<{ at: number[]; value: unknown }> => {
    const about = { ...args, [list]: at.map((i) => asked[i]) }
    if (id === null) return { at, value: await answers.live(about) }
    // why: a node nobody can read now is one the reader's graph has no block for, which every such read answers.
    return { at, value: await ofNode(id, about).catch(() => answers.live(about)) }
  }
  asked.forEach((one, i) => {
    const id = remoteIdIn({ one })
    if (id === null) own.push(i)
    else parts.push(ask([i], id))
  })
  if (own.length > 0) parts.push(ask(own, null))
  const answered = await Promise.all(parts)
  if (answer === 'count') return answered.reduce((sum, { value }) => sum + (value as number), 0)
  if (answer === 'by id') return Object.assign({}, ...answered.map(({ value }) => value as object)) as object
  const inOrder = new Array<unknown>(asked.length)
  for (const { at, value } of answered) at.forEach((i, n) => (inOrder[i] = (value as unknown[])[n]))
  return inOrder
}

const LINK = /\[\[id:(remote:[^\]]+)\](?:\[([^\]]*)\])?\]/gu

/** A copy of another person's rows, or null for rows of the reader's: their words, and each link to one of their nodes as its address, for a paste to make rows of the reader's from. */
export function copyOfNode(request: CopyRowsRequest, nodes: NodeReads): CopiedRows | null {
  const id = remoteIdIn({ rows: request.rows })
  if (id === null) return null
  const ctx = nodes.indexNow(id)
  if (ctx === null) throw AppError.notFound(id)
  const { plain, html, count } = copyRows(ctx, { ...request, mode: 'copy' })
  const linked = plain.replace(LINK, (link, to: string, label: string | undefined) => {
    const reference = parseRemoteRowId(to)
    return reference === null ? link : formatOrgWebLink(referenceAddress(reference), label ?? '')
  })
  return { payload: null, plain: linked, html, count }
}
