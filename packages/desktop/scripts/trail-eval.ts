#!/usr/bin/env -S npx tsx
// Trails' evaluation (TQ2, docs/plans/trail-queries.md, The evaluation): a
// dev tool, never bundled. It reads a workspace's index and vectors from
// copies (the vector store writes to the file it opens) and asks each pair
// of a list you choose from your notes, "connect X to Y", the app's own
// question, four ways: with what you wrote alone, and with meaning hops at
// thresholds 0.85, 0.88 and 0.91. Each answer prints its paths, cheapest
// first, each hop's reason before its stop and the path's cost, so the set
// that reads best can become the default. The activity log is left out:
// a hop walked lately costs here what any other does.
//
//   pnpm trail-eval --workspace ~/Library/Application\ Support/Aleph/workspaces/<key>
//     --pairs ../../showoff.trails.json [--scale 10] [--side 300] [--per-block 3]
//
// The pairs file is a JSON list of [X, Y], each a block id, an aleph://id/
// link or a heading's text.

import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import Database from 'better-sqlite3'
import { APP_MODEL } from '@aleph/embeddings'
import { TRAIL_CONFIG, plainInline, type TrailAnswer, type TrailMeaningTunables } from '@aleph/shared'
import type { Ctx } from '../electron/main/services/context.js'
import { renderInlineLinks } from '../electron/main/services/graph.js'
import type { SemanticIndex } from '../electron/main/services/semantic-search.js'
import { getTrailAnswer } from '../electron/main/services/trail-answer.js'
import { scorePairs } from '../electron/main/semantic/related-vector.js'
import { VectorIndex, openVectorStore } from '../electron/main/semantic/vector-store.js'

function flag(name: string): string | undefined {
  const at = process.argv.indexOf(`--${name}`)
  return at === -1 ? undefined : process.argv[at + 1]
}

const workspace = flag('workspace')
const pairsFile = flag('pairs')
if (workspace === undefined || pairsFile === undefined) {
  console.error('usage: pnpm trail-eval --workspace <app-data workspace dir> --pairs <file> [--scale 10] [--side 300] [--per-block 3]')
  process.exit(1)
}
const base: TrailMeaningTunables = {
  ...TRAIL_CONFIG.meaning,
  scale: Number(flag('scale') ?? TRAIL_CONFIG.meaning.scale),
  side: Number(flag('side') ?? TRAIL_CONFIG.meaning.side),
  perBlock: Number(flag('per-block') ?? TRAIL_CONFIG.meaning.perBlock),
}
const sets: Array<{ label: string; meaning: TrailMeaningTunables | null }> = [
  { label: 'explicit only', meaning: null },
  ...[0.85, 0.88, 0.91].map((threshold) => ({ label: `meaning at ${threshold}`, meaning: { ...base, threshold } })),
]

// Copies, with their write-ahead logs, so nothing of the app's is touched.
const dir = resolve(workspace)
const scratch = mkdtempSync(join(tmpdir(), 'aleph-trail-eval-'))
for (const name of ['index.db', 'vectors.db']) {
  for (const suffix of ['', '-wal', '-shm']) {
    if (existsSync(join(dir, name + suffix))) copyFileSync(join(dir, name + suffix), join(scratch, name + suffix))
  }
}
const db = new Database(join(scratch, 'index.db'), { readonly: true })
const store = openVectorStore(join(scratch, 'vectors.db'), APP_MODEL)
const index = new VectorIndex(APP_MODEL.dimensions)
store.loadInto(index)

const semantic: SemanticIndex = {
  search: async () => [],
  related: async () => [],
  similarity: async (rows, cols, decay) => scorePairs((id) => index.get(id), rows, cols, decay),
  status: async () => ({ model: APP_MODEL.id, indexed: index.size, total: index.size, indexing: false, error: null }),
  changed: () => {},
  reopened: () => {},
  stop: () => {},
}
const ctx: Ctx = { db, requestOrgSync: () => {}, semantic }

const blocks = db
  .prepare('SELECT id, content FROM blocks WHERE id NOT IN (SELECT block_id FROM trash)')
  .all() as Array<{ id: string; content: string }>
const textOf = (content: string) => plainInline(renderInlineLinks(content)).replace(/\s+/g, ' ').trim()
const live = new Set(blocks.map((b) => b.id))
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A pair's end: an id, an aleph://id/ link, or a heading's text, which must name one block. */
function resolveEnd(end: string): string {
  const id = end.replace(/^aleph:\/\/id\//, '').trim()
  if (UUID.test(id)) {
    if (!live.has(id)) throw new Error(`no block ${id}`)
    return id
  }
  const named = blocks.filter((b) => textOf(b.content) === end.trim())
  if (named.length === 1) return named[0]!.id
  throw new Error(named.length === 0 ? `no block reads "${end}"` : `"${end}" names ${named.length} blocks: ${named.map((b) => b.id).join(', ')}`)
}

const pairs = (JSON.parse(readFileSync(resolve(pairsFile), 'utf8')) as Array<[string, string]>).map(([x, y]) => [resolveEnd(x), resolveEnd(y)] as const)
const short = (text: string) => (text.length > 60 ? `${text.slice(0, 59)}…` : text)

function report(answer: TrailAnswer): string[] {
  if (answer.none === 'same') return ['    one node']
  if (answer.none === 'no-path') return ['    nothing joins them']
  const lines = answer.noExplicit ? ['    no explicit path; the closest by meaning:'] : []
  for (const path of answer.paths) {
    const stops = path.stops.map((stop, i) => {
      const hop = i === 0 ? null : path.hops[i - 1]!
      const reason = hop === null ? 'from' : hop.score === undefined ? hop.reason : `${hop.reason} ${hop.score.toFixed(2)}`
      return `${reason} → ${short(textOf(stop.block.content))}`
    })
    const meaning = path.hops.filter((h) => h.kind === 'meaning').length
    lines.push(`    ${path.cost.toFixed(2).padStart(6)}  ${meaning === 0 ? 'what you wrote' : `${meaning} by meaning`}`)
    for (const s of stops) lines.push(`              ${s}`)
  }
  return lines
}

console.log(`Trail evaluation: ${index.size} blocks with vectors; scale ${base.scale}, side ${base.side}, per block ${base.perBlock}\n`)
for (const [x, y] of pairs) {
  const title = (id: string) => short(textOf(blocks.find((b) => b.id === id)!.content))
  console.log(`## ${title(x)} → ${title(y)}`)
  for (const set of sets) {
    const started = performance.now()
    const answer = await getTrailAnswer(ctx, x, y, set.meaning)
    console.log(`  ${set.label} (${(performance.now() - started).toFixed(0)} ms)`)
    for (const line of report(answer)) console.log(line)
  }
  console.log('')
}

store.close()
db.close()
rmSync(scratch, { recursive: true, force: true })
