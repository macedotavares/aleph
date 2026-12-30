// "Connect X to Y" (TQ1, docs/plans/trail-queries.md, Tests): what a
// question answers over the trail graph. Hubs and days are never stops in
// the middle; a busy connector costs more than a specific one; a shared tag,
// a fixed field's value and a stop shared past the cap join nothing; a field
// reads its name one way and its inverse the other;
// the hop cap holds; ties go by block id, so a question answers the same
// each time; and each path listed is a way of its own. A dismissed path
// (TQ3) leaves the answer with its near-copies, the others staying as they
// were and the next way taking its place. Connect…'s picker offers what a
// question from X reaches, with no structure, and searches only that.
// Meaning hops (TQ2)
// join blocks close in meaning that nothing ties yet, from a semantic index
// faked here over a few vectors.

import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { scorePairs } from '../semantic/related-vector.js'
import type { Ctx } from './context.js'
import type { SemanticIndex } from './semantic-search.js'
import { getTrailAnswer } from './trail-answer.js'
import { readTrailGraph } from './trail-graph.js'
import { addMeaningHops, meaningPairs } from './trail-meaning.js'
import { connectCandidates } from './trail-candidates.js'
import { cheapestPath, findPaths, nearest, pairKey, reachable } from './trail-search.js'
import { trashBlock } from './trash.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-10-19 Mon 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `tq000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const ln = (target: string, label = 'it') => `[[id:${target}][${label}]]`

const AURORA = id(1)
const MEET = id(2)
const CAROL = id(3)
const DUARTE = id(4)
const COLEGAS = [id(5), id(6), id(7), id(8), id(9), id(10)]
const X = id(11)
const Y = id(12)
const BUSY = id(13)
const PAIR = id(14)
const OTHERS = [id(15), id(16), id(17), id(18), id(19), id(20), id(21), id(22)]
const LONE = id(23)
const CHAIN = [id(30), id(31), id(32), id(33), id(34), id(35), id(36), id(37)]
const P = id(40)
const Q = id(41)
const TWIN_A = id(42)
const TWIN_B = id(43)
const HOLDER_1 = id(50)
const HOLDER_2 = id(51)
const KEPT = id(52)
const DAY = id(60)
const DAY_ROW_1 = id(61)
const DAY_ROW_2 = id(62)
const PARTICIPANTES = id(70)
const PROJECTO = id(71)
const SEA = id(80)
const FISH_A = id(81)
const FISH_A2 = id(82)
const KITCHEN = id(83)
const FISH_B = id(84)
const PANTRY = id(85)
const FISH_C = id(86)
const BOOK = id(87)
const SOUP_A = id(88)
const SHELF = id(89)
const SOUP_B = id(90)
const SOUPS = id(91)
const BOOK_1 = id(92)
const BOOK_2 = id(93)
const LIDO = id(94)
const LEITURA = id(95)
const ACME = id(96)
const EMPRESA = id(97)
const FAN_FROM = id(63)
const FAN_TO = id(64)
const FAN = [id(53), id(54), id(55), id(56), id(57), id(58)]
const NEAR_FROM = id(44)
const NEAR_MID = id(45)
const NEAR_A = id(46)
const NEAR_B = id(47)
const NEAR_TO = id(48)
const DASH = id(98)
const RUI = id(99)
const WEEKLY = [id(25), id(26), id(27), id(28)]
const STAFF = Array.from({ length: 21 }, (_, i) => `tq000000-0000-4000-a000-0000000001${String(i).padStart(2, '0')}`)

// Kickoff Aurora's participantes are Carolina and Duarte, both #colega with
// six more; a busy list and a list of just two both mention X and Y; a
// chain of links eight long; two twins mention P and Q; a node under one
// holder is cloned under another; two rows sit under one day. Two fish
// recipes under two lists nothing joins, a third far from both; two soups
// under two others, which a third list mentions. Six rows each mention
// two nodes, more ways than an answer lists; a row mentions a node and two
// others, each mentioning a fourth: one way and its near-copy.
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** App Aurora
${drawer(AURORA)}*** Kickoff Aurora  :reunião:
${drawer(MEET, `:projecto: ${ln(AURORA, 'App Aurora')}\n:participantes: ${ln(CAROL, 'Carolina Pires')}\n:participantes+: ${ln(DUARTE, 'Duarte Vaz')}\n`)}**** what was agreed on the kickoff
${drawer(id(24))}*** Carolina Pires  :colega:
${drawer(CAROL)}*** Duarte Vaz  :colega:
${drawer(DUARTE)}${COLEGAS.map((c, i) => `*** colleague ${i}  :colega:\n${drawer(c)}`).join('')}*** X node
${drawer(X)}*** Y node
${drawer(Y)}*** everyone: ${[X, Y, ...OTHERS].map((o) => ln(o)).join(' ')}
${drawer(BUSY)}*** just ${ln(X, 'X')} and ${ln(Y, 'Y')}
${drawer(PAIR)}${OTHERS.map((o, i) => `*** other ${i}\n${drawer(o)}`).join('')}*** a lonely row
${drawer(LONE)}${CHAIN.map((c, i) => `*** link ${i}${i + 1 < CHAIN.length ? ` to ${ln(present(CHAIN[i + 1]))}` : ''}${i === 2 ? ` and back to ${ln(present(CHAIN[1]))}` : ''}\n${drawer(c)}`).join('')}*** P node
${drawer(P)}*** Q node
${drawer(Q)}*** twin: ${ln(P, 'P')} ${ln(Q, 'Q')}
${drawer(TWIN_A)}*** twin: ${ln(P, 'P')} ${ln(Q, 'Q')}
${drawer(TWIN_B)}*** first holder
${drawer(HOLDER_1)}**** a kept node
${drawer(KEPT)}*** second holder
${drawer(HOLDER_2)}**** [[id:${KEPT}][a kept node]]
*** notes from the sea
${drawer(SEA)}**** grilled sea bream with lemon
${drawer(FISH_A)}**** grilled sea bream with fennel
${drawer(FISH_A2)}*** kitchen notes
${drawer(KITCHEN)}**** baked sea bass with herbs
${drawer(FISH_B)}*** pantry notes
${drawer(PANTRY)}**** a jar of pickled onions
${drawer(FISH_C)}*** a book of soups
${drawer(BOOK)}**** a green pea soup with mint
${drawer(SOUP_A)}*** a shelf of soups
${drawer(SHELF)}**** a pea and mint soup, cold
${drawer(SOUP_B)}*** soups: ${ln(SOUP_A)} and ${ln(SOUP_B)}
${drawer(SOUPS)}*** a book read
${drawer(BOOK_1, `:leitura: ${ln(LIDO, 'lido')}\n`)}*** another book read
${drawer(BOOK_2, `:leitura: ${ln(LIDO, 'lido')}\n`)}*** lido
${drawer(LIDO)}*** Acme
${drawer(ACME)}*** fan from
${drawer(FAN_FROM)}*** fan to
${drawer(FAN_TO)}${FAN.map((f, i) => `*** both ${i}: ${ln(FAN_FROM)} ${ln(FAN_TO)}\n${drawer(f)}`).join('')}*** near from
${drawer(NEAR_FROM)}*** near to
${drawer(NEAR_TO)}*** the middle: ${ln(NEAR_FROM)} ${ln(NEAR_A)} ${ln(NEAR_B)}
${drawer(NEAR_MID)}*** way a: ${ln(NEAR_TO)}
${drawer(NEAR_A)}*** way b: ${ln(NEAR_TO)}
${drawer(NEAR_B)}${STAFF.map((p, i) => `*** someone at Acme ${i}\n${drawer(p, `:empresa: ${ln(ACME, 'Acme')}\n`)}`).join('')}*** Dashboard de frota Norteline
${drawer(DASH)}*** Rui Vaz
${drawer(RUI)}${WEEKLY.map((w, i) => `*** Weekly Norteline (${i + 1} Feb) on ${ln(DASH, 'Dashboard de frota Norteline')}  :reunião:\n${drawer(w, `:participantes: ${ln(RUI, 'Rui Vaz')}\n`)}`).join('')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}*** 2026
**** 2026-10 October
***** 2026-10-19 Monday
${drawer(DAY)}****** a row of the day
${drawer(DAY_ROW_1)}****** another row of the day
${drawer(DAY_ROW_2)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** colega
*** reunião
** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** participantes
${drawer(PARTICIPANTES, ':TYPE: free\n:INVERSE: Reuniões\n')}*** projecto
${drawer(PROJECTO, ':TYPE: free\n:MULTI: false\n')}*** leitura
${drawer(LEITURA, ':TYPE: free\n:MULTI: false\n:VALUES: fixed\n')}*** empresa
${drawer(EMPRESA, ':TYPE: free\n')}** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}`

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

async function withCtx<T>(fn: (ctx: Ctx) => Promise<T>, semantic?: SemanticIndex): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-trails-'))
  dirs.push(dir)
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, ORG)
    return await fn(semantic === undefined ? { db, requestOrgSync: () => {} } : { db, requestOrgSync: () => {}, semantic })
  } finally {
    db.close()
  }
}

const stopIds = async (ctx: Ctx, from: string, to: string) => (await getTrailAnswer(ctx, from, to)).paths.map((p) => p.stops)

describe('connect X to Y', () => {
  it('goes through the meeting both are in, and never through the tag they share', () =>
    withCtx(async (ctx) => {
      const answer = await getTrailAnswer(ctx, CAROL, DUARTE)
      expect(answer.paths.map((p) => p.stops)).toEqual([[CAROL, MEET, DUARTE]])
      expect(present(answer.paths[0]).hops).toEqual([
        { kind: 'field', reason: 'Reuniões' },
        { kind: 'field', reason: 'participantes' },
      ])
    }))

  it('joins nothing by a tag two blocks share', () =>
    withCtx(async (ctx) => {
      expect((await getTrailAnswer(ctx, present(COLEGAS[0]), present(COLEGAS[1]))).none).toBe('no-path')
    }))

  it('joins nothing by a value of a field with fixed values', () =>
    withCtx(async (ctx) => {
      expect((await getTrailAnswer(ctx, BOOK_1, BOOK_2)).none).toBe('no-path')
      expect(readTrailGraph(ctx).edges.get(BOOK_1)?.map((e) => e.kind)).toEqual(['parent'])
    }))

  it('passes no path through a stop along a relation it has with more than twenty blocks, but starts from one', () =>
    withCtx(async (ctx) => {
      // Acme is the empresa of 21: two of them share nothing through it.
      expect((await getTrailAnswer(ctx, present(STAFF[0]), present(STAFF[1]))).none).toBe('no-path')
      expect(await stopIds(ctx, ACME, present(STAFF[3]))).toEqual([[ACME, STAFF[3]]])
      expect(await stopIds(ctx, present(STAFF[3]), ACME)).toEqual([[STAFF[3], ACME]])
    }))

  it('reads a field by its name one way and "is the … of" the other, with no inverse name', () =>
    withCtx(async (ctx) => {
      const answer = await getTrailAnswer(ctx, AURORA, CAROL)
      expect(present(answer.paths[0]).stops).toEqual([AURORA, MEET, CAROL])
      expect(present(answer.paths[0]).hops.map((h) => h.reason)).toEqual(['is the projecto of', 'participantes'])
    }))

  it('prefers a specific connector to a busy one, and lists both', () =>
    withCtx(async (ctx) => {
      expect(await stopIds(ctx, X, Y)).toEqual([
        [X, PAIR, Y],
        [X, BUSY, Y],
      ])
      expect(present((await getTrailAnswer(ctx, X, Y)).paths[0]).hops).toEqual([
        { kind: 'link', reason: 'mentioned in' },
        { kind: 'link', reason: 'mentions' },
      ])
    }))

  it('never stops in the middle at an anchor or a day, though a day can be asked about', () =>
    withCtx(async (ctx) => {
      // Both live under Home, and under one day: neither joins them.
      expect(await getTrailAnswer(ctx, LONE, X)).toEqual({ from: LONE, to: X, paths: [], none: 'no-path' })
      expect((await getTrailAnswer(ctx, DAY_ROW_1, DAY_ROW_2)).none).toBe('no-path')
      const fromDay = await getTrailAnswer(ctx, DAY, DAY_ROW_1)
      expect(present(fromDay.paths[0]).hops).toEqual([{ kind: 'parent', reason: 'holds' }])
    }))

  it('takes a node placed twice as a clone, and its first place as its parent', () =>
    withCtx(async (ctx) => {
      const answer = await getTrailAnswer(ctx, HOLDER_1, HOLDER_2)
      expect(present(answer.paths[0]).stops).toEqual([HOLDER_1, KEPT, HOLDER_2])
      expect(present(answer.paths[0]).hops.map((h) => h.reason)).toEqual(['holds', 'also under'])
    }))

  it('stops at six hops, and goes round a cycle without taking it', () =>
    withCtx(async (ctx) => {
      const six = await getTrailAnswer(ctx, present(CHAIN[0]), present(CHAIN[6]))
      expect(six.paths.map((p) => p.stops)).toEqual([CHAIN.slice(0, 7)])
      expect((await getTrailAnswer(ctx, present(CHAIN[0]), present(CHAIN[7]))).none).toBe('no-path')
    }))

  it('says when X and Y are one node', () =>
    withCtx(async (ctx) => {
      expect(await getTrailAnswer(ctx, X, X)).toEqual({ from: X, to: X, paths: [], none: 'same' })
    }))

  it('breaks a tie by block id, and answers the same each time', () =>
    withCtx(async (ctx) => {
      expect(await stopIds(ctx, P, Q)).toEqual([
        [P, TWIN_A, Q],
        [P, TWIN_B, Q],
      ])
      expect(await getTrailAnswer(ctx, CAROL, DUARTE)).toEqual(await getTrailAnswer(ctx, CAROL, DUARTE))
    }))

  it('makes a hop walked lately a little cheaper', () =>
    withCtx(async (ctx) => {
      const graph = readTrailGraph(ctx)
      const walked = new Set([pairKey(P, TWIN_B), pairKey(TWIN_B, Q)])
      expect(present(findPaths(graph, P, Q, { walked })[0]).stops).toEqual([P, TWIN_B, Q])
    }))

  it('lists paths that each bring two stops of their own, or all theirs, each stop once', () =>
    withCtx(async (ctx) => {
      for (const [from, to] of [[CAROL, DUARTE], [X, Y], [AURORA, DUARTE], [P, Q]] as const) {
        const paths = (await getTrailAnswer(ctx, from, to)).paths.map((p) => p.stops)
        expect(paths.length).toBeGreaterThan(0)
        for (const p of paths) expect(new Set(p).size).toBe(p.length)
        for (let i = 0; i < paths.length; i++) {
          const mine = present(paths[i]).slice(1, -1)
          for (let j = 0; j < i; j++) {
            const theirs = new Set(present(paths[j]).slice(1, -1))
            const fresh = mine.filter((x) => !theirs.has(x)).length
            expect(fresh).toBeGreaterThanOrEqual(Math.min(2, mine.length))
          }
        }
      }
    }))

  // Your answer of 2026-11-14: the four paths from Duarte Vaz to the
  // dashboard differ only by which weekly meeting they pass, each a
  // #reunião with him among its participantes and a link to the dashboard
  // (Rui here, apart from the rest of the fixture): one way, the cheapest
  // shown, the others listed under it.
  it('folds paths whose new stops stand in the same place: the same tags, neighbours and kinds of link', () =>
    withCtx(async (ctx) => {
      const answer = await getTrailAnswer(ctx, RUI, DASH)
      const weekly = answer.paths.filter((p) => WEEKLY.includes(present(p.stops[1])))
      expect(weekly).toHaveLength(1)
      const [head] = weekly
      expect(present(head).alike?.map((a) => a.stops[1]).sort()).toEqual(WEEKLY.filter((w) => w !== present(head).stops[1]).sort())
      for (const a of present(head).alike ?? []) {
        expect(a.stops).toEqual([RUI, a.stops[1], DASH])
        expect(a.cost).toBeGreaterThanOrEqual(present(head).cost)
        expect(a.rows.length).toBe(present(head).rows.length)
      }
    }))

  it('leaves a dismissed path out, the others as they were, the next way in its place', () =>
    withCtx(async (ctx) => {
      const ids = async (dismissed: string[][]) =>
        (await getTrailAnswer(ctx, FAN_FROM, FAN_TO, null, dismissed)).paths.map((p) => p.stops)
      const way = (f: string) => [FAN_FROM, f, FAN_TO]
      expect(await ids([])).toEqual(FAN.slice(0, 5).map(way))
      expect(await ids([way(present(FAN[1]))])).toEqual([present(FAN[0]), ...FAN.slice(2)].map(way))
      expect(await ids([way(present(FAN[1])), way(present(FAN[4]))])).toEqual([present(FAN[0]), present(FAN[2]), present(FAN[3]), present(FAN[5])].map(way))
    }))

  it('leaves a near-copy of a dismissed path out, and says when no other way is left', () =>
    withCtx(async (ctx) => {
      const byA = [NEAR_FROM, NEAR_MID, NEAR_A, NEAR_TO]
      // The way through b swaps one stop of the way through a: the same way.
      expect(await stopIds(ctx, NEAR_FROM, NEAR_TO)).toEqual([byA])
      const after = await getTrailAnswer(ctx, NEAR_FROM, NEAR_TO, null, [byA])
      expect(after).toEqual({ from: NEAR_FROM, to: NEAR_TO, paths: [], none: 'no-other' })
      const both = await getTrailAnswer(ctx, X, Y, null, [[X, PAIR, Y], [X, BUSY, Y]])
      expect(both.none).toBe('no-other')
      // With nothing dismissed, nothing joining them reads as before.
      expect((await getTrailAnswer(ctx, LONE, X, null, [])).none).toBe('no-path')
    }))

  it('leaves the Trash out, and the rows a trashed block takes with it', () =>
    withCtx(async (ctx) => {
      trashBlock(ctx, PAIR)
      expect(await stopIds(ctx, X, Y)).toEqual([[X, BUSY, Y]])
      // The book's soup is under it alone: it goes with the book, though the
      // Trash names the book alone, and the list that mentions it joins it no more.
      trashBlock(ctx, BOOK)
      const graph = readTrailGraph(ctx)
      expect(graph.degree.has(SOUP_A)).toBe(false)
      expect((graph.edges.get(SOUPS) ?? []).map((e) => e.to)).not.toContain(SOUP_A)
    }))

  it('gives each path its rows as Keep writes them, the first "from"', () =>
    withCtx(async (ctx) => {
      const answer = await getTrailAnswer(ctx, CAROL, DUARTE)
      expect(present(answer.paths[0]).rows).toEqual([
        `from → [[id:${CAROL}][Carolina Pires]]`,
        `Reuniões → [[id:${MEET}][Kickoff Aurora]]`,
        `participantes → [[id:${DUARTE}][Duarte Vaz]]`,
      ])
    }))
})

// The fish and the soups are close in meaning, the jar far from both, and
// the sea's list as close as its rows; every other block has no vector, so
// no meaning hop.
const unit = (...xs: number[]) => {
  const n = Math.hypot(...xs)
  return Float32Array.from(xs.map((x) => x / n))
}
const VECTORS = new Map<string, Float32Array>([
  [SEA, unit(1, 0, 0)],
  [FISH_A, unit(1, 0, 0)],
  [FISH_A2, unit(1, 0, 0)],
  [FISH_B, unit(0.95, Math.sqrt(1 - 0.95 ** 2), 0)],
  [FISH_C, unit(0.5, -Math.sqrt(0.75), 0)],
  [SOUP_A, unit(0, 0, 1)],
  [SOUP_B, unit(0, 0.1, Math.sqrt(1 - 0.01))],
])

function fakeIndex(status: { indexing: boolean } = { indexing: false }): SemanticIndex {
  return {
    search: async () => [],
    pool: async () => [],
    related: async () => [],
    similarity: async (rows, cols, decay) => scorePairs((id) => VECTORS.get(id), rows, cols, decay),
    status: async () => ({ model: 'fake', indexed: VECTORS.size, total: VECTORS.size, indexing: status.indexing, error: null }),
    changed: () => {},
    saved: () => {},
    reopened: () => {},
    stop: () => {},
  }
}

describe('meaning hops (TQ2)', () => {
  it('joins two blocks nothing you wrote joins, and shows the best path alone, marked', () =>
    withCtx(async (ctx) => {
      const answer = await getTrailAnswer(ctx, FISH_A, FISH_B)
      expect(answer.noExplicit).toBe(true)
      expect(answer.paths.map((p) => p.stops)).toEqual([[FISH_A, FISH_B]])
      const hop = present(present(answer.paths[0]).hops[0])
      expect(hop.kind).toBe('meaning')
      expect(hop.reason).toBe('close in meaning')
      expect(hop.score).toBeCloseTo(0.95, 5)
      // 1.5 + 2.67 × (1 − 0.95), with no stop in the middle.
      expect(present(answer.paths[0]).cost).toBeCloseTo(1.6335, 5)
    }, fakeIndex()))

  it('lists a meaning path beside the explicit one, with no mark, when what you wrote joins them', () =>
    withCtx(async (ctx) => {
      const answer = await getTrailAnswer(ctx, SOUP_A, SOUP_B)
      expect(answer.noExplicit).toBeUndefined()
      expect(answer.paths.map((p) => p.stops)).toEqual([
        [SOUP_A, SOUP_B],
        [SOUP_A, SOUPS, SOUP_B],
      ])
      expect(present(answer.paths[1]).hops.map((h) => h.kind)).toEqual(['link', 'link'])
    }, fakeIndex()))

  it('never joins blocks already tied: a row and its parent, two siblings', () =>
    withCtx(async (ctx) => {
      const graph = readTrailGraph(ctx)
      await addMeaningHops(ctx, graph, FISH_A, FISH_B)
      expect(graph.meaning.get(FISH_B)?.map((e) => e.to)).toEqual([SEA, FISH_A, FISH_A2])
      // The sea's list, its two rows: as close as they are, no hop joins them.
      const tied = readTrailGraph(ctx)
      await addMeaningHops(ctx, tied, FISH_A, FISH_A2)
      expect(tied.meaning.size).toBe(0)
      const answer = await getTrailAnswer(ctx, FISH_A, FISH_A2)
      expect(present(answer.paths[0]).hops).toEqual([{ kind: 'parent', reason: 'under' }, { kind: 'parent', reason: 'holds' }])
      expect(answer.paths.every((p) => p.hops.every((h) => h.kind !== 'meaning'))).toBe(true)
    }, fakeIndex()))

  it('takes no hop below the threshold', () =>
    withCtx(async (ctx) => {
      expect(await getTrailAnswer(ctx, FISH_C, FISH_A)).toEqual({ from: FISH_C, to: FISH_A, paths: [], none: 'no-path' })
    }, fakeIndex()))

  it('keeps each block to its best few on the other side', () =>
    withCtx(async (ctx) => {
      const graph = readTrailGraph(ctx)
      const left = [FISH_A]
      const right = [FISH_B, SOUP_A, SOUP_B]
      const scores = Float32Array.from([0.95, 0.93, 0.91])
      expect(meaningPairs(graph, left, right, scores, { threshold: 0.9, perBlock: 2 }).map((p) => p.b)).toEqual([FISH_B, SOUP_A, FISH_A])
      expect(meaningPairs(graph, left, right, scores, { threshold: 0.9, perBlock: 1 }).map((p) => [p.a, p.b])).toEqual([
        [FISH_A, FISH_B],
        [SOUP_A, FISH_A],
        [SOUP_B, FISH_A],
      ])
    }))

  it('finds a side through what you wrote, never through a closed block', () =>
    withCtx(async (ctx) => {
      const graph = readTrailGraph(ctx)
      expect(nearest(graph, FISH_A, 10)).toEqual([FISH_A, SEA, FISH_A2])
      expect(nearest(graph, FISH_A, 2)).toEqual([FISH_A, SEA])
      expect(nearest(graph, FISH_A, 10, (b) => b !== SEA)).toEqual([FISH_A, FISH_A2])
    }))

  it('can leave the meaning hops out of a search', () =>
    withCtx(async (ctx) => {
      const graph = readTrailGraph(ctx)
      await addMeaningHops(ctx, graph, FISH_A, FISH_B)
      expect(cheapestPath(graph, FISH_A, FISH_B)?.stops).toEqual([FISH_A, FISH_B])
      expect(cheapestPath(graph, FISH_A, FISH_B, { meaning: false })).toBeNull()
    }, fakeIndex()))

  it('says while the index builds, and answers with what you wrote alone without one', async () => {
    expect((await withCtx((ctx) => getTrailAnswer(ctx, FISH_A, FISH_B), fakeIndex({ indexing: true }))).indexing).toBe(true)
    expect(await withCtx((ctx) => getTrailAnswer(ctx, FISH_A, FISH_B))).toEqual({ from: FISH_A, to: FISH_B, paths: [], none: 'no-path' })
  })

  it('answers the same each time', () =>
    withCtx(async (ctx) => {
      expect(await getTrailAnswer(ctx, SOUP_A, SOUP_B)).toEqual(await getTrailAnswer(ctx, SOUP_A, SOUP_B))
    }, fakeIndex()))
})

describe("Connect…'s picker: what a question reaches", () => {
  it('reaches what the search finds a path to, and nothing else', () =>
    withCtx(async (ctx) => {
      const graph = readTrailGraph(ctx)
      const all = ctx.db.prepare('SELECT id FROM blocks').pluck().all() as string[]
      for (const from of [CAROL, X, P, LONE, DAY_ROW_1, FAN_FROM, NEAR_FROM, present(CHAIN[0]), ACME]) {
        const reach = reachable(graph, from)
        const others = all.filter((to) => to !== from)
        expect(others.map((to) => [from, to, reach.has(to)])).toEqual(others.map((to) => [from, to, cheapestPath(graph, from, to) !== null]))
      }
    }))

  it('offers what X reaches, with no structure, and searches only that', () =>
    withCtx(async (ctx) => {
      const ids = async (from: string, query: string) => (await connectCandidates(ctx, from, query, 10)).map((r) => r.block.id)
      expect(new Set(await ids(CAROL, ''))).toEqual(new Set([MEET, id(24), AURORA, DUARTE]))
      // The colleagues share a tag with Carolina, which joins nothing.
      expect(await ids(CAROL, 'colleague')).toEqual([])
      expect((await ids(CAROL, 'Duarte'))[0]).toBe(DUARTE)
      // A row under a day reaches its day alone, and a day is structure.
      expect(await ids(DAY_ROW_1, '')).toEqual([])
      expect(await ids(LONE, 'other')).toEqual([])
    }))

  it('leaves out what X holds one place down, and keeps its parent and what lies deeper', () =>
    withCtx(async (ctx) => {
      const ids = async (from: string) => new Set((await connectCandidates(ctx, from, '', 10)).map((r) => r.block.id))
      // The meeting's own row is one "holds" away; its fields' ends stay.
      expect(await ids(MEET)).toEqual(new Set([AURORA, CAROL, DUARTE]))
      // The kept node's first place and its place as a pill row under the
      // second holder; each holder still reaches the other through it.
      expect(await ids(HOLDER_1)).toEqual(new Set([HOLDER_2]))
      expect(await ids(HOLDER_2)).toEqual(new Set([HOLDER_1]))
      // From the kept node, both holders it stands under stay offered.
      expect(await ids(KEPT)).toEqual(new Set([HOLDER_1, HOLDER_2]))
      // A list holds its recipes and reaches nothing else.
      expect(await ids(SEA)).toEqual(new Set())
      // Its recipe reaches the list it's under and the recipe beside it.
      expect(await ids(FISH_A)).toEqual(new Set([SEA, FISH_A2]))
    }))

  it('keeps the meaning search to what X reaches', () => {
    let asked: readonly string[] | undefined
    const semantic: SemanticIndex = {
      ...fakeIndex(),
      // A colleague out of reach, beside a block in reach.
      search: async (_query, _limit, within) => {
        asked = within
        return [{ blockId: present(COLEGAS[0]), score: 0.95 }, { blockId: AURORA, score: 0.9 }]
      },
    }
    return withCtx(async (ctx) => {
      expect((await connectCandidates(ctx, CAROL, 'the app', 10)).map((r) => r.block.id)).toEqual([AURORA])
      expect(new Set(asked)).toEqual(new Set([MEET, id(24), AURORA, DUARTE]))
    }, semantic)
  })
})
