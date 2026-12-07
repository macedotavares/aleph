// The ratchet's own test (docs/plans/code-health.md, CH1 step 5). The rules are
// functions of data, held here with small made-up numbers; the command is run
// in a throwaway git repository, where each rule is seen to fail on a seeded
// violation: a counter raised, a frozen file grown, a number raised against
// the last commit, and the `ratchet:` marker that lets a raise through.

import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import {
  BASELINE_SPECS,
  hasRatchetMarker,
  initialCeilings,
  overCeilings,
  overCounters,
  riseBaseline,
  riseAdvisories,
  riseCeilings,
  riseDependencies,
  riseJscpd,
  riseKnip,
  riseKnownViolations,
  riseListLines,
  riseSuppressions,
  tightenCeilings,
  tightenCounters,
} from './ratchet-lib'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

describe('the rules', () => {
  it('flags a counter above its ceiling, and a row the ceiling lacks', () => {
    const ceiling = { asAny: { 'desktop/test': 3 } }
    expect(overCounters(ceiling, { asAny: { 'desktop/test': 3 } })).toEqual([])
    expect(overCounters(ceiling, { asAny: { 'desktop/test': 4 } })).toHaveLength(1)
    expect(overCounters(ceiling, { asAny: { 'desktop/test': 3, 'org/source': 1 } })).toHaveLength(1)
    expect(overCounters(ceiling, { todo: { 'org/source': 1 } })).toHaveLength(1)
  })

  it('lowers a counter to what is live and never raises it', () => {
    expect(tightenCounters({ asAny: { a: 5, b: 2 } }, { asAny: { a: 3, b: 9 } })).toEqual({ asAny: { a: 3, b: 2 } })
    expect(tightenCounters({ asAny: { a: 5 } }, { asAny: {} })).toEqual({ asAny: {} })
  })

  it('holds a frozen file to its ceiling and any other file to the limit', () => {
    const c = { limit: 1000, files: { 'a.ts': 1200 } }
    expect(
      overCeilings(
        c,
        new Map([
          ['a.ts', 1200],
          ['b.ts', 1000],
        ]),
      ),
    ).toEqual([])
    expect(overCeilings(c, new Map([['a.ts', 1201]]))).toHaveLength(1)
    expect(overCeilings(c, new Map([['b.ts', 1001]]))).toHaveLength(1)
  })

  it('lowers a ceiling to the file, drops a file at the limit or deleted, and keeps the list sorted', () => {
    const c = { limit: 1000, files: { 'a.ts': 1200, 'b.ts': 1100, 'c.ts': 1050 } }
    const next = tightenCeilings(
      c,
      new Map([
        ['a.ts', 1150],
        ['b.ts', 990],
      ]),
    )
    expect(next.files).toEqual({ 'a.ts': 1150 })
    expect(
      initialCeilings(
        new Map([
          ['z.ts', 1500],
          ['a.ts', 1001],
          ['m.ts', 10],
        ]),
      ).files,
    ).toEqual({ 'a.ts': 1001, 'z.ts': 1500 })
  })

  it('compares the baseline: a lower number passes, a higher one fails, type coverage the other way', () => {
    const base = (n: number, cov: number): unknown => ({
      measures: {
        '03-type-safety': { counters: { asAny: { total: n } }, typeCoverageStrict: { api: { percent: cov } } },
        '11-comments': { todo: { total: n } },
      },
    })
    expect(riseBaseline(base(5, 90), base(4, 91))).toEqual([])
    expect(riseBaseline(base(5, 90), base(6, 90)).map((r) => r.what)).toEqual([
      'type-safety counter: 03-type-safety.counters.asAny.total',
      'TODO comments: 11-comments.todo.total',
    ])
    expect(riseBaseline(base(5, 90), base(5, 89)).map((r) => r.what)).toEqual(['type coverage: 03-type-safety.typeCoverageStrict.api.percent'])
  })

  it('has a spec that reaches a number in the committed baseline, for each number it holds', () => {
    // A path that reaches nothing would hold nothing: each spec is checked against the real file, with its numbers made worse by one.
    const baseline = JSON.parse(readFileSync(path.join(root, 'docs/quality/baseline.json'), 'utf8')) as unknown
    const bump = (v: unknown): unknown => (typeof v === 'number' ? v + 1 : v)
    for (const spec of BASELINE_SPECS) {
      const copy = JSON.parse(JSON.stringify(baseline)) as { measures: Record<string, unknown> }
      const walk = (o: unknown, path: string[]): void => {
        const [head, ...rest] = path
        if (typeof o !== 'object' || o === null || head === undefined) return
        const rec = o as Record<string, unknown>
        for (const k of head === '*' ? Object.keys(rec) : head in rec ? [head] : []) {
          if (rest.length === 0) rec[k] = spec.better === 'lower' ? bump(rec[k]) : (rec[k] as number) - 1
          else walk(rec[k], rest)
        }
      }
      walk(copy.measures, spec.path)
      expect(riseBaseline(baseline, copy, [spec]).length, spec.label).toBeGreaterThan(0)
    }
  })

  it('reads the suppressions: a rule total may not rise, a file that stood may not gain, a new file may hold moved code', () => {
    const prev = { 'a.ts': { 'no-console': { count: 2 } }, 'b.ts': { complexity: { count: 1 } } }
    expect(riseSuppressions(prev, { 'a.ts': { 'no-console': { count: 1 } }, 'b.ts': { complexity: { count: 1 } } }, null)).toEqual([])
    expect(riseSuppressions(prev, { 'a.ts': { 'no-console': { count: 3 } }, 'b.ts': { complexity: { count: 1 } } }, null).length).toBeGreaterThan(0)
    // A violation moved to a new file: the rule's total is the same.
    expect(
      riseSuppressions(
        prev,
        { 'a.ts': { 'no-console': { count: 1 } }, 'new.ts': { 'no-console': { count: 1 } }, 'b.ts': { complexity: { count: 1 } } },
        new Set(['a.ts', 'b.ts']),
      ),
    ).toEqual([])
    // A file that stood with no entry gains one while another file loses one: the standing rule fails.
    const gained = riseSuppressions(
      prev,
      { 'a.ts': { 'no-console': { count: 1 } }, 'b.ts': { complexity: { count: 1 } }, 'c.ts': { 'no-console': { count: 1 } } },
      new Set(['a.ts', 'b.ts', 'c.ts']),
    )
    expect(gained.map((r) => r.what)).toEqual(['no-console in c.ts'])
  })

  it('reads the duplication, architecture, dead-code and allowed-secret lists', () => {
    expect(riseJscpd({ threshold: 0.7 }, { threshold: 0.8 }, null, null)).toHaveLength(1)
    expect(riseJscpd({ threshold: 0.7 }, { threshold: 0.6 }, { fingerprints: { a: 1 } }, { fingerprints: { a: 1 } })).toEqual([])
    expect(riseJscpd({ threshold: 0.7 }, { threshold: 0.7 }, { fingerprints: { a: 1 } }, { fingerprints: { a: 1, b: 1 } })).toHaveLength(1)
    const v = (from: string): { type: string; from: string; to: string; rule: { name: string } } => ({
      type: 'dependency',
      from,
      to: 'x.ts',
      rule: { name: 'r' },
    })
    expect(riseKnownViolations([v('a.ts')], [v('a.ts')])).toEqual([])
    expect(riseKnownViolations([v('a.ts')], [v('a.ts'), v('b.ts')])).toHaveLength(1)
    expect(riseKnip({ rules: { files: 'error', types: 'warn' } }, { rules: { files: 'warn', types: 'warn' } })).toHaveLength(1)
    expect(riseKnip({ rules: { files: 'warn' } }, { rules: { files: 'error' } })).toEqual([])
    expect(riseListLines('.gitleaksignore', '# c\na:b:1\n', 'a:b:1\nc:d:2\n')).toHaveLength(1)
  })

  it('reads the lists of known advisories and of dependencies that need no note', () => {
    const a = { pnpm: { '1': 'x' }, osv: { 'GHSA-1': 'y' } }
    expect(riseAdvisories(a, { pnpm: { '1': 'x' }, osv: {} })).toEqual([])
    expect(riseAdvisories(a, { pnpm: { '1': 'x', '2': 'z' }, osv: { 'GHSA-1': 'y' } })).toHaveLength(1)
    expect(riseAdvisories(a, { pnpm: { '1': 'x' }, osv: { 'GHSA-1': 'y', 'GHSA-2': 'w' } })).toHaveLength(1)
    expect(riseDependencies({ 'package.json': ['a'] }, { 'package.json': ['a'] })).toEqual([])
    expect(riseDependencies({ 'package.json': ['a'] }, { 'package.json': ['a', 'b'], 'packages/x/package.json': ['c'] })).toHaveLength(2)
  })

  it('reads the marker from the first line of a message, comments aside', () => {
    expect(hasRatchetMarker('ratchet: raise the todo ceiling\n\nbody')).toBe(true)
    expect(hasRatchetMarker('ratchet(todo): raise it')).toBe(true)
    expect(hasRatchetMarker('feat: ratchet: nothing')).toBe(false)
    expect(hasRatchetMarker('# a comment\nratchet: x')).toBe(true)
    expect(hasRatchetMarker('fix: x\nratchet: y')).toBe(false)
  })
})

describe('the command, in a repository of its own', () => {
  const made: string[] = []
  afterAll(() => {
    for (const dir of made) rmSync(dir, { recursive: true, force: true })
  })

  const git = (cwd: string, ...args: string[]): string =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' })
  const ratchet = (cwd: string, ...args: string[]): { status: number; output: string } => {
    const r = spawnSync(path.join(root, 'node_modules/.bin/tsx'), [path.join(root, 'scripts/quality/ratchet.ts'), ...args], { cwd, encoding: 'utf8' })
    return { status: r.status ?? -1, output: r.stdout + r.stderr }
  }
  const write = (cwd: string, file: string, text: string): void => {
    mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true })
    writeFileSync(path.join(cwd, file), text)
  }
  const lines = (n: number): string => `${Array.from({ length: n }, (_, i) => `export const v${i} = ${i}`).join('\n')}\n`

  /** A repository with a clean file, a frozen long one, the two ratchet files from a first run, and one commit. */
  function repo(): string {
    const dir = mkdtempSync(path.join(tmpdir(), 'aleph-ratchet-seed-'))
    made.push(dir)
    git(dir, 'init', '-q', '-b', 'main')
    write(dir, 'packages/a/src/clean.ts', 'export const a = 1\n')
    write(dir, 'packages/a/src/long.ts', lines(1005))
    write(dir, 'eslint-suppressions.json', JSON.stringify({ 'packages/a/src/clean.ts': { 'no-console': { count: 2 } } }))
    expect(ratchet(dir, '--init').status).toBe(0)
    git(dir, 'add', '-A')
    git(dir, 'commit', '-q', '-m', 'first')
    return dir
  }

  it('passes on a repository that holds its numbers, and prints a scoreboard', () => {
    const dir = repo()
    expect(ratchet(dir).status).toBe(0)
    expect(ratchet(dir, '--scoreboard').output).toContain('files over the limit')
  }, 60_000)

  it('refuses a raised counter and a file passing the limit, whether it is tracked or not yet added', () => {
    const dir = repo()
    write(dir, 'packages/a/src/new.ts', 'export const x = (1 as any) as number\n')
    const counter = ratchet(dir)
    expect(counter.status).toBe(1)
    expect(counter.output).toContain('counter: asAny in a/source')
    rmSync(path.join(dir, 'packages/a/src/new.ts'))
    write(dir, 'packages/a/src/big.ts', lines(1001))
    const size = ratchet(dir)
    expect(size.status).toBe(1)
    expect(size.output).toContain('big.ts has 1001 lines, over the limit of 1000')
  }, 60_000)

  it("with --only, answers for the files named and leaves another session's rises alone", () => {
    const dir = repo()
    write(dir, 'packages/a/src/theirs.ts', 'export const x = (1 as any) as number\n')
    write(dir, 'packages/a/src/big.ts', lines(1001))
    write(dir, 'packages/a/src/mine.ts', 'export const m = 1\n')
    expect(ratchet(dir).status).toBe(1)
    expect(ratchet(dir, '--only', 'packages/a/src/mine.ts').status).toBe(0)
    expect(ratchet(dir, '--only').status).toBe(0)
    const size = ratchet(dir, '--only', 'packages/a/src/mine.ts', 'packages/a/src/big.ts')
    expect(size.status).toBe(1)
    expect(size.output).toContain('big.ts has 1001 lines')
    const counter = ratchet(dir, '--only', 'packages/a/src/theirs.ts')
    expect(counter.status).toBe(1)
    expect(counter.output).toContain('counter: asAny in a/source')
  }, 60_000)

  it('refuses a frozen file that grows, which the lint gate alone lets through, and lets it shrink', () => {
    const dir = repo()
    write(dir, 'packages/a/src/long.ts', lines(1006))
    const grown = ratchet(dir)
    expect(grown.status).toBe(1)
    expect(grown.output).toContain('long.ts has 1006 lines')
    write(dir, 'packages/a/src/long.ts', lines(1003))
    expect(ratchet(dir).status).toBe(0)
  }, 60_000)

  it('lowers the ceilings with --tighten and keeps the gain, so the file cannot grow back', () => {
    const dir = repo()
    write(dir, 'packages/a/src/long.ts', lines(1002))
    expect(ratchet(dir, '--tighten').status).toBe(0)
    write(dir, 'packages/a/src/long.ts', lines(1004))
    expect(ratchet(dir).status).toBe(1)
    write(dir, 'packages/a/src/long.ts', lines(900))
    expect(ratchet(dir, '--tighten').status).toBe(0)
    write(dir, 'packages/a/src/long.ts', lines(1001))
    expect(ratchet(dir).output).toContain('over the limit')
  }, 60_000)

  it('refuses a number raised against the last commit unless the message starts with ratchet:', () => {
    const dir = repo()
    write(dir, 'eslint-suppressions.json', JSON.stringify({ 'packages/a/src/clean.ts': { 'no-console': { count: 3 } } }))
    expect(ratchet(dir).status).toBe(1)
    git(dir, 'add', '-A')
    const plain = path.join(dir, 'plain.txt')
    const marked = path.join(dir, 'marked.txt')
    writeFileSync(plain, 'fix: quiet the log\n')
    writeFileSync(marked, 'ratchet: allow a third console call in clean.ts\n')
    const no = ratchet(dir, '--message-file', plain)
    expect(no.status).toBe(1)
    expect(no.output).toContain('no-console')
    const yes = ratchet(dir, '--message-file', marked)
    expect(yes.status).toBe(0)
    expect(yes.output).toContain('allowed')
  }, 60_000)

  it('leaves the rises to the commit message when asked for the counters and sizes alone', () => {
    const dir = repo()
    write(dir, 'eslint-suppressions.json', JSON.stringify({ 'packages/a/src/clean.ts': { 'no-console': { count: 3 } } }))
    git(dir, 'add', '-A')
    expect(ratchet(dir, '--staged', '--skip-rises').status).toBe(0)
  }, 60_000)
})
