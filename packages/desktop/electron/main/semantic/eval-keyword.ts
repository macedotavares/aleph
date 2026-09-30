// The keyword half of S1's evaluation: FTS5's BM25 as the index has it,
// and Orama's BM25 over the same documents, each with or without a fold of
// pre- and post-reform Portuguese spelling (docs/plans/s1-semantic-evaluation.md).

import type { Database } from 'better-sqlite3'
import { create, insertMultiple, search, type Tokenizer } from '@orama/orama'

export interface Hit {
  /** Index of the document in the list the engine was built from. */
  index: number
  score: number
}

export interface KeywordEngine {
  name: string
  search(query: string, limit: number): Promise<Hit[]>
}

const SEGMENTER = new Intl.Segmenter('und', { granularity: 'word' })

/** Lower case, accents off: how both engines compare words. */
export function normalizeWord(word: string): string {
  return word.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

/** The words of a text, split by `Intl.Segmenter`, normalised. */
export function words(text: string): string[] {
  const out: string[] = []
  for (const s of SEGMENTER.segment(text)) if (s.isWordLike) out.push(normalizeWord(s.segment))
  return out
}

// Pre-1990 spellings and the form they took after the 1990 agreement, both
// normalised (no accents). European Portuguese keeps "facto" and "contacto".
const REFORM: Record<string, string> = Object.fromEntries(
  [
    ['accao', 'acao'], ['accoes', 'acoes'], ['acta', 'ata'], ['actas', 'atas'], ['acto', 'ato'],
    ['actos', 'atos'], ['adoptar', 'adotar'], ['baptismo', 'batismo'], ['exactidao', 'exatidao'],
    ['fraccao', 'fracao'], ['infraccao', 'infracao'], ['redaccao', 'redacao'], ['activo', 'ativo'], ['activa', 'ativa'],
    ['activos', 'ativos'], ['activas', 'ativas'], ['actividade', 'atividade'],
    ['actividades', 'atividades'], ['actual', 'atual'], ['actuais', 'atuais'],
    ['actualmente', 'atualmente'], ['actualizar', 'atualizar'], ['actualizacao', 'atualizacao'],
    ['adopcao', 'adocao'], ['afectar', 'afetar'], ['afectado', 'afetado'],
    ['arquitecto', 'arquiteto'], ['arquitecta', 'arquiteta'], ['arquitectura', 'arquitetura'],
    ['baptizado', 'batizado'], ['coleccao', 'colecao'], ['colectivo', 'coletivo'],
    ['correccao', 'correcao'], ['correcto', 'correto'], ['correcta', 'correta'],
    ['direccao', 'direcao'], ['director', 'diretor'], ['directora', 'diretora'],
    ['directo', 'direto'], ['directa', 'direta'], ['directamente', 'diretamente'],
    ['efectivo', 'efetivo'], ['efectuar', 'efetuar'], ['electrico', 'eletrico'],
    ['electrica', 'eletrica'], ['electricidade', 'eletricidade'], ['electronico', 'eletronico'],
    ['espectaculo', 'espetaculo'], ['exacto', 'exato'], ['exacta', 'exata'],
    ['exactamente', 'exatamente'], ['excepcao', 'excecao'], ['excepcional', 'excecional'],
    ['factura', 'fatura'], ['facturas', 'faturas'], ['facturacao', 'faturacao'],
    ['inactivo', 'inativo'], ['objectivo', 'objetivo'], ['objectivos', 'objetivos'],
    ['optimo', 'otimo'], ['optima', 'otima'], ['optimizacao', 'otimizacao'],
    ['optimizar', 'otimizar'], ['perspectiva', 'perspetiva'], ['projecto', 'projeto'],
    ['projectos', 'projetos'], ['proteccao', 'protecao'], ['reaccao', 'reacao'],
    ['recepcao', 'rececao'], ['respectivo', 'respetivo'], ['seccao', 'secao'],
    ['seleccao', 'selecao'], ['seleccionar', 'selecionar'], ['sector', 'setor'],
  ],
)

export function foldSpelling(word: string): string {
  return REFORM[word] ?? word
}

function terms(text: string, fold: boolean): string[] {
  const ws = words(text)
  return fold ? ws.map(foldSpelling) : ws
}

/**
 * FTS5 over `texts`, in a temporary table on `db`, with the index's own
 * tokenizer (`unicode61`, accents folded). The query's words are ORed, so
 * BM25 ranks what shares the most, and the rarest, words.
 */
export function fts5Engine(db: Database, texts: readonly string[], fold: boolean): KeywordEngine {
  const table = `eval_fts_${Math.random().toString(36).slice(2, 10)}`
  db.exec(`CREATE VIRTUAL TABLE temp.${table} USING fts5(body)`)
  const insert = db.prepare(`INSERT INTO temp.${table}(rowid, body) VALUES (?, ?)`)
  db.transaction(() => {
    texts.forEach((t, i) => insert.run(i + 1, fold ? terms(t, true).join(' ') : t))
  })()
  const query = db.prepare(
    `SELECT rowid, bm25(${table}) AS score FROM temp.${table} WHERE ${table} MATCH ? ORDER BY score, rowid LIMIT ?`,
  )
  return {
    name: fold ? 'fts5+fold' : 'fts5',
    async search(q, limit) {
      const ws = [...new Set(terms(q, fold))]
      if (ws.length === 0) return []
      const match = ws.map((w) => `"${w.replace(/"/g, '""')}"`).join(' OR ')
      const rows = query.all(match, limit) as Array<{ rowid: number; score: number }>
      // bm25() is lower for a better match.
      return rows.map((r) => ({ index: r.rowid - 1, score: -r.score }))
    },
  }
}

/** Orama's BM25 over `texts`, its words split as `words()` splits them. */
export async function oramaEngine(texts: readonly string[], fold: boolean): Promise<KeywordEngine> {
  const tokenizer: Tokenizer = {
    language: 'multilingual',
    normalizationCache: new Map(),
    tokenize: (raw) => terms(raw, fold),
  }
  const db = create({ schema: { body: 'string' } as const, components: { tokenizer } })
  await insertMultiple(db, texts.map((body, i) => ({ id: String(i), body })))
  return {
    name: fold ? 'orama+fold' : 'orama',
    async search(q, limit) {
      const result = await search(db, { term: q, properties: ['body'], limit, threshold: 1 })
      return result.hits.map((h) => ({ index: Number(h.id), score: h.score }))
    },
  }
}
