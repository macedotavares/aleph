// "Connect X to Y" (TQ1, docs/plans/trail-queries.md, Tests): what a
// question answers over the trail graph. Hubs and days are never stops in
// the middle; a busy connector costs more than a specific one, and a shared
// tag its size; a field reads its name one way and its inverse the other;
// the hop cap holds; ties go by block id, so a question answers the same
// each time; and each path listed is a way of its own.

import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { readTrailGraph } from './trail-graph.js'
import { findPaths, getTrailAnswer, pairKey } from './trail-search.js'
import { trashBlock } from './trash.js'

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

// Kickoff Aurora's participantes are Carolina and Duarte, both #colega with
// six more; a busy list and a list of just two both mention X and Y; a
// chain of links eight long; two twins mention P and Q; a node under one
// holder is cloned under another; two rows sit under one day.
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
${drawer(LONE)}${CHAIN.map((c, i) => `*** link ${i}${i + 1 < CHAIN.length ? ` to ${ln(CHAIN[i + 1]!)}` : ''}${i === 2 ? ` and back to ${ln(CHAIN[1]!)}` : ''}\n${drawer(c)}`).join('')}*** P node
${drawer(P)}*** Q node
${drawer(Q)}*** twin: ${ln(P, 'P')} ${ln(Q, 'Q')}
${drawer(TWIN_A)}*** twin: ${ln(P, 'P')} ${ln(Q, 'Q')}
${drawer(TWIN_B)}*** first holder
${drawer(HOLDER_1)}**** a kept node
${drawer(KEPT)}*** second holder
${drawer(HOLDER_2)}**** [[id:${KEPT}][a kept node]]
** Library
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
${drawer(PARTICIPANTES, ':TYPE: text\n:INVERSE: Reuniões\n')}*** projecto
${drawer(PROJECTO, ':TYPE: text\n:MULTI: false\n')}** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}`

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-trails-'))
  dirs.push(dir)
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, ORG)
    return fn({ db, requestOrgSync: () => {} })
  } finally {
    db.close()
  }
}

const stopIds = (ctx: Ctx, from: string, to: string) => getTrailAnswer(ctx, from, to).paths.map((p) => p.stops.map((s) => s.block.id))

describe('connect X to Y', () => {
  it('goes through the meeting both are in, before the tag they share, which pays its size', () =>
    withCtx((ctx) => {
      const answer = getTrailAnswer(ctx, CAROL, DUARTE)
      expect(answer.paths[0]!.stops.map((s) => s.block.id)).toEqual([CAROL, MEET, DUARTE])
      expect(answer.paths[0]!.hops).toEqual([
        { kind: 'field', reason: 'Reuniões' },
        { kind: 'field', reason: 'participantes' },
      ])
      const viaTag = answer.paths.find((p) => p.hops.some((h) => h.kind === 'tag'))
      expect(viaTag?.stops.map((s) => s.block.id)).toEqual([CAROL, DUARTE])
      expect(viaTag?.hops).toEqual([{ kind: 'tag', reason: 'both #colega' }])
      expect(viaTag!.cost).toBeGreaterThan(answer.paths[0]!.cost)
    }))

  it('never hops through one tag twice in a row', () =>
    withCtx((ctx) => {
      const paths = getTrailAnswer(ctx, COLEGAS[0]!, COLEGAS[1]!).paths
      expect(paths.map((p) => p.stops.map((s) => s.block.id))).toEqual([[COLEGAS[0], COLEGAS[1]]])
    }))

  it('reads a field by its name one way and "is the … of" the other, with no inverse name', () =>
    withCtx((ctx) => {
      const answer = getTrailAnswer(ctx, AURORA, CAROL)
      expect(answer.paths[0]!.stops.map((s) => s.block.id)).toEqual([AURORA, MEET, CAROL])
      expect(answer.paths[0]!.hops.map((h) => h.reason)).toEqual(['is the projecto of', 'participantes'])
    }))

  it('prefers a specific connector to a busy one, and lists both', () =>
    withCtx((ctx) => {
      expect(stopIds(ctx, X, Y)).toEqual([
        [X, PAIR, Y],
        [X, BUSY, Y],
      ])
      expect(getTrailAnswer(ctx, X, Y).paths[0]!.hops).toEqual([
        { kind: 'link', reason: 'mentioned in' },
        { kind: 'link', reason: 'mentions' },
      ])
    }))

  it('never stops in the middle at an anchor or a day, though a day can be asked about', () =>
    withCtx((ctx) => {
      // Both live under Home, and under one day: neither joins them.
      expect(getTrailAnswer(ctx, LONE, X)).toEqual({ from: LONE, to: X, paths: [], none: 'no-path' })
      expect(getTrailAnswer(ctx, DAY_ROW_1, DAY_ROW_2).none).toBe('no-path')
      const fromDay = getTrailAnswer(ctx, DAY, DAY_ROW_1)
      expect(fromDay.paths[0]!.hops).toEqual([{ kind: 'parent', reason: 'holds' }])
    }))

  it('takes a node placed twice as a clone, and its first place as its parent', () =>
    withCtx((ctx) => {
      const answer = getTrailAnswer(ctx, HOLDER_1, HOLDER_2)
      expect(answer.paths[0]!.stops.map((s) => s.block.id)).toEqual([HOLDER_1, KEPT, HOLDER_2])
      expect(answer.paths[0]!.hops.map((h) => h.reason)).toEqual(['holds', 'also under'])
    }))

  it('stops at six hops, and goes round a cycle without taking it', () =>
    withCtx((ctx) => {
      const six = getTrailAnswer(ctx, CHAIN[0]!, CHAIN[6]!)
      expect(six.paths.map((p) => p.stops.map((s) => s.block.id))).toEqual([CHAIN.slice(0, 7)])
      expect(getTrailAnswer(ctx, CHAIN[0]!, CHAIN[7]!).none).toBe('no-path')
    }))

  it('says when X and Y are one node', () =>
    withCtx((ctx) => {
      expect(getTrailAnswer(ctx, X, X)).toEqual({ from: X, to: X, paths: [], none: 'same' })
    }))

  it('breaks a tie by block id, and answers the same each time', () =>
    withCtx((ctx) => {
      expect(stopIds(ctx, P, Q)).toEqual([
        [P, TWIN_A, Q],
        [P, TWIN_B, Q],
      ])
      expect(getTrailAnswer(ctx, CAROL, DUARTE)).toEqual(getTrailAnswer(ctx, CAROL, DUARTE))
    }))

  it('makes a hop walked lately a little cheaper', () =>
    withCtx((ctx) => {
      const graph = readTrailGraph(ctx)
      const walked = new Set([pairKey(P, TWIN_B), pairKey(TWIN_B, Q)])
      expect(findPaths(graph, P, Q, walked)[0]!.stops).toEqual([P, TWIN_B, Q])
    }))

  it('lists paths that each bring two stops of their own, or all theirs, each stop once', () =>
    withCtx((ctx) => {
      for (const [from, to] of [[CAROL, DUARTE], [X, Y], [AURORA, DUARTE], [P, Q]] as const) {
        const paths = getTrailAnswer(ctx, from, to).paths.map((p) => p.stops.map((s) => s.block.id))
        expect(paths.length).toBeGreaterThan(0)
        for (const p of paths) expect(new Set(p).size).toBe(p.length)
        for (let i = 0; i < paths.length; i++) {
          const mine = paths[i]!.slice(1, -1)
          for (let j = 0; j < i; j++) {
            const theirs = new Set(paths[j]!.slice(1, -1))
            const fresh = mine.filter((x) => !theirs.has(x)).length
            expect(fresh).toBeGreaterThanOrEqual(Math.min(2, mine.length))
          }
        }
      }
    }))

  it('leaves the Trash out', () =>
    withCtx((ctx) => {
      trashBlock(ctx, PAIR)
      expect(stopIds(ctx, X, Y)).toEqual([[X, BUSY, Y]])
    }))

  it('gives each stop its path', () =>
    withCtx((ctx) => {
      const answer = getTrailAnswer(ctx, HOLDER_1, HOLDER_2)
      expect(answer.paths[0]!.stops[1]!.ancestors.map((a) => a.content)).toEqual(['Home', 'first holder'])
    }))
})
