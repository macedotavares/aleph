// Connect…'s picker (docs/plans/trail-queries.md, What Connect… offers): the
// blocks a question from X finds a path to by what you wrote, within the hop
// cap and by the search's own rules, so no pick leads nowhere (your answers
// of 2026-10-20). Structure is never offered (an anchor, a year, month or
// day, a tag node, a container): it is never a stop in the middle either.
// With nothing typed, the blocks edited last, as every picker opens; typing
// searches them as Cmd+F searches the workspace.

import type { BlockWithPlacement } from '@aleph/shared'
import { recentBlocks } from './blocks.js'
import type { Ctx } from './context.js'
import { searchAll } from './global-search.js'
import { readTrailGraph } from './trail-graph.js'
import { reachable } from './trail-search.js'

/** The blocks Connect…'s picker offers for Y, from X, for what is typed; none when X reaches nothing. */
export async function connectCandidates(ctx: Ctx, from: string, query: string, limit: number): Promise<BlockWithPlacement[]> {
  const graph = readTrailGraph(ctx)
  const offered = new Set([...reachable(graph, from)].filter((id) => !graph.closed.has(id)))
  if (offered.size === 0) return []
  return query.trim() === '' ? recentBlocks(ctx, undefined, offered) : searchAll(ctx, query, limit, offered)
}
