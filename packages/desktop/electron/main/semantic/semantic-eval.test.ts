// S1's evaluation (docs/plans/s1-semantic-evaluation.md): each candidate
// model, keyword search two ways, and the two fused, over every document
// variant, scored on the query set. On demand only: `pnpm test:semantic`.
//
// It reads `showoff.org` and `showoff.queries.json` from the repo root (both
// gitignored), or the paths in ALEPH_EVAL_CORPUS and ALEPH_EVAL_QUERIES;
// downloads the models to ~/.cache/aleph-eval on its first run; and writes
// its report to packages/desktop/eval-results/. ALEPH_EVAL_MODELS narrows
// the models (comma-separated keys, e.g. `e5Small,granite97m`).

import { describe, expect, it } from 'vitest'
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream as WebReadableStream } from 'node:stream/web'
import { MODELS, TOKENIZER_FILES, createOnnxEmbedder, type ModelSpec } from '@aleph/embeddings'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from '../services/context.js'
import {
  DOCUMENT_VARIANTS,
  EXCLUSION_RULES,
  documentText,
  listSemanticDocuments,
  type DocumentVariant,
  type ExclusionRule,
  type SemanticDocument,
} from '../services/semantic-documents.js'
import { fts5Engine, oramaEngine, type KeywordEngine } from './eval-keyword.js'
import { fuse, scoreQuery, summarize, type EvalQuery, type QueryScore, type Summary } from './eval-metrics.js'

const RUN = process.env['ALEPH_EVAL'] === '1'
const REPO = resolve(import.meta.dirname, '../../../../..')
const CORPUS = process.env['ALEPH_EVAL_CORPUS'] ?? join(REPO, 'showoff.org')
const QUERIES = process.env['ALEPH_EVAL_QUERIES'] ?? join(REPO, 'showoff.queries.json')
const CACHE = join(homedir(), '.cache', 'aleph-eval')
const OUT = join(REPO, 'packages/desktop/eval-results')
/** The longest text any model reads; e5 stops at 512 on its own. */
const MAX_TOKENS = 4096
/** How deep each ranking goes, before the rules drop documents from it. */
const DEPTH = 600

/** The candidates, and granite-97m unquantized, to see what int8 costs. */
const CANDIDATES: Record<string, ModelSpec> = {
  ...MODELS,
  granite97mFp32: { ...MODELS.granite97m, id: 'granite-embedding-97m-multilingual-r2@fp32', onnxFile: 'onnx/model.onnx' },
}

interface RawEntry { id: string; grade?: number; also?: string[] }
interface RawQuery {
  id: string; query: string; lang: string; category: string
  needs_parent: boolean; needs_fields: boolean
  relevant: RawEntry[]; trap: RawEntry[]
}

async function ensureModel(spec: ModelSpec): Promise<{ dir: string; bytes: number }> {
  const dir = join(CACHE, spec.repo.replace('/', '__'))
  for (const file of [spec.onnxFile, ...TOKENIZER_FILES]) {
    const path = join(dir, file)
    if (existsSync(path)) continue
    mkdirSync(dirname(path), { recursive: true })
    const res = await fetch(`https://huggingface.co/${spec.repo}/resolve/main/${file}`)
    if (!res.ok || res.body === null) throw new Error(`${spec.repo}/${file}: HTTP ${res.status}`)
    await pipeline(Readable.fromWeb(res.body as WebReadableStream), createWriteStream(`${path}.part`))
    renameSync(`${path}.part`, path)
  }
  return { dir, bytes: statSync(join(dir, spec.onnxFile)).size }
}

const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase()
const pct = (x: number) => (100 * x).toFixed(1)
const ms = (x: number) => `${Math.round(x)} ms`

describe.skipIf(!RUN)('semantic search evaluation', () => {
  it('scores every model, engine and variant on the query set', { timeout: 3 * 60 * 60 * 1000 }, async () => {
    // ---- the corpus, as the app loads it -------------------------------
    const tmp = mkdtempSync(join(tmpdir(), 'aleph-eval-'))
    const db = openDatabase(tmp)
    loadWorkspace(db, readFileSync(CORPUS, 'utf8'))
    const ctx: Ctx = { db, requestOrgSync: () => {} }
    const docs: SemanticDocument[] = listSemanticDocuments(ctx, { rows: true })
    const indexOf = new Map(docs.map((d, i) => [d.blockId, i]))
    const texts = new Map<DocumentVariant, string[]>(
      DOCUMENT_VARIANTS.map((v) => [v, docs.map((d) => documentText(d, v))]),
    )
    // The block texts an index would hold, for measuring a model's memory in
    // a process of its own (the packaging spike). Personal content: the
    // folder is gitignored.
    mkdirSync(OUT, { recursive: true })
    writeFileSync(join(OUT, 'block-texts.json'), JSON.stringify(
      docs.filter((d) => d.excludedBy.length === 0).map((d) => documentText(d, 'full')),
    ))

    // ---- the queries, with every copy of an answer ---------------------
    const byText = new Map<string, string[]>()
    for (const d of docs) {
      const key = norm(`${d.heading}\n${d.note}`)
      if (key !== '') byText.set(key, [...(byText.get(key) ?? []), d.blockId])
    }
    const copies = (id: string): string[] => {
      const d = docs[indexOf.get(id) ?? -1]
      return d === undefined ? [id] : byText.get(norm(`${d.heading}\n${d.note}`)) ?? [id]
    }
    const raw = (JSON.parse(readFileSync(QUERIES, 'utf8')) as { queries: RawQuery[] }).queries
    const queries: EvalQuery[] = raw.map((q) => ({
      id: q.id, query: q.query, lang: q.lang, category: q.category,
      needsParent: q.needs_parent, needsFields: q.needs_fields,
      answers: q.relevant.filter((r) => r.grade === 2).map((r) =>
        new Set([r.id, ...(r.also ?? [])].flatMap(copies))),
      traps: new Set(q.trap.flatMap((t) => [t.id, ...(t.also ?? [])])),
    }))
    const answerable = queries.filter((q) => q.answers.length > 0)
    const noAnswer = queries.filter((q) => q.answers.length === 0)
    const missing = answerable.flatMap((q) => q.answers.flatMap((a) => [...a])).filter((id) => !indexOf.has(id))
    expect(missing, 'answers that are no document').toEqual([])

    // ---- which documents a rule set keeps -------------------------------
    type RuleSet = { name: string; drop: ReadonlySet<ExclusionRule> }
    const ruleSets: RuleSet[] = [
      { name: 'all rules', drop: new Set(EXCLUSION_RULES) },
      { name: 'no rules', drop: new Set() },
      ...EXCLUSION_RULES.map((r) => ({ name: `all but ${r}`, drop: new Set(EXCLUSION_RULES.filter((x) => x !== r)) })),
    ]
    const keeps = (rs: RuleSet, i: number) => !docs[i]!.excludedBy.some((r) => rs.drop.has(r))
    const MAIN = ruleSets[0]!
    const ranked = (indices: number[], rs: RuleSet) => indices.filter((i) => keeps(rs, i)).map((i) => docs[i]!.blockId)

    /**
     * Every run. Keyword and meaning runs keep a ranking of document indices
     * per query over every document; a fused run names the two it fuses, and
     * fuses them after the rules have dropped what they drop.
     */
    type Run = {
      mode: string; engine: string; variant: DocumentVariant; lists?: Map<string, number[]>
      parts?: [string, string]; keywordDepth?: number; keywordWeight?: number
    }
    const runs = new Map<string, Run>()
    const rankingFor = (run: Run, q: string, rs: RuleSet): string[] =>
      run.parts === undefined
        ? ranked(run.lists!.get(q)!, rs)
        : fuse([
            rankingFor(runs.get(run.parts[0])!, q, rs).slice(0, 200),
            rankingFor(runs.get(run.parts[1])!, q, rs).slice(0, run.keywordDepth ?? 200),
          ], 60, [1, run.keywordWeight ?? 1])

    // ---- keyword --------------------------------------------------------
    for (const variant of DOCUMENT_VARIANTS) {
      const vt = texts.get(variant)!
      const engines: KeywordEngine[] = [
        fts5Engine(db, vt, false), fts5Engine(db, vt, true),
        await oramaEngine(vt, false), await oramaEngine(vt, true),
      ]
      for (const engine of engines) {
        const lists = new Map<string, number[]>()
        for (const q of queries) lists.set(q.id, (await engine.search(q.query, DEPTH)).map((h) => h.index))
        runs.set(`keyword|${engine.name}|${variant}`, { mode: 'keyword', engine: engine.name, variant, lists })
      }
    }

    // ---- meaning --------------------------------------------------------
    const wanted = process.env['ALEPH_EVAL_MODELS']?.split(',') ?? Object.keys(CANDIDATES)
    const perf: Array<Record<string, string | number>> = []
    const noAnswerRows: string[] = []
    for (const key of wanted) {
      const spec = CANDIDATES[key]
      if (spec === undefined) throw new Error(`unknown model ${key}`)
      const { dir, bytes } = await ensureModel(spec)
      let t = performance.now()
      // A block's subtree can be the whole corpus (the Library's is); past a
      // few thousand tokens, full attention needs tens of gigabytes.
      const embedder = await createOnnxEmbedder(spec, dir, { batchTokens: 8192, maxTokens: MAX_TOKENS })
      const loadMs = performance.now() - t

      // The `full` variant first, timed alone: it's what an index would
      // hold, one block each. The long subtree texts would skew the time.
      const vectors = new Map<string, Float32Array>()
      const embedAll = async (list: string[]) => {
        for (let i = 0; i < list.length; i += 256) {
          const chunk = list.slice(i, i + 256)
          const out = await embedder.embed(chunk, 'document')
          chunk.forEach((text, k) => vectors.set(text, out[k]!))
        }
      }
      const blockTexts = [...new Set(texts.get('full')!)]
      t = performance.now()
      await embedAll(blockTexts)
      const blockMs = performance.now() - t
      const unique = [...new Set(DOCUMENT_VARIANTS.flatMap((v) => texts.get(v)!))].filter((x) => !vectors.has(x))
      t = performance.now()
      await embedAll(unique)
      const embedMs = performance.now() - t
      const qTimes: number[] = []
      const qVectors = new Map<string, Float32Array>()
      for (const q of queries) {
        const t0 = performance.now()
        qVectors.set(q.id, (await embedder.embed([q.query], 'query'))[0]!)
        qTimes.push(performance.now() - t0)
      }
      await embedder.dispose()

      const docsOnce = texts.get('text')!.length
      qTimes.sort((a, b) => a - b)
      // Memory is left to the packaging spike: models run one after another
      // in this process, so its RSS mixes them.
      perf.push({
        model: spec.id, licence: spec.licence, 'ONNX file': `${Math.round(bytes / 1e6)} MB`, load: ms(loadMs),
        blocks: blockTexts.length, 'embed blocks (full)': ms(blockMs), 'per block': `${(blockMs / blockTexts.length).toFixed(1)} ms`,
        'other variants': `${unique.length} texts, ${ms(embedMs)}`,
        'query (median)': ms(qTimes[Math.floor(qTimes.length / 2)]!), documents: docsOnce,
      })

      for (const variant of DOCUMENT_VARIANTS) {
        const dv = texts.get(variant)!.map((tx) => vectors.get(tx)!)
        const lists = new Map<string, number[]>()
        const top1 = new Map<string, number>()
        for (const q of queries) {
          const qv = qVectors.get(q.id)!
          const scored = dv.map((v, i) => {
            let dot = 0
            for (let k = 0; k < v.length; k++) dot += v[k]! * qv[k]!
            return { i, dot }
          }).sort((a, b) => b.dot - a.dot || a.i - b.i)
          lists.set(q.id, scored.slice(0, DEPTH).map((s) => s.i))
          top1.set(q.id, scored.find((x) => keeps(MAIN, x.i))?.dot ?? 0)
        }
        runs.set(`meaning|${spec.id}|${variant}`, { mode: 'meaning', engine: spec.id, variant, lists })
        // The same vectors stored as int8, one scale each: what the index
        // would keep if the loss is small enough (docs/plans/s2-semantic-index.md).
        if (variant === 'full') {
          const q8 = dv.map((v) => {
            let max = 0
            for (let k = 0; k < v.length; k++) max = Math.max(max, Math.abs(v[k]!))
            const scale = max / 127 || 1
            return Float32Array.from(v, (x) => Math.round(x / scale) * scale)
          })
          const lists8 = new Map<string, number[]>()
          for (const q of queries) {
            const qv = qVectors.get(q.id)!
            const scored = q8.map((v, i) => {
              let dot = 0
              for (let k = 0; k < v.length; k++) dot += v[k]! * qv[k]!
              return { i, dot }
            }).sort((a, b) => b.dot - a.dot || a.i - b.i)
            lists8.set(q.id, scored.slice(0, DEPTH).map((x) => x.i))
          }
          runs.set(`meaning|${spec.id} (int8 vectors)|${variant}`, { mode: 'meaning', engine: `${spec.id} (int8 vectors)`, variant, lists: lists8 })
        }
        for (const q of noAnswer) {
          const others = answerable.map((a) => top1.get(a.id)!).sort((a, b) => a - b)
          const s = top1.get(q.id)!
          const below = others.filter((o) => o < s).length
          const top3 = ranked(lists.get(q.id)!, MAIN).slice(0, 3)
          noAnswerRows.push(`| ${spec.id} | ${variant} | ${q.id} | ${s.toFixed(3)} | ${pct(below / others.length)}% | ${top3.some((id) => q.traps.has(id)) ? 'yes' : 'no'} |`)
        }
      }
    }

    // ---- fused ----------------------------------------------------------
    for (const [mKey, m] of [...runs].filter(([, r]) => r.mode === 'meaning')) {
      // FTS5 with the fold, the better keyword engine by a margin. Its list
      // whole or its top 20 (past the first few, an ORed query's matches
      // share little more than common words), at full weight or less.
      for (const depth of [200, 20]) {
        for (const weight of [1, 0.5, 0.25]) {
          const engine = `${m.engine} + fts5+fold${depth === 20 ? '@20' : ''}${weight === 1 ? '' : ` ×${weight}`}`
          runs.set(`hybrid|${engine}|${m.variant}`, {
            mode: 'hybrid', engine, variant: m.variant, parts: [mKey, `keyword|fts5+fold|${m.variant}`],
            keywordDepth: depth, keywordWeight: weight,
          })
        }
      }
    }

    // ---- scores ---------------------------------------------------------
    const groups: Array<[string, (q: EvalQuery) => boolean]> = [
      ['all', () => true],
      ['pt', (q) => q.lang === 'pt'],
      ['en', (q) => q.lang === 'en'],
      ['cross-language', (q) => q.category === 'cross-language'],
      ['needs parent', (q) => q.needsParent],
      ['long content', (q) => q.category === 'long-note'],
      ['short note', (q) => q.category === 'short-note'],
      ['exact term', (q) => q.category === 'exact-term'],
    ]
    const scoresOf = (run: Run, rs: RuleSet): QueryScore[] =>
      answerable.map((q) => scoreQuery(q, rankingFor(run, q.id, rs)))
    const table: Array<{ key: string; mode: string; engine: string; variant: string; all: Summary; by: Record<string, Summary>; per: QueryScore[] }> = []
    for (const [key, r] of runs) {
      const per = scoresOf(r, MAIN)
      const by: Record<string, Summary> = {}
      for (const [g, f] of groups) by[g] = summarize(per.filter((s) => f(answerable.find((q) => q.id === s.id)!)))
      table.push({ key, mode: r.mode, engine: r.engine, variant: r.variant, all: by['all']!, by, per })
    }
    table.sort((a, b) => b.all.mrr - a.all.mrr || b.all.recall10 - a.all.recall10)

    // ---- the rules, one at a time, on the best run of each mode ---------
    const ablation: string[] = []
    for (const mode of ['hybrid', 'meaning', 'keyword']) {
      const best = table.find((r) => r.mode === mode)
      if (best === undefined) continue
      for (const rs of ruleSets) {
        const dropped = docs.filter((_, i) => !keeps(rs, i)).length
        const s = summarize(scoresOf(runs.get(best.key)!, rs))
        ablation.push(`| ${mode}: ${best.engine}, ${best.variant} | ${rs.name} | ${dropped} | ${pct(s.recall5)} | ${pct(s.recall10)} | ${s.mrr.toFixed(3)} | ${pct(s.trap5)} |`)
      }
    }

    // ---- the report -----------------------------------------------------
    const excluded = Object.fromEntries(EXCLUSION_RULES.map((r) => [r, docs.filter((d) => d.excludedBy.includes(r)).length]))
    const line = (r: (typeof table)[number]) =>
      `| ${r.mode} | ${r.engine} | ${r.variant} | ${pct(r.all.recall5)} | ${pct(r.all.recall10)} | ${r.all.mrr.toFixed(3)} | ${pct(r.all.trap5)} | ` +
      groups.slice(1).map(([g]) => r.by[g]!.n === 0 ? '–' : r.by[g]!.mrr.toFixed(2)).join(' | ') + ' |'
    const head = '| mode | engine | variant | R@5 | R@10 | MRR | trap@5 | ' + groups.slice(1).map(([g]) => `MRR ${g}`).join(' | ') + ' |'
    const sep = '|' + ' --- |'.repeat(7 + groups.length - 1)
    const bestOf = (mode: string) => table.filter((r) => r.mode === mode)
    const perQuery = (r: (typeof table)[number]) => r.per.map((s) => {
      const q = answerable.find((x) => x.id === s.id)!
      return `| ${s.id} | ${q.lang} | ${q.category} | ${s.firstHit ?? '–'} | ${pct(s.recall10)} | ${s.trapAbove ? 'yes' : ''} | ${q.query} |`
    })
    const pick = [bestOf('hybrid')[0], bestOf('meaning')[0], bestOf('keyword')[0]].filter((r) => r !== undefined)
    // The best run of each model, alone and fused.
    const models = [...new Set(table.filter((r) => r.mode === 'meaning').map((r) => r.engine))]
    const bestPerModel = models.flatMap((m) => [
      table.find((r) => r.mode === 'meaning' && r.engine === m),
      table.find((r) => r.mode === 'hybrid' && r.engine.startsWith(`${m} + `)),
    ]).filter((r) => r !== undefined)
    // Answers no run can rank, because a rule leaves them out.
    const dropped = answerable.flatMap((q) => q.answers
      .filter((copies) => [...copies].every((id) => !keeps(MAIN, indexOf.get(id)!)))
      .map((copies) => `${q.id}: ${[...copies].map((id) => `${docs[indexOf.get(id)!]!.heading.slice(0, 40)} (${docs[indexOf.get(id)!]!.excludedBy.join(', ')})`).join('; ')}`))
    const report = [
      `# S1 evaluation, ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
      '',
      `Corpus: ${CORPUS.replace(REPO + '/', '')}, ${docs.length} documents (${docs.filter((_, i) => keeps(MAIN, i)).length} after every rule). ` +
        `Queries: ${answerable.length} with answers, ${noAnswer.length} without. Any copy of an answer counts, and so does the row that holds it.`,
      '',
      `Blocks each rule would leave out: ${Object.entries(excluded).map(([r, n]) => `${r} ${n}`).join(', ')}.`,
      '',
      `Answers the rules leave out: ${dropped.length === 0 ? 'none' : dropped.join(' · ')}.`,
      '',
      '## The best run of each model',
      '', head, sep, ...bestPerModel.map((r) => line(r!)),
      '',
      '## Every run, best first (every rule on; the first 80)',
      '', head, sep, ...table.slice(0, 80).map(line),
      '',
      '## Models',
      '', `| ${Object.keys(perf[0] ?? {}).join(' | ')} |`, `|${' --- |'.repeat(Object.keys(perf[0] ?? {}).length)}`,
      ...perf.map((p) => `| ${Object.values(p).join(' | ')} |`),
      '',
      '## The rules, one at a time',
      '', '| run | documents | dropped | R@5 | R@10 | MRR | trap@5 |', '| --- | --- | --- | --- | --- | --- | --- |', ...ablation,
      '',
      '## The query with no answer',
      '', 'Its top cosine against the answered queries\' top cosines: a score above most of them means the model is confidently wrong.',
      '', '| model | variant | query | top cosine | above this share of answered | trap in top 3 |', '| --- | --- | --- | --- | --- | --- |', ...noAnswerRows,
      '',
      ...pick.flatMap((r) => [
        `## Per query: ${r!.mode}, ${r!.engine}, ${r!.variant}`,
        '', '| query | lang | category | first hit | R@10 | trap above | text |', '| --- | --- | --- | --- | --- | --- | --- |', ...perQuery(r!), '',
      ]),
    ].join('\n')
    mkdirSync(OUT, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
    writeFileSync(join(OUT, `semantic-eval-${stamp}.md`), report)
    writeFileSync(join(OUT, `semantic-eval-${stamp}.json`), JSON.stringify({ perf, table: table.map(({ per, ...r }) => ({ ...r, per })) }, null, 1))
    console.log(report.split('\n').slice(0, 40).join('\n'))

    db.close()
    rmSync(tmp, { recursive: true, force: true })
  })
})
