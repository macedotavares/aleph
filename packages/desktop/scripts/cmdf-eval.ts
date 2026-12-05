#!/usr/bin/env -S npx tsx
// Cmd+F against your marks (docs/plans/s3-search-box.md, "One list"): a dev tool, never bundled. Each search of a
// marked page is ranked by Cmd+F's own list (`searchAll`), by the text search alone, by the app's model over the
// app's documents, and by each way of merging the two into one list tried here, then scored on the results you
// marked. It loads a workspace folder into an index of its own, so nothing of the app's is touched, and writes each
// result's features to cmdf-graded.json and the scores to cmdf-graded.txt in eval-results/ (gitignored), over the
// last run's, or in the folder `--out` names. Before 2026-12-03 it was a test run on demand, `cmdf-graded.test.ts`,
// which read a workspace of one file (MD8, docs/test-audit.md).
//
//   pnpm cmdf-eval --graded <the marked page> --workspace <the workspace folder it was made from> [--out <folder>]
//
// The marked page: each search a heading `## <n>. Typed: "<query>"`, each result a line `- [ ] … <!-- <id> … -->`,
// a result ticked ([x]) marked wrong and one left marked right. The page and the folder hold your notes: keep both
// out of the repository.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import type { Database } from 'better-sqlite3'
import { APP_MODEL, createOnnxEmbedder } from '@aleph/embeddings'
import { flattenOrgLabel, joinFolder, namedByLayout } from '@aleph/org'
import { sameWord, type SemanticHit } from '@aleph/shared'
import { openDatabase } from '../electron/main/db/index.js'
import { loadWorkspace } from '../electron/main/org-sync/load.js'
import type { Ctx } from '../electron/main/services/context.js'
import { searchAll, searchMatches } from '../electron/main/services/global-search.js'
import { documentText, listSemanticDocuments } from '../electron/main/services/semantic-documents.js'
import type { SemanticIndex } from '../electron/main/services/semantic-search.js'
import { listWholeFolder, readOrgTexts } from '../electron/main/workspace-folder.js'

const HERE = import.meta.dirname
const MODEL_DIR = resolve(HERE, '../build/models', APP_MODEL.id)

interface Graded {
  query: string
  good: Set<string>
  bad: Set<string>
}

interface Features {
  id: string
  mark: 'good' | 'bad' | null
  cosine: number
  meaningRank: number
  matchRank: number | null
  phrase: boolean
  words: number
  length: number
  text: string
}

interface Run {
  graded: Graded
  features: Features[]
  /** What Cmd+F lists for the query: `searchAll`, the one list. */
  shipped: string[]
}

type Embed = (texts: string[], kind: 'document' | 'query') => Promise<Float32Array[]>

/** The marked page: each search, the results ticked (bad) and left (good). */
function readPage(text: string): Graded[] {
  const out: Graded[] = []
  for (const line of text.split('\n')) {
    const head = /^## \d+\. Typed: "(.*)"$/.exec(line)
    if (head !== null) {
      out.push({ query: head[1] ?? '', good: new Set(), bad: new Set() })
      continue
    }
    const item = /^- \[([xX ]+)\] .*<!-- (\S+) [^>]*-->$/.exec(line)
    const last = out.at(-1)
    if (item !== null && last !== undefined) ((item[1] ?? '').trim() === '' ? last.good : last.bad).add(item[2] ?? '')
  }
  return out
}

/** Lower case, accents off, as Matches compares. */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

const WORD = /[\p{L}\p{N}]+/gu

/** The share of the query's words (two letters or more) the text holds as words, a plural aside. */
function wordShare(query: string, text: string): number {
  const wanted = [...query.matchAll(WORD)].map((m) => m[0]).filter((w) => w.length >= 2)
  if (wanted.length === 0) return 0
  const have = [...text.matchAll(WORD)].map((m) => m[0])
  return wanted.filter((w) => have.some((h) => sameWord(h, w))).length / wanted.length
}

/** The dot product of two vectors of one length: their cosine, the model's vectors being of length one. */
function dot(a: Float32Array, b: Float32Array): number {
  let sum = 0
  for (let k = 0; k < a.length; k++) sum += (a[k] ?? 0) * (b[k] ?? 0)
  return sum
}

/** Each document's cosine with the query, closest first. */
function byMeaning(ids: readonly string[], vectors: readonly Float32Array[], query: Float32Array): SemanticHit[] {
  return ids.map((blockId, i) => ({ blockId, score: dot(vectors[i] ?? new Float32Array(), query) })).sort((a, b) => b.score - a.score)
}

/** The index Cmd+F asks, over the same vectors: search and pool answer by meaning, the rest stand idle. */
function meaningIndex(ids: readonly string[], vectors: readonly Float32Array[], embed: Embed): SemanticIndex {
  const search = async (query: string, limit: number): Promise<SemanticHit[]> => {
    const [q] = await embed([query], 'query')
    return byMeaning(ids, vectors, q ?? new Float32Array()).slice(0, limit)
  }
  const idle = (): void => {}
  return {
    search,
    pool: search,
    related: () => Promise.resolve([]),
    similarity: () => Promise.resolve(new Float32Array()),
    status: () => Promise.resolve({ model: APP_MODEL.id, indexed: ids.length, total: ids.length, indexing: false, error: null }),
    changed: idle,
    saved: idle,
    reopened: idle,
    stop: idle,
  }
}

/** Each block's text as a result shows it: a code block's own, any other's label, with its note. */
function blockTexts(db: Database): Map<string, string> {
  const rows = db.prepare('SELECT id, content, note, kind FROM blocks').all() as Array<{ id: string; content: string; note: string; kind: string | null }>
  return new Map(rows.map((r) => [r.id, `${r.kind === 'code' ? r.content : flattenOrgLabel(r.content)} ${r.note}`]))
}

/** The features of every result a way of ranking could list for one search: the text search's, meaning's first 40, and the marked. */
function featuresOf(ctx: Ctx, g: Graded, scored: SemanticHit[], textOf: Map<string, string>): Features[] {
  const cosineOf = new Map(scored.map((s, i) => [s.blockId, { cosine: s.score, rank: i + 1 }]))
  const matches = searchMatches(ctx, g.query, 12).map((r) => r.block.id)
  const pool = new Set([...matches, ...scored.slice(0, 40).map((s) => s.blockId), ...g.good, ...g.bad])
  const q = fold(g.query).trim()
  return [...pool].map((id) => {
    const text = textOf.get(id) ?? ''
    const c = cosineOf.get(id)
    const at = matches.indexOf(id)
    return {
      id,
      mark: g.good.has(id) ? 'good' : g.bad.has(id) ? 'bad' : null,
      cosine: c?.cosine ?? -1,
      meaningRank: c?.rank ?? 9999,
      matchRank: at === -1 ? null : at + 1,
      phrase: fold(text).includes(q),
      words: wordShare(g.query, text),
      length: text.length,
      text: text.slice(0, 100),
    }
  })
}

/** Meaning, lifted by the share of the query's words a result holds, `by` a word. */
const boosted =
  (by: number) =>
  (run: Run, top: number): string[] =>
    [...run.features]
      .sort((a, b) => b.cosine + by * b.words - (a.cosine + by * a.words))
      .slice(0, top)
      .map((x) => x.id)

/** The ways of ranking one list, each a function of a search's results and how many to list. */
const STRATEGIES: Record<string, (run: Run, top: number) => string[]> = {
  shipped: (run, top) => run.shipped.slice(0, top),
  // Before the one list: Matches' twelve, then By meaning's eight within 0.05 of its best.
  today: ({ features: f }, top) => {
    const m = f
      .filter((x) => x.matchRank !== null)
      .sort((a, b) => (a.matchRank ?? 0) - (b.matchRank ?? 0))
      .map((x) => x.id)
    const best = Math.max(...f.map((x) => x.cosine))
    const s = f
      .filter((x) => x.cosine >= best - 0.05 && !m.includes(x.id))
      .sort((a, b) => b.cosine - a.cosine)
      .map((x) => x.id)
    return [...m, ...s.slice(0, 8)].slice(0, top)
  },
  meaningOnly: boosted(0),
  // Every word held (a plural aside), by meaning; then meaning alone.
  wordsThenMeaning: ({ features: f }, top) => {
    const held = f.filter((x) => x.words === 1).sort((a, b) => b.cosine - a.cosine)
    const rest = f.filter((x) => x.words < 1).sort((a, b) => b.cosine - a.cosine)
    return [...held, ...rest].slice(0, top).map((x) => x.id)
  },
  boost05: boosted(0.05),
  boost10: boosted(0.1),
  boost20: boosted(0.2),
}

/** One way of ranking scored on every search: right and wrong results in its first five, its first result, the right ones it finds. */
function score(name: string, runs: Run[]): string {
  let good5 = 0
  let bad5 = 0
  let unknown5 = 0
  let first = 0
  let firstBad = 0
  let found = 0
  let wanted = 0
  let shown = 0
  const strategy = STRATEGIES[name] ?? (() => [])
  for (const r of runs) {
    const list = strategy(r, 10)
    const five = list.slice(0, 5)
    good5 += five.filter((id) => r.graded.good.has(id)).length
    bad5 += five.filter((id) => r.graded.bad.has(id)).length
    unknown5 += five.filter((id) => !r.graded.good.has(id) && !r.graded.bad.has(id)).length
    if (r.graded.good.has(list[0] ?? '')) first++
    if (r.graded.bad.has(list[0] ?? '')) firstBad++
    wanted += r.graded.good.size
    found += list.filter((id) => r.graded.good.has(id)).length
    shown += list.length
  }
  return (
    `${name.padEnd(18)} shown ${String(shown).padStart(3)}; top 5: ${String(good5)} good, ${String(bad5)} bad, ${String(unknown5)} unmarked; ` +
    `first good ${String(first)}/${String(runs.length)}, bad ${String(firstBad)}; good found in 10: ${String(found)}/${String(wanted)}`
  )
}

/** Every search of the page, ranked and given its features, over the folder loaded into `db`. */
async function runSearches(db: Database, graded: Graded[]): Promise<Run[]> {
  const ctx: Ctx = { db, requestOrgSync: () => {} }
  // The app's documents and the app's model, as the index holds them.
  const docs = listSemanticDocuments(ctx).filter((d) => d.excludedBy.length === 0)
  const embedder = await createOnnxEmbedder(APP_MODEL, MODEL_DIR, { maxTokens: 2048, batchTokens: 8192 })
  const embed: Embed = (texts, kind) => embedder.embed(texts, kind)
  const vectors = await embed(
    docs.map((d) => documentText(d, 'full')),
    'document',
  )
  const ids = docs.map((d) => d.blockId)
  const meaningCtx: Ctx = { ...ctx, semantic: meaningIndex(ids, vectors, embed) }
  const textOf = blockTexts(db)
  const runs: Run[] = []
  for (const g of graded) {
    const [q] = await embed([g.query], 'query')
    const scored = byMeaning(ids, vectors, q ?? new Float32Array())
    const shipped = (await searchAll(meaningCtx, g.query, 10)).map((r) => r.block.id)
    runs.push({ graded: g, features: featuresOf(ctx, g, scored, textOf), shipped })
  }
  return runs
}

const { values } = parseArgs({ options: { graded: { type: 'string' }, workspace: { type: 'string' }, out: { type: 'string' } } })
if (values.graded === undefined || values.workspace === undefined) {
  console.error('usage: pnpm cmdf-eval --graded <the marked page> --workspace <the workspace folder it was made from> [--out <folder>]')
  process.exit(1)
}
const graded = readPage(readFileSync(values.graded, 'utf8'))
if (graded.length === 0) {
  console.error(`cmdf-eval: ${values.graded} holds no search ("## <n>. Typed: "<query>"").`)
  process.exit(1)
}
const folder = resolve(values.workspace)
const out = resolve(values.out ?? join(HERE, '../eval-results'))
const scratch = mkdtempSync(join(tmpdir(), 'aleph-cmdf-'))
const db = openDatabase(scratch)
try {
  // The one text a load of the folder reads: its files, joined, as an open builds the index from them.
  loadWorkspace(db, joinFolder(readOrgTexts(folder, [...listWholeFolder(folder).keys()].filter(namedByLayout))).text)
  const runs = await runSearches(db, graded)
  const lines = Object.keys(STRATEGIES).map((name) => score(name, runs))
  mkdirSync(out, { recursive: true })
  writeFileSync(
    join(out, 'cmdf-graded.json'),
    JSON.stringify(
      runs.map((r) => ({ query: r.graded.query, features: r.features })),
      null,
      1,
    ),
  )
  writeFileSync(join(out, 'cmdf-graded.txt'), lines.join('\n') + '\n')
  console.log(lines.join('\n'))
} finally {
  db.close()
  rmSync(scratch, { recursive: true, force: true })
}
