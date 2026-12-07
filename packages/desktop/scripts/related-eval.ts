#!/usr/bin/env -S npx tsx
// Related blocks' evaluation (RB1, docs/plans/related-blocks.md, the brief's
// §12): a dev tool, never bundled. It reads a workspace's index and vectors
// from copies (the vector store writes to the file it opens), samples
// blocks, ten leaves, ten parents and ten holding a rare word, and prints
// each one's Related three ways side by side: the dense ranking the app
// shows (the service itself, on an in-process index), and two lexical ones
// computed here alone, tf-idf cosine and weighted Jaccard, over the same
// subtree aggregation and the same exclusions. Whether a block built around
// a rare word misses the others holding it is the question RB2 waits on.
//
//   pnpm related-eval --workspace ~/Library/Application\ Support/Aleph/workspaces/<key>
//     [--sample 30] [--decay 0.5] [--depth 3] [--min-score 0] [--seed 1]
//     [--min-query-chars 0] [--summary] [--only "words in the page"]
//
// `--summary` prints a line per page instead of the columns: its query
// characters (its own text and its rows', what the gate counts) and its
// dense scores, which is how the floor and the gate were set (2026-11-15).
//
// The lexical columns leave out what the page is tied to and what is too
// short, as Related does; they don't fold a result into a nearer one.

import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import Database from 'better-sqlite3'
import { APP_MODEL } from '@aleph/embeddings'
import { present, RELATED_CONFIG, plainInline, type RelatedTunables } from '@aleph/shared'
import type { Ctx } from '../electron/main/services/context.js'
import { renderInlineLinks } from '../electron/main/services/graph.js'
import { enoughQueryText, getRelated, subtreeLevels, suggestible, tiedTo } from '../electron/main/services/related.js'
import type { SemanticIndex } from '../electron/main/services/semantic-search.js'
import { rankOf, scorePairs } from '../electron/main/semantic/related-vector.js'
import { VectorIndex, nearest, openVectorStore } from '../electron/main/semantic/vector-store.js'

function flag(name: string): string | undefined {
  const at = process.argv.indexOf(`--${name}`)
  return at === -1 ? undefined : process.argv[at + 1]
}

const workspace = flag('workspace')
if (workspace === undefined) {
  console.error('usage: pnpm related-eval --workspace <app-data workspace dir> [--sample 30] [--decay 0.5] [--depth 3] [--min-score 0] [--seed 1]')
  process.exit(1)
}
const config: RelatedTunables = {
  ...RELATED_CONFIG,
  subtreeDecay: Number(flag('decay') ?? RELATED_CONFIG.subtreeDecay),
  subtreeMaxDepth: Number(flag('depth') ?? RELATED_CONFIG.subtreeMaxDepth),
  minScore: Number(flag('min-score') ?? RELATED_CONFIG.minScore),
  minQueryChars: Number(flag('min-query-chars') ?? RELATED_CONFIG.minQueryChars),
}
const summary = process.argv.includes('--summary')
const sampleSize = Number(flag('sample') ?? 30)
let seed = Number(flag('seed') ?? 1)

// Copies, with their write-ahead logs, so nothing of the app's is touched.
const dir = resolve(workspace)
const scratch = mkdtempSync(join(tmpdir(), 'aleph-related-eval-'))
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
  pool: async () => [],
  related: async (blockId, levels, decay, limit) => {
    const rank = rankOf((id) => index.get(id), { blockId, levels }, decay)
    return rank === undefined ? [] : nearest(index, store, rank, limit)
  },
  similarity: async (rows, cols, decay) => scorePairs((id) => index.get(id), rows, cols, decay),
  status: async () => ({ model: APP_MODEL.id, indexed: index.size, total: index.size, indexing: false, error: null }),
  changed: () => {},
  saved: () => {},
  reopened: () => {},
  stop: () => {},
}
const ctx: Ctx = { db, requestOrgSync: () => {}, semantic }

// --- The blocks, their text and their words --------------------------------

const rows = db
  .prepare('SELECT id, content FROM blocks WHERE id NOT IN (SELECT block_id FROM trash)')
  .all() as Array<{ id: string; content: string }>
const contentOf = new Map(rows.map((r) => [r.id, r.content]))
const textOf = (id: string) => plainInline(renderInlineLinks(contentOf.get(id) ?? '')).replace(/\s+/g, ' ').trim()
const words = (text: string) =>
  text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1)

const indexed = rows.map((r) => r.id).filter((id) => index.get(id) !== undefined)
const termsOf = new Map<string, Map<string, number>>()
const df = new Map<string, number>()
for (const id of indexed) {
  const tf = new Map<string, number>()
  for (const w of words(textOf(id))) tf.set(w, (tf.get(w) ?? 0) + 1)
  termsOf.set(id, tf)
  for (const w of tf.keys()) df.set(w, (df.get(w) ?? 0) + 1)
}
const N = indexed.length
const idf = (w: string) => Math.log((N + 1) / ((df.get(w) ?? 0) + 1)) + 1
const weights = (tf: Map<string, number>) => new Map([...tf].map(([w, n]) => [w, (1 + Math.log(n)) * idf(w)]))

/** A page's term weights, its rows' added a level at a time, as its vector is. */
function pageTerms(id: string): Map<string, number> {
  const out = weights(termsOf.get(id) ?? new Map())
  let weight = 1
  for (const level of subtreeLevels(ctx, id, config.subtreeMaxDepth)) {
    weight *= config.subtreeDecay
    const inCluster = level.filter((c) => termsOf.has(c))
    if (inCluster.length === 0) continue
    for (const c of inCluster) {
      for (const [w, x] of weights(present(termsOf.get(c)))) out.set(w, (out.get(w) ?? 0) + (weight / inCluster.length) * x)
    }
  }
  return out
}

function cosine(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0
  for (const [w, x] of a) dot += x * (b.get(w) ?? 0)
  const norm = (m: Map<string, number>) => Math.sqrt([...m.values()].reduce((s, x) => s + x * x, 0))
  const d = norm(a) * norm(b)
  return d === 0 ? 0 : dot / d
}

function weightedJaccard(a: Map<string, number>, b: Map<string, number>): number {
  let min = 0
  let max = 0
  for (const w of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(w) ?? 0
    const y = b.get(w) ?? 0
    min += Math.min(x, y)
    max += Math.max(x, y)
  }
  return max === 0 ? 0 : min / max
}

function lexical(id: string, score: (a: Map<string, number>, b: Map<string, number>) => number): Array<{ id: string; score: number }> {
  const tied = tiedTo(ctx, id)
  const page = pageTerms(id)
  return indexed
    .filter((c) => !tied.has(c) && suggestible(ctx, c, contentOf.get(c) ?? '', config))
    .map((c) => ({ id: c, score: score(page, weights(present(termsOf.get(c)))) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, config.limit)
}

// --- The sample -----------------------------------------------------------

function random(): number {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const shuffled = <T>(xs: T[]) => xs.map((x) => [random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x)
const childCount = db.prepare('SELECT COUNT(*) FROM placements WHERE parent_id = ?').pluck()
const pages = indexed.filter((id) => suggestible(ctx, id, contentOf.get(id) ?? '', config))
const rare = (id: string) => [...(termsOf.get(id)?.keys() ?? [])].some((w) => w.length >= 5 && (df.get(w) ?? 0) <= 2)
const third = Math.ceil(sampleSize / 3)
const picked = new Map<string, string>()
// `--only` reads the pages whose text holds it, in place of the sample.
const only = flag('only')
if (only !== undefined) {
  for (const id of pages) if (textOf(id).toLowerCase().includes(only.toLowerCase())) picked.set(id, 'asked')
}
const sampleKinds = [
  ['leaf', (id: string) => (childCount.get(id) as number) === 0],
  ['parent', (id: string) => (childCount.get(id) as number) >= 2],
  ['rare', rare],
] as const
for (const [kind, test] of only !== undefined ? [] : sampleKinds) {
  for (const id of shuffled(pages.filter((p) => test(p) && !picked.has(p))).slice(0, third)) picked.set(id, kind)
}

// --- The report -----------------------------------------------------------

const WIDTH = 44
const cell = (r: { id: string; score: number } | undefined) => {
  if (r === undefined) return ''.padEnd(WIDTH)
  const text = `${r.score.toFixed(3)} ${textOf(r.id)}`
  return (text.length > WIDTH - 1 ? `${text.slice(0, WIDTH - 2)}…` : text).padEnd(WIDTH)
}

console.log(
  `Related evaluation: ${N} blocks with vectors; decay ${config.subtreeDecay}, depth ${config.subtreeMaxDepth},` +
    ` min score ${config.minScore}, min query chars ${config.minQueryChars}\n`,
)
/** The characters the gate counts: the page's own text and its rows'. */
function queryChars(id: string, levels: string[][]): number {
  let total = 0
  for (const b of [id, ...levels.flat()]) total += textOf(b).length
  return total
}
if (summary) {
  console.log(`${'page'.padEnd(52)}${'kind'.padEnd(8)}${'chars'.padEnd(7)}gate  scores`)
  for (const [id, kind] of picked) {
    const levels = subtreeLevels(ctx, id, config.subtreeMaxDepth)
    const chars = queryChars(id, levels)
    const gate = enoughQueryText(ctx, id, levels, config.minQueryChars) ? 'asks' : 'none'
    const tied = tiedTo(ctx, id)
    const all = (await semantic.related(id, levels, config.subtreeDecay, 5000))
      .filter((h) => !tied.has(h.blockId) && suggestible(ctx, h.blockId, contentOf.get(h.blockId) ?? '', config))
      .map((h) => h.score)
    // The page's background: the median of every candidate it could list.
    const median = all.length === 0 ? 0 : present(all[Math.floor(all.length / 2)])
    const top = all[0] ?? 0
    const scores = all.slice(0, 8).map((s) => s.toFixed(3)).join(' ')
    const text = textOf(id)
    console.log(
      `${(text.length > 50 ? `${text.slice(0, 49)}…` : text).padEnd(52)}${kind.padEnd(8)}${String(chars).padEnd(7)}${gate}` +
        `  median ${median.toFixed(3)} margin ${(top - median).toFixed(3)}  ${scores}`,
    )
  }
  store.close()
  db.close()
  rmSync(scratch, { recursive: true, force: true })
  process.exit(0)
}
for (const [id, kind] of picked) {
  const levels = subtreeLevels(ctx, id, config.subtreeMaxDepth)
  const dense = (await getRelated(ctx, id, config)).entries.map((e) => e.block.id)
  // The service drops its scores; read them again for the column.
  const scores = new Map((await semantic.related(id, levels, config.subtreeDecay, 5000)).map((h) => [h.blockId, h.score]))
  const denseRows = dense.map((d) => ({ id: d, score: scores.get(d) ?? 0 }))
  const tfidf = lexical(id, cosine)
  const jaccard = lexical(id, weightedJaccard)
  console.log(`## ${textOf(id).slice(0, 90)}  [${kind}, ranked as ${levels.length > 0 ? 'subtree' : 'ctx'}]`)
  console.log(`${'dense'.padEnd(WIDTH)}${'tf-idf cosine'.padEnd(WIDTH)}weighted Jaccard`)
  for (let i = 0; i < config.limit; i++) {
    if (denseRows[i] === undefined && tfidf[i] === undefined && jaccard[i] === undefined) break
    console.log(`${cell(denseRows[i])}${cell(tfidf[i])}${cell(jaccard[i]).trimEnd()}`)
  }
  console.log('')
}

store.close()
db.close()
rmSync(scratch, { recursive: true, force: true })
