// Cmd+F against your marks (TASKS.md, Search, "By meaning returns results
// unrelated to the query"): each search of the graded page, ranked by the
// app's own text search and by the app's model over the app's documents,
// then by each way of merging the two into one list, and scored on the
// results you marked. On demand only: `pnpm test:cmdf`, with ALEPH_GRADED
// naming the marked page and ALEPH_GRADED_WORKSPACE the workspace it was
// made from (both kept out of the repo: they hold your notes). Writes the
// per-result features to eval-results/ (gitignored).

import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { APP_MODEL, createOnnxEmbedder } from '@aleph/embeddings'
import { flattenOrgLabel } from '@aleph/org'
import { sameWord } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from '../services/context.js'
import { searchAll, searchMatches } from '../services/global-search.js'
import { documentText, listSemanticDocuments } from '../services/semantic-documents.js'

const PAGE = process.env['ALEPH_GRADED']
const WORKSPACE = process.env['ALEPH_GRADED_WORKSPACE']
const HERE = import.meta.dirname
const MODEL_DIR = resolve(HERE, '../../../build/models', APP_MODEL.id)
const OUT = resolve(HERE, '../../../eval-results')

interface Graded {
  query: string
  good: Set<string>
  bad: Set<string>
}

/** The marked page: each search, the results ticked (bad) and left (good). */
function readPage(text: string): Graded[] {
  const out: Graded[] = []
  for (const line of text.split('\n')) {
    const head = /^## \d+\. Typed: "(.*)"$/.exec(line)
    if (head) {
      out.push({ query: head[1]!, good: new Set(), bad: new Set() })
      continue
    }
    const item = /^- \[([xX ]+)\] .*<!-- (\S+) [^>]*-->$/.exec(line)
    if (item && out.length > 0) {
      const last = out[out.length - 1]!
      ;(item[1]!.trim() === '' ? last.good : last.bad).add(item[2]!)
    }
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

describe.skipIf(PAGE === undefined || WORKSPACE === undefined)('Cmd+F against your marks', () => {
  it('scores each way of ranking one list', { timeout: 30 * 60 * 1000 }, async () => {
    const graded = readPage(readFileSync(PAGE!, 'utf8'))
    expect(graded.length).toBeGreaterThan(0)
    const dir = mkdtempSync(join(tmpdir(), 'aleph-cmdf-'))
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, readFileSync(WORKSPACE!, 'utf8'))
      const ctx: Ctx = { db, requestOrgSync: () => {} }

      // The app's documents and the app's model, as the index holds them.
      const docs = listSemanticDocuments(ctx).filter((d) => d.excludedBy.length === 0)
      const embedder = await createOnnxEmbedder(APP_MODEL, MODEL_DIR, { maxTokens: 2048, batchTokens: 8192 })
      const vectors = await embedder.embed(docs.map((d) => documentText(d, 'full')), 'document')
      const textOf = new Map<string, string>()
      for (const row of db.prepare('SELECT id, content, note, kind FROM blocks').all() as Array<{ id: string; content: string; note: string; kind: string | null }>) {
        textOf.set(row.id, `${row.kind === 'code' ? row.content : flattenOrgLabel(row.content)} ${row.note}`)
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
      // The index Cmd+F asks, over the same vectors: the cosine of each block
      // with the query, closest first.
      const ids = docs.map((d) => d.blockId)
      const meaningCtx: Ctx = {
        ...ctx,
        semantic: {
          async search(query, limit) {
            const [qv] = await embedder.embed([query], 'query')
            return ids
              .map((blockId, i) => {
                let score = 0
                const v = vectors[i]!
                for (let k = 0; k < v.length; k++) score += v[k]! * qv![k]!
                return { blockId, score }
              })
              .sort((a, b) => b.score - a.score)
              .slice(0, limit)
          },
          pool(query, limit) {
            return this.search(query, limit)
          },
          status: async () => ({ model: APP_MODEL.id, indexed: ids.length, total: ids.length, indexing: false, error: null }),
          related: async () => [],
          similarity: async () => new Float32Array(),
          changed: () => {},
          saved: () => {},
          reopened: () => {},
          stop: () => {},
        },
      }
      const shipped = new Map<string, string[]>()
      for (const g of graded) shipped.set(g.query, (await searchAll(meaningCtx, g.query, 10)).map((r) => r.block.id))
      const report: Array<{ query: string; features: Features[] }> = []
      type Strategy = (f: Features[], top: number) => string[]
      const runs: Array<{ query: string; graded: Graded; features: Features[] }> = []

      for (const g of graded) {
        const [qv] = await embedder.embed([g.query], 'query')
        const scored = docs.map((d, i) => {
          let s = 0
          const v = vectors[i]!
          for (let k = 0; k < v.length; k++) s += v[k]! * qv![k]!
          return { id: d.blockId, cosine: s }
        }).sort((a, b) => b.cosine - a.cosine)
        const cosineOf = new Map(scored.map((s, i) => [s.id, { cosine: s.cosine, rank: i + 1 }]))
        const matches = searchMatches(ctx, g.query, 12).map((r) => r.block.id)
        const pool = new Set([...matches, ...scored.slice(0, 40).map((s) => s.id), ...g.good, ...g.bad])
        const q = fold(g.query).trim()
        const features: Features[] = [...pool].map((id) => {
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
        report.push({ query: g.query, features })
        runs.push({ query: g.query, graded: g, features })
      }

      const STRATEGIES: Record<string, Strategy> = {
        // What Cmd+F runs: `searchAll`, the one list.
        shipped: (f) => shipped.get(runs.find((r) => r.features === f)!.query)!,
        // Today: Matches' twelve, then By meaning's eight within 0.05 of its best.
        today: (f, top) => {
          const m = f.filter((x) => x.matchRank !== null).sort((a, b) => a.matchRank! - b.matchRank!).map((x) => x.id)
          const best = Math.max(...f.map((x) => x.cosine))
          const s = f.filter((x) => x.cosine >= best - 0.05 && !m.includes(x.id)).sort((a, b) => b.cosine - a.cosine).map((x) => x.id)
          return [...m, ...s.slice(0, 8)].slice(0, top)
        },
        meaningOnly: (f, top) => [...f].sort((a, b) => b.cosine - a.cosine).slice(0, top).map((x) => x.id),
        // Every word held (a plural aside), by meaning; then meaning alone.
        wordsThenMeaning: (f, top) => {
          const held = f.filter((x) => x.words === 1).sort((a, b) => b.cosine - a.cosine)
          const rest = f.filter((x) => x.words < 1).sort((a, b) => b.cosine - a.cosine)
          return [...held, ...rest].slice(0, top).map((x) => x.id)
        },
        // One score: meaning, lifted by the share of the query's words held.
        boost05: (f, top) => [...f].sort((a, b) => b.cosine + 0.05 * b.words - (a.cosine + 0.05 * a.words)).slice(0, top).map((x) => x.id),
        boost10: (f, top) => [...f].sort((a, b) => b.cosine + 0.1 * b.words - (a.cosine + 0.1 * a.words)).slice(0, top).map((x) => x.id),
        boost20: (f, top) => [...f].sort((a, b) => b.cosine + 0.2 * b.words - (a.cosine + 0.2 * a.words)).slice(0, top).map((x) => x.id),
      }

      const lines: string[] = []
      for (const [name, strategy] of Object.entries(STRATEGIES)) {
        let good5 = 0, bad5 = 0, unknown5 = 0, first = 0, firstBad = 0, found = 0, wanted = 0
        for (const r of runs) {
          const list = strategy(r.features, 10)
          const five = list.slice(0, 5)
          good5 += five.filter((id) => r.graded.good.has(id)).length
          bad5 += five.filter((id) => r.graded.bad.has(id)).length
          unknown5 += five.filter((id) => !r.graded.good.has(id) && !r.graded.bad.has(id)).length
          if (r.graded.good.has(list[0] ?? '')) first++
          if (r.graded.bad.has(list[0] ?? '')) firstBad++
          wanted += r.graded.good.size
          found += list.filter((id) => r.graded.good.has(id)).length
        }
        const shown = runs.reduce((n, r) => n + strategy(r.features, 10).length, 0)
        lines.push(`${name.padEnd(18)} shown ${String(shown).padStart(3)}; top 5: ${good5} good, ${bad5} bad, ${unknown5} unmarked; first good ${first}/${runs.length}, bad ${firstBad}; good found in 10: ${found}/${wanted}`)
      }
      mkdirSync(OUT, { recursive: true })
      writeFileSync(join(OUT, 'cmdf-graded.json'), JSON.stringify(report, null, 1))
      writeFileSync(join(OUT, 'cmdf-graded.txt'), lines.join('\n') + '\n')
      console.log(lines.join('\n'))
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
