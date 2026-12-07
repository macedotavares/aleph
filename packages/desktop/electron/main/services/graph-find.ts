// "Find a node" in the Graph (EA14c, docs/plans/ea14-the-graph-at-a-million.md):
// the kept graph's nodes whose names hold what was typed, by the one search
// rule (S5, docs/plans/s5-one-search.md), so the window no longer holds every
// node's label to rank them. A block is found through the index, by the
// words of its text and its other names, as the pickers read them. A node
// the Graph names otherwise is found by that name: a day ("Friday, 25
// September"), a Date value as its cell shows it, an empty row, and a tag by
// its name. With no node matching, a typo's neighbours and a typed word held
// inside a longer one find them, as a list held in memory ranks
// (`rankByWords`).

import type { Database } from 'better-sqlite3'
import { GRAPH_NODE_BLOCK,
  GRAPH_NODE_DAY,
  GRAPH_NODE_OPTION,
  GRAPH_NODE_TAG,
  dateBlockLabel,
  rankByWords,
  typedWords,
  type GraphFound, present } from '@aleph/shared'
import type { Ctx } from './context.js'
import { statement } from '../db/statements.js'
import { blockNodeLabel, tagNodeLabel } from './graph.js'
import { settleGraph, TAG_PREFIX } from './graph-kept.js'
import { insideQuery, matchQuery, nearQuery, type SearchScope } from './search-match.js'

const SCOPE: SearchScope = 'text names'

/** The nodes the Graph names otherwise than their text, with that name. */
function namedOtherwise(db: Database): Array<{ slot: number; id: string; name: string }> {
  const out: Array<{ slot: number; id: string; name: string }> = []
  const days = statement(
    db,
    `SELECT n.slot, n.id, b.content, b.kind FROM graph_nodes n JOIN blocks b ON b.id = n.id WHERE n.kind = ${GRAPH_NODE_DAY}`,
    { raw: true },
  ).all() as Array<[number, string, string, string | null]>
  for (const [slot, id, content, kind] of days) out.push({ slot, id, name: blockNodeLabel(content, kind, true) })
  // A Date value's block, read as a date, and a row with no text.
  const others = statement(
    db,
    `SELECT n.slot, n.id, b.content, b.kind FROM graph_nodes n JOIN blocks b ON b.id = n.id
      WHERE n.kind IN (${GRAPH_NODE_BLOCK}, ${GRAPH_NODE_OPTION}) AND (b.content GLOB '[<[][0-9]*' OR trim(b.content) = '')`,
    { raw: true },
  ).all() as Array<[number, string, string, string | null]>
  for (const [slot, id, content, kind] of others) {
    if (content.trim() === '' || dateBlockLabel(content) !== null) out.push({ slot, id, name: blockNodeLabel(content, kind, false) })
  }
  const tags = statement(db, `SELECT slot, id FROM graph_nodes WHERE kind = ${GRAPH_NODE_TAG}`, { raw: true }).all() as Array<
    [number, string]
  >
  for (const [slot, id] of tags) {
    const tag = id.slice(TAG_PREFIX.length)
    out.push({ slot, id, name: `${tagNodeLabel(tag)} ${tag.replace(/_/g, ' ')}` })
  }
  return out
}

/** The graph's nodes `query` finds, by slot, with their ids; none for nothing typed. */
export function findGraphNodes(ctx: Ctx, query: string): GraphFound {
  const db = ctx.db
  settleGraph(db)
  const typed = typedWords(query)
  if (typed.words.length === 0) return { slots: [], ids: [] }
  const named = namedOtherwise(db)
  const otherwise = new Set(named.map((n) => n.slot))
  const found = new Map<number, string>()
  const byIndex = (match: string | null) => {
    if (match === null) return
    const rows = statement(
      db,
      `SELECT n.slot, n.id FROM search_words f JOIN blocks b ON b.rowid = f.rowid JOIN graph_nodes n ON n.id = b.id
        WHERE search_words MATCH ? AND n.kind IN (${GRAPH_NODE_BLOCK}, ${GRAPH_NODE_OPTION})`,
      { raw: true },
    ).all(match) as Array<[number, string]>
    for (const [slot, id] of rows) if (!otherwise.has(slot)) found.set(slot, id)
  }
  byIndex(matchQuery(typed, SCOPE))
  for (const { item } of rankByWords(named, query, (n) => n.name, 0)) found.set(item.slot, item.id)
  if (found.size === 0) {
    const typo = nearQuery(db, typed, SCOPE)
    byIndex(typo?.query ?? insideQuery(db, typed, SCOPE))
    for (const { item } of rankByWords(named, query, (n) => n.name, 1)) found.set(item.slot, item.id)
  }
  const slots = [...found.keys()].sort((a, b) => a - b)
  return { slots, ids: slots.map((slot) => present(found.get(slot))) }
}
