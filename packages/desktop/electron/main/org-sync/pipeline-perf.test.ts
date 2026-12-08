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
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { parse } from '@aleph/org'
import { openDatabase } from '../db/index.js'
import { TEMPLATE_KIND } from '@aleph/org'
import { hostTimeZone, present } from '@aleph/shared'
import { deleteTag } from '../services/tag-edits.js'
import { createBlock, updateBlock } from '../services/block-edits.js'
import { addTagProperty } from '../services/tag-schema.js'
import { ensureTagContainer } from '../services/tag-blocks.js'
import { getBlockProperties } from '../services/block-properties.js'
import type { Ctx } from '../services/context.js'
import { setTagExtends } from '../services/tag-extends.js'
import { openWorkspaceIndex } from '../open-workspace.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'
import { saveFolder, writeFolderText } from './test-support.js'
import { OrgWriter } from './org-writer.js'
import { listSemanticDocuments } from '../services/semantic-documents.js'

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
  out += `** Properties\n${drawer('00000000-0000-0000-0000-000000000005')}*** status\n${drawer(STATUS, ':TYPE: free\n:MULTI: false\n')}`
  return out
}

/**
 * `n` blocks as a tagged workspace has them: twenty tags with fields, four
 * blocks in ten tagged `t0`, three `t1`, two one of the other eighteen, one
 * untagged, and a value on every third tagged block. Every tagged block is
 * filed in the Library, so the Library holds most of them side by side.
 */
function taggedOrg(n: number): string {
  const TAGS = 20
  const out: string[] = [HEAD]
  const fieldsOf = (t: number) => (t === 0 ? ['priority', 'due'] : t === 1 ? ['repo'] : [`t${t}a`, `t${t}b`])
  for (let i = 0; i < n; i++) {
    const r = i % 10
    const t = r < 4 ? 0 : r < 7 ? 1 : r < 9 ? 2 + (i % 18) : null
    const value = t !== null && i % 3 === 0 ? `:${String(fieldsOf(t)[0])}: v${i % 7}\n` : ''
    out.push(`*** Block ${i}${t !== null ? `  :t${t}:` : ''}\n${drawer(uuid(i), value)}`)
  }
  out.push(`** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}`)
  const defs: Array<[string, string]> = []
  for (let t = 0; t < TAGS; t++) {
    out.push(`*** t${t}\n${drawer(tagId(t))}**** Fields\n${drawer(uuid(0xf0000 + t), ':KIND: fields\n')}`)
    for (const name of fieldsOf(t)) {
      const id = uuid(0xd0000 + defs.length)
      defs.push([id, name])
      out.push(`***** [[ref:${id}][${name}]]\n`)
    }
  }
  out.push(`** Properties\n${drawer('00000000-0000-0000-0000-000000000005')}`)
  for (const [id, name] of defs) out.push(`*** ${name}\n${drawer(id, ':TYPE: free\n:MULTI: false\n')}`)
  return out.join('')
}

const tagId = (t: number) => uuid(0xe0000 + t)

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
    expect(parse(written, hostTimeZone()).filter(b => b.content.startsWith('Block ')).length).toBe(1000)
  })

  it('500 nested blocks: the counts survive, and a second pass changes nothing', () => {
    const { first, second, written, rewritten } = roundTrip(deepOrg(500))
    expect(second).toEqual(first)
    expect(rewritten).toBe(written)
    expect(parse(written, hostTimeZone()).filter(b => b.content.startsWith('Nested ')).length).toBe(500)
  })

  it('1000 tagged blocks with a value each keep every value', () => {
    const { first, second } = roundTrip(propertiesOrg(1000))
    expect(first.properties).toBe(1000)
    expect(second).toEqual(first)
  })
})

describe.skipIf(!process.env['ALEPH_PERF'])('the pipeline is fast enough (pnpm test:perf)', () => {
  const report = (label: string, ms: number) => { console.log(`${label}: ${ms.toFixed(0)}ms`) }

  it.each([
    ['parse 1000 flat blocks', () => flatOrg(1000), 500],
    ['parse 5000 flat blocks', () => flatOrg(5000), 2000],
    ['parse 1000 nested blocks', () => deepOrg(1000), 500],
  ] as const)('%s', (label, make, budget) => {
    const org = make()
    const { value, ms } = time(() => parse(org, hostTimeZone()))
    report(label, ms)
    expect(value.length).toBeGreaterThan(0)
    expect(ms).toBeLessThan(budget)
  })

  it.each([
    ['load 1000 blocks', 1000, 10_000],
    ['load 5000 blocks', 5000, 10_000],
  ] as const)('%s', (label, n, budget) => {
    const org = flatOrg(n)
    const ms = withDb((db) => time(() => { loadWorkspace(db, org) }).ms)
    report(label, ms)
    expect(ms).toBeLessThan(budget)
  }, 120_000)

  // Growth, by the ratio of a workspace twice the size: a pass that costs
  // N² takes four times as long, a linear one twice, whatever the machine.
  // A load was N² in the Library's filing pass and the seeding pass until
  // 2026-09-30 (docs/plans/t7-tag-inheritance.md, Scale): 10,000 tagged
  // blocks took 12.6 s, 20,000 took 54.5 s. `ALEPH_PERF_BLOCKS` sets the
  // smaller size.
  const SCALE = Number(process.env['ALEPH_PERF_BLOCKS'] ?? 10_000)
  const loadMs = (n: number) => withDb((db) => time(() => { loadWorkspace(db, taggedOrg(n)) }).ms)

  it(`a load grows linearly: ${2 * SCALE} tagged blocks take under 3× ${SCALE}`, () => {
    loadMs(1000) // warm up
    const small = loadMs(SCALE)
    const large = loadMs(2 * SCALE)
    report(`load ${SCALE} tagged blocks`, small)
    report(`load ${2 * SCALE} tagged blocks`, large)
    expect(large / small).toBeLessThan(3)
    expect(small).toBeLessThan(SCALE * 0.5) // 0.5 ms a block; about 0.1 today
  }, 600_000)

  it('a block\'s properties read costs the same with inheritance', () => {
    withDb((db) => {
      loadWorkspace(db, taggedOrg(SCALE))
      const ctx = { db, requestOrgSync: () => {} }
      const sample = Array.from({ length: 1000 }, (_, i) => uuid((i * 97) % SCALE))
      const read = () => time(() => { for (const b of sample) getBlockProperties(ctx, b) }).ms
      read()
      const plain = read()
      for (let t = 1; t < 20; t++) setTagExtends(ctx, tagId(t), ['t0'])
      const inherited = read()
      report('1000 properties reads, no inheritance', plain)
      report('1000 properties reads, every tag extends t0', inherited)
      // The tag graph is read once between writes. Rebuilt per read, it made
      // this ten times slower.
      expect(inherited / plain).toBeLessThan(3)
    })
  }, 600_000)

  // P1 (docs/plans/p1-index-outlives-launch.md): a launch that finds the file
  // as Aleph wrote it opens the index it kept, with no load. 59 ms at
  // 100,000 blocks on 2026-09-30, where the load took 11.5 s.
  it(`an open that keeps the index costs a small share of a load: ${SCALE} tagged blocks`, () => {
    const root = mkdtempSync(join(tmpdir(), 'aleph-perf-kept-'))
    try {
      const folder = join(root, 'w')
      writeFolderText(folder, taggedOrg(SCALE))
      const opts = { load: (db: Database, content: string) => { loadWorkspace(db, content) }, loadVersion: 'perf', zone: hostTimeZone() }
      const open = () => {
        const opened = openWorkspaceIndex(join(root, 'index'), folder, opts)
        if (!opened.ok) throw opened.error
        opened.db.close()
        return opened
      }
      const built = time(open)
      const kept = time(open)
      report(`open ${SCALE} tagged blocks, rebuilt`, built.ms)
      report(`open ${SCALE} tagged blocks, kept`, kept.ms)
      expect(built.value.path).toBe('rebuilt')
      expect(kept.value.path).toBe('kept')
      expect(kept.ms).toBeLessThan(built.ms / 20)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }, 600_000)

  // S2 (docs/plans/s2-semantic-index.md): the semantic index rebuilds every
  // block's document after each save, in its worker. One home-placement
  // query per block made it 1.8 s at 100,000 blocks; one query for all of
  // them, 0.55 s (2026-09-30).
  it(`semantic documents grow linearly: ${2 * SCALE} tagged blocks take under 3× ${SCALE}`, () => {
    const docsMs = (n: number) => withDb((db) => {
      loadWorkspace(db, taggedOrg(n))
      return time(() => listSemanticDocuments({ db, requestOrgSync: () => {} })).ms
    })
    const small = docsMs(SCALE)
    const large = docsMs(2 * SCALE)
    report(`semantic documents, ${SCALE} tagged blocks`, small)
    report(`semantic documents, ${2 * SCALE} tagged blocks`, large)
    expect(large / small).toBeLessThan(3)
    expect(small).toBeLessThan(SCALE * 0.05) // 0.05 ms a block; about 0.006 today
  }, 600_000)

  // P2 (docs/plans/p2-saves-write-what-changed.md): a save renders only what
  // changed. Measured whole, as the session runs it: the render, the write
  // through the temp file, the hash and the record. The walk, the join, the
  // write and the hash still cover the whole file, so a save grows with it;
  // what it no longer does is read the index and render every heading. At
  // 50,000 tagged blocks (100,000 headings), 2026-10-05: 45 ms, where a save
  // that renders everything took 500–700 ms.
  it(`a save after a one-row edit costs a small share of a full one: ${SCALE} tagged blocks`, () => {
    const root = mkdtempSync(join(tmpdir(), 'aleph-perf-save-'))
    try {
      const folder = join(root, 'w')
      mkdirSync(folder)
      const result = withDb((db) => {
        loadWorkspace(db, taggedOrg(SCALE))
        // The first save renders the folder whole, as after a rebuild.
        const writer = new OrgWriter(db, 'the first save')
        writer.install()
        const save = () => {
          const out = writer.render()
          saveFolder(db, folder, join(root, 'index'), out, 'perf')
          return out
        }
        const cold = time(save)
        const ctx = { db, requestOrgSync: () => {} }
        const saves: number[] = []
        for (let i = 0; i < 7; i++) {
          updateBlock(ctx, uuid(i * 997), `Edited ${i}`, null)
          const one = time(save)
          expect(one.value.full).toBeNull()
          saves.push(one.ms)
        }
        writer.uninstall()
        saves.sort((a, b) => a - b)
        return { cold: cold.ms, save: present(saves[3]) }
      })
      report(`save ${SCALE} tagged blocks, everything rendered`, result.cold)
      report(`save ${SCALE} tagged blocks, after a one-row edit (median of 7)`, result.save)
      expect(result.save).toBeLessThan(result.cold / 4)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }, 600_000)

  // P3 (docs/plans/p3-tag-changes-without-a-row-per-block.md): a tag change
  // costs what it touches. Each case is timed with the save after it, the
  // writer's render, from a writer that has saved once. Until P3 a binding
  // and an Extends change wrote an empty row to every block the tag reached
  // (406 ms and 524 ms over 10,000 blocks, 2026-10-05), a Template row took
  // 1.8 s and grew faster than the blocks, and deleting a tag with 3,000
  // carriers took 2.5 s and grew with their square.
  const tagChange = (n: number, setup: (ctx: Ctx) => void, op: (ctx: Ctx) => void) =>
    withDb((db) => {
      loadWorkspace(db, taggedOrg(n))
      const ctx = { db, requestOrgSync: () => {} }
      setup(ctx)
      const writer = new OrgWriter(db)
      writer.install()
      writer.render()
      updateBlock(ctx, uuid(1), 'Edited', null)
      const edit = time(() => writer.render()).ms
      const ms = time(() => { op(ctx) }).ms
      const save = time(() => writer.render()).ms
      writer.uninstall()
      return { ms, save, edit }
    })
  const growth = (label: string, setup: (ctx: Ctx) => void, op: (ctx: Ctx) => void) => {
    tagChange(1000, setup, op) // warm up
    const small = tagChange(SCALE, setup, op)
    const large = tagChange(2 * SCALE, setup, op)
    report(`${label}, ${SCALE} blocks`, small.ms)
    report(`${label}, ${2 * SCALE} blocks`, large.ms)
    report(`  its save, ${SCALE} blocks (a one-row edit's: ${small.edit.toFixed(0)}ms)`, small.save)
    return { small, large }
  }
  const defOf = (ctx: Ctx, name: string) =>
    ctx.db
      .prepare('SELECT pd.id FROM property_definitions pd JOIN blocks b ON b.id = pd.id WHERE b.content = ?')
      .pluck()
      .get(name) as string
  const templateOf = (ctx: Ctx, t: number) => ensureTagContainer(ctx, tagId(t), TEMPLATE_KIND, Date.now())

  it('binding a field writes nothing per block', () => {
    const { small, large } = growth(
      'bind a field to t0',
      () => {},
      (ctx) => addTagProperty(ctx, 't0', defOf(ctx, 'repo')),
    )
    // The same at N and 2N, give or take a few milliseconds of noise.
    expect(large.ms).toBeLessThan(Math.max(1.5 * small.ms, 5))
    expect(small.save).toBeLessThan(3 * Math.max(small.edit, 5))
  }, 600_000)

  it('changing Extends writes nothing per block for its fields', () => {
    const { small, large } = growth('t1 extends t0', () => {}, (ctx) => setTagExtends(ctx, tagId(1), ['t0']))
    expect(large.ms).toBeLessThan(Math.max(1.5 * small.ms, 5))
    expect(small.save).toBeLessThan(3 * Math.max(small.edit, 5))
  }, 600_000)

  it('a Template row reaches every tagged block in time that grows with them', () => {
    const { small, large } = growth(
      'a Template row on t0',
      (ctx) => {
        setTagExtends(ctx, tagId(1), ['t0'])
        templateOf(ctx, 0)
      },
      (ctx) => createBlock(ctx, 'Agenda', null, templateOf(ctx, 0), 'a0'),
    )
    expect(large.ms / small.ms).toBeLessThan(3)
    // 0.26 ms a block reached until P3, and the bound is a tenth of that, P3's tenfold gain: 260 ms at 10,000 blocks.
    // The audit's runs on a quiet Mac took 222 to 236 ms (2026-12-03), past the 182 ms of 0.7 of the tenth the bound
    // held before; the user's answer of 2026-12-03 set it at the tenth (MC11, docs/test-audit.md). A busy Mac runs
    // over it. E48 of efficiency-audit.md writes the copies as steps of the write line, each with a bound of its own.
    expect(small.ms).toBeLessThan(SCALE * 0.026)
  }, 600_000)

  it('deleting a tag grows linearly with its carriers', () => {
    const { small, large } = growth('delete t1', () => {}, (ctx) => deleteTag(ctx, 't1'))
    expect(large.ms / small.ms).toBeLessThan(3)
  }, 600_000)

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
