// The org file → SQLite pipeline at size: parse, load, serialize.
//
// Two kinds of check. The round-trip counts always run: a load keeps every
// block, placement and property, and a second load-and-serialize changes
// nothing. The timings are floors that catch a regression (an N+1, a pass
// that went quadratic) without pinning a machine's speed; they run on
// demand, `pnpm test:perf`, since a timed test in the default run only adds
// noise. The matrix is the one sketched in
// `docs/archive/fixes-and-improvements.md` (performance tests), which
// targeted the Rust port.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { parse } from '@aleph/org'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'

const STAMP = '[2026-09-27 Sun 09:00]'
const uuid = (n: number) => `aa000000-0000-4000-a000-${n.toString(16).padStart(12, '0')}`
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

const HEAD = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}`

/** `n` blocks side by side under Home; one in ten tagged, one in ten linked to. */
function flatOrg(n: number): string {
  let out = HEAD
  for (let i = 0; i < n; i++) {
    const tagged = i % 10 === 0
    const linksBack = i % 10 === 5 && i > 5
    const content = linksBack ? `Block ${i} about [[id:${uuid(i - 5)}][Block ${i - 5}]]` : `Block ${i}`
    out += `*** ${content}${tagged ? '  :topic:' : ''}\n`
    if (tagged || i % 10 === 0) out += drawer(uuid(i))
  }
  return out
}

/** `n` blocks in chains ten deep under Home. */
function deepOrg(n: number): string {
  let out = HEAD
  for (let i = 0; i < n; i++) {
    const level = 3 + (i % 10)
    out += `${'*'.repeat(level)} Nested ${i}\n`
  }
  return out
}

/** `n` tagged blocks, each with a property value, and the definition. */
function propertiesOrg(n: number): string {
  const STATUS = 'a1000000-0000-4000-a000-0000000000a1'
  let out = HEAD
  for (let i = 0; i < n; i++) {
    out += `*** Task ${i}  :task:\n${drawer(uuid(i), `:status: ${i % 2 === 0 ? 'open' : 'done'}\n`)}`
  }
  out += `** Properties\n${drawer('00000000-0000-0000-0000-000000000005')}*** status\n${drawer(STATUS, ':TYPE: text\n:MULTI: false\n')}`
  return out
}

function withDb<T>(fn: (db: Database) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-perf-'))
  try {
    const db = openDatabase(dir)
    try {
      return fn(db)
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

interface Counts { blocks: number; placements: number; properties: number }

function counts(db: Database): Counts {
  const n = (sql: string) => (db.prepare(sql).get() as { n: number }).n
  return {
    blocks: n('SELECT COUNT(*) AS n FROM blocks WHERE id NOT IN (SELECT block_id FROM trash)'),
    placements: n('SELECT COUNT(*) AS n FROM placements'),
    properties: n('SELECT COUNT(*) AS n FROM block_property_values'),
  }
}

/** Load, count, serialize; then the same from what was written. */
function roundTrip(org: string): { first: Counts; second: Counts; written: string; rewritten: string } {
  const one = withDb((db) => {
    loadWorkspace(db, org)
    return { counts: counts(db), out: serializeWorkspace(db) }
  })
  const two = withDb((db) => {
    loadWorkspace(db, one.out)
    return { counts: counts(db), out: serializeWorkspace(db) }
  })
  return { first: one.counts, second: two.counts, written: one.out, rewritten: two.out }
}

function time<T>(fn: () => T): { value: T; ms: number } {
  const start = performance.now()
  const value = fn()
  return { value, ms: performance.now() - start }
}

describe('the pipeline keeps everything at size', () => {
  it('1000 flat blocks: the counts survive, and a second pass changes nothing', () => {
    const { first, second, written, rewritten } = roundTrip(flatOrg(1000))
    expect(second).toEqual(first)
    expect(rewritten).toBe(written)
    expect(parse(written).filter(b => b.content.startsWith('Block ')).length).toBe(1000)
  })

  it('500 nested blocks: the counts survive, and a second pass changes nothing', () => {
    const { first, second, written, rewritten } = roundTrip(deepOrg(500))
    expect(second).toEqual(first)
    expect(rewritten).toBe(written)
    expect(parse(written).filter(b => b.content.startsWith('Nested ')).length).toBe(500)
  })

  it('1000 tagged blocks with a value each keep every value', () => {
    const { first, second } = roundTrip(propertiesOrg(1000))
    expect(first.properties).toBe(1000)
    expect(second).toEqual(first)
  })
})

describe.skipIf(!process.env['ALEPH_PERF'])('the pipeline is fast enough (pnpm test:perf)', () => {
  const report = (label: string, ms: number) => console.log(`${label}: ${ms.toFixed(0)}ms`)

  it.each([
    ['parse 1000 flat blocks', () => flatOrg(1000), 500],
    ['parse 5000 flat blocks', () => flatOrg(5000), 2000],
    ['parse 1000 nested blocks', () => deepOrg(1000), 500],
  ] as const)('%s', (label, make, budget) => {
    const org = make()
    const { value, ms } = time(() => parse(org))
    report(label, ms)
    expect(value.length).toBeGreaterThan(0)
    expect(ms).toBeLessThan(budget)
  })

  it.each([
    ['load 1000 blocks', 1000, 10_000],
    ['load 5000 blocks', 5000, 60_000],
  ] as const)('%s', (label, n, budget) => {
    const org = flatOrg(n)
    const ms = withDb((db) => time(() => loadWorkspace(db, org)).ms)
    report(label, ms)
    expect(ms).toBeLessThan(budget)
  }, 120_000)

  it('serialize 1000 blocks', () => {
    const org = flatOrg(1000)
    const ms = withDb((db) => {
      loadWorkspace(db, org)
      return time(() => serializeWorkspace(db)).ms
    })
    report('serialize 1000 blocks', ms)
    expect(ms).toBeLessThan(2000)
  })
})
