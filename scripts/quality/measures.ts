// The twelve measures of docs/plans/code-health.md, built from the file facts
// and the tools' reports. Every list is sorted and every number is a function
// of the tree (and, for the three measures that ask a service, of that
// service's data), so two runs on one commit write the same JSON.
import fs from 'node:fs'
import path from 'node:path'
import type { RepoFile } from './files'
import type { FileFacts, Hit } from './scan'
import { KNIP_KINDS, type Advisory, type AuditResult, type Clone, type Cruise, type DirectDep, type JscpdResult, type KnipIssue, type LintMessage, type SemgrepFinding, type Leak, type TypeCoverage } from './tools'

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
type Obj = { [key: string]: Json }

// ------------------------------------------------------------ helpers

const pad = (n: number): string => String(n).padStart(7, '0')
const round2 = (n: number): number => Math.round(n * 100) / 100
const round3 = (n: number): number => Math.round(n * 1000) / 1000

/** Counts of `items` by `key`, keys in alphabetical order. */
function tally<T>(items: T[], key: (t: T) => string): Obj {
  const m = new Map<string, number>()
  for (const it of items) m.set(key(it), (m.get(key(it)) ?? 0) + 1)
  return Object.fromEntries([...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)))
}

const pkgOf = (file: string): string => file.split('/')[1] ?? '(repo)'
const folderOf = (file: string): string => {
  const parts = file.split('/')
  return parts.length > 3 ? `${parts[1]}/${parts[2]}` : `${parts[1]}/(root)`
}
/** The workspace project a path like packages/desktop/package.json belongs to. */
const projectOf = (file: string): string => (file.startsWith('packages/') ? `packages/${file.split('/')[1]}` : '.')

function desc<T>(items: T[], value: (t: T) => number, tie: (t: T) => string): T[] {
  return [...items].sort((a, b) => value(b) - value(a) || (tie(a) < tie(b) ? -1 : tie(a) > tie(b) ? 1 : 0))
}

const site = (file: string, line: number): string => `${file}:${line}`

/** Sorts `file:line ...` strings by file, then by line as a number. */
function sortSites(list: string[]): string[] {
  const key = (s: string): [string, number] => {
    const m = /^(.*?):(\d+)(?:\s|$)/.exec(s)
    return m === null ? [s, 0] : [m[1] as string, Number(m[2])]
  }
  return [...list].sort((x, y) => {
    const [fx, lx] = key(x)
    const [fy, ly] = key(y)
    return fx < fy ? -1 : fx > fy ? 1 : lx - ly || (x < y ? -1 : x > y ? 1 : 0)
  })
}

export interface Worst {
  what: string
  file: string | null
  line: number | null
  value: number | string
}

export interface Inputs {
  root: string
  files: RepoFile[]
  facts: FileFacts[]
  /** Per file: how many commits changed it. */
  changes: Map<string, number>
  metrics: LintMessage[] | null
  typed: { programs: Array<{ name: string; files: number; messages: LintMessage[] | null }>; unprogrammed: number } | null
  typeCoverage: Array<{ program: string; result: TypeCoverage | null }>
  jscpd: { source: JscpdResult | null; renamed: JscpdResult | null; all: JscpdResult | null }
  knip: KnipIssue[] | null
  cruise: Cruise | null
  semgrep: { findings: SemgrepFinding[]; errors: number; scanned: number; packs: string[] } | null
  leaks: Leak[] | null
  audit: { all: AuditResult | null; prod: AuditResult | null }
  directDeps: DirectDep[]
  installScripts: Array<{ name: string; version: string; scripts: string[] }> | null
  publishTimes: Record<string, Record<string, string>> | null
  lockfileDate: string
  packagesTree: string
}

// ------------------------------------------------------------ the functions ESLint found

interface Fn {
  file: string
  line: number
  name: string
  value: number
}

/** What ESLint calls each function ("Function 'x'", "Arrow function"), by file and line, from the complexity rule. */
function namesOf(metrics: LintMessage[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const m of metrics) if (m.rule === 'complexity') out.set(`${m.file}:${m.line}`, m.message.replace(/ has .*$/, ''))
  return out
}

function functionsOf(metrics: LintMessage[], rule: string, parse: RegExp, names: Map<string, string>): Fn[] {
  const out: Fn[] = []
  for (const m of metrics) {
    if (m.rule !== rule) continue
    const v = parse.exec(m.message)
    if (v === null) continue
    const own = m.message.startsWith('Refactor this function') ? (names.get(`${m.file}:${m.line}`) ?? 'Function') : m.message.replace(/ has .*$/, '')
    out.push({ file: m.file, line: m.line, name: own, value: Number(v[1]) })
  }
  return out
}

const fnRow = (f: Fn): Obj => ({ file: f.file, line: f.line, name: f.name, value: f.value })

// ------------------------------------------------------------ 1. size

function size(inp: Inputs, fnLines: Fn[], hotspot: Map<string, Obj>): { json: Obj; worst: Worst[] } {
  const bucket = (files: Sized[]): Obj => ({
    files: files.length,
    lines: files.reduce((a, f) => a + f.lines, 0),
    over500: files.filter((f) => f.lines > 500).length,
    over1000: files.filter((f) => f.lines > 1000).length,
    over2000: files.filter((f) => f.lines > 2000).length,
  })
  type Sized = { lines: number; file: RepoFile }
  const all: Sized[] = inp.facts.map((f) => ({ lines: f.lines, file: f.file }))
  const group = (key: (f: Sized) => string): Obj => {
    const m = new Map<string, Sized[]>()
    for (const f of all) m.set(key(f), [...(m.get(key(f)) ?? []), f])
    return Object.fromEntries([...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => [k, bucket(v)]))
  }
  const largest = desc(all, (f) => f.lines, (f) => f.file.path)
  const over2000 = largest.filter((f) => f.lines > 2000)
  const sizing = desc(over2000, (f) => (hotspot.get(f.file.path)?.['score'] as number | undefined) ?? 0, (f) => f.file.path).map((f) => ({
    file: f.file.path,
    lines: f.lines,
    kind: f.file.kind,
    changes: inp.changes.get(f.file.path) ?? 0,
    cyclomatic: (hotspot.get(f.file.path)?.['cyclomatic'] as number | undefined) ?? 0,
    hotspot: (hotspot.get(f.file.path)?.['score'] as number | undefined) ?? 0,
  }))
  const sorted = desc(fnLines, (f) => f.value, (f) => f.file + pad(f.line))
  const json: Obj = {
    total: bucket(all),
    byPackage: group((f) => f.file.pkg),
    byFolder: group((f) => `${f.file.pkg}/${f.file.folder}`),
    byKind: group((f) => f.file.kind),
    largest20: largest.slice(0, 20).map((f) => ({ file: f.file.path, lines: f.lines, kind: f.file.kind })),
    filesOver2000: { count: over2000.length, source: over2000.filter((f) => f.file.kind === 'source').length, inHotspotOrder: sizing },
    functionsOver100Lines: {
      count: fnLines.length,
      byPackage: tally(fnLines, (f) => pkgOf(f.file)),
      byFolder: tally(fnLines, (f) => folderOf(f.file)),
      worst30: sorted.slice(0, 30).map(fnRow),
    },
  }
  const big = largest[0] as Sized
  const worst: Worst[] = [{ what: 'largest file', file: big.file.path, line: 1, value: big.lines }]
  const fn = sorted[0]
  if (fn !== undefined) worst.push({ what: 'longest function', file: fn.file, line: fn.line, value: fn.value })
  return { json, worst }
}

// ------------------------------------------------------------ 2. complexity

function complexity(cognitive: Fn[], cyclomatic: Fn[]): { json: Obj; worst: Worst[] } {
  const cog = cognitive.filter((f) => f.value > 15)
  const cyc = cyclomatic.filter((f) => f.value > 20)
  const cogSorted = desc(cog, (f) => f.value, (f) => f.file + pad(f.line))
  const cycSorted = desc(cyc, (f) => f.value, (f) => f.file + pad(f.line))
  const json: Obj = {
    cognitiveOver15: { count: cog.length, byPackage: tally(cog, (f) => pkgOf(f.file)), byFolder: tally(cog, (f) => folderOf(f.file)), worst30: cogSorted.slice(0, 30).map(fnRow) },
    cyclomaticOver20: { count: cyc.length, byPackage: tally(cyc, (f) => pkgOf(f.file)), byFolder: tally(cyc, (f) => folderOf(f.file)), worst30: cycSorted.slice(0, 30).map(fnRow) },
  }
  const worst: Worst[] = []
  if (cogSorted[0] !== undefined) worst.push({ what: 'highest cognitive complexity', file: cogSorted[0].file, line: cogSorted[0].line, value: cogSorted[0].value })
  if (cycSorted[0] !== undefined) worst.push({ what: 'highest cyclomatic complexity', file: cycSorted[0].file, line: cycSorted[0].line, value: cycSorted[0].value })
  return { json, worst }
}

// ------------------------------------------------------------ 3. type safety

const TSCONFIG_OF: Record<string, string> = {
  api: 'packages/api/tsconfig.json',
  'desktop-main': 'packages/desktop/tsconfig.node.json',
  'desktop-renderer': 'packages/desktop/tsconfig.json',
  embeddings: 'packages/embeddings/tsconfig.json',
  org: 'packages/org/tsconfig.json',
  shared: 'packages/shared/tsconfig.json',
  site: 'packages/site/tsconfig.json',
}

function hits(facts: FileFacts[], pick: (f: FileFacts) => Hit[]): { total: number; byPackage: Obj; byKind: Obj; sites: string[] } {
  const all: Array<{ f: FileFacts; h: Hit }> = []
  for (const f of facts) for (const h of pick(f)) all.push({ f, h })
  return {
    total: all.length,
    byPackage: tally(all, (x) => x.f.file.pkg),
    byKind: tally(all, (x) => x.f.file.kind),
    sites: sortSites(all.map((x) => site(x.f.file.path, x.h.line))),
  }
}

function counted(facts: FileFacts[], pick: (f: FileFacts) => number): Obj {
  const rows = facts.map((f) => ({ f, n: pick(f) })).filter((x) => x.n > 0)
  const top = desc(rows, (x) => x.n, (x) => x.f.file.path).slice(0, 10)
  return {
    total: rows.reduce((a, x) => a + x.n, 0),
    byPackage: Object.fromEntries(
      [...new Set(facts.map((f) => f.file.pkg))].sort().map((p) => [p, rows.filter((x) => x.f.file.pkg === p).reduce((a, x) => a + x.n, 0)]),
    ),
    byKind: Object.fromEntries(
      (['source', 'test', 'tooling'] as const).map((k) => [k, rows.filter((x) => x.f.file.kind === k).reduce((a, x) => a + x.n, 0)]),
    ),
    worstFiles: top.map((x) => ({ file: x.f.file.path, count: x.n })),
  }
}

function typeSafety(inp: Inputs): { json: Obj; worst: Worst[] } {
  const programs: Obj = {}
  const worstCov: Array<{ name: string; pct: number }> = []
  const untypedByFile = new Map<string, number>()
  for (const { program, result } of inp.typeCoverage) {
    if (result === null) {
      programs[program] = { status: 'failed' }
      continue
    }
    const pct = round2((result.correct / result.total) * 100)
    programs[program] = { percent: pct, correctIdentifiers: result.correct, totalIdentifiers: result.total, untyped: result.untyped.length }
    worstCov.push({ name: program, pct })
    for (const u of result.untyped) untypedByFile.set(u.file, (untypedByFile.get(u.file) ?? 0) + 1)
  }
  const asAny = hits(inp.facts, (f) => f.counters.asAny)
  const asUnknown = hits(inp.facts, (f) => f.counters.asUnknownAs)
  const emptyCatch = hits(inp.facts, (f) => f.counters.emptyCatch)
  const bareCatch = inp.facts.reduce((a, f) => a + f.counters.emptyCatch.filter((h) => h.text === 'bare').length, 0)
  const counters: Obj = {
    asAny,
    asUnknownAs: asUnknown,
    angleAny: hits(inp.facts, (f) => f.counters.angleAny),
    tsIgnore: hits(inp.facts, (f) => f.counters.tsIgnore),
    tsExpectError: hits(inp.facts, (f) => f.counters.tsExpectError),
    tsNocheck: hits(inp.facts, (f) => f.counters.tsNocheck),
    eslintDisable: hits(inp.facts, (f) => f.counters.eslintDisable),
    nonNullAssertions: counted(inp.facts, (f) => f.counters.nonNull),
    explicitAnyKeywords: counted(inp.facts, (f) => f.counters.explicitAny),
    emptyCatch: { ...emptyCatch, withoutAnyText: bareCatch },
    testSkips: hits(inp.facts, (f) => f.counters.skip),
    testOnlys: hits(inp.facts, (f) => f.counters.only),
    todo: hits(inp.facts, (f) => f.counters.todo),
    fixme: hits(inp.facts, (f) => f.counters.fixme),
  }
  const worst: Worst[] = []
  const low = [...worstCov].sort((a, b) => a.pct - b.pct || (a.name < b.name ? -1 : 1))[0]
  if (low !== undefined) worst.push({ what: 'lowest type coverage (program)', file: TSCONFIG_OF[low.name] ?? null, line: null, value: `${low.name} ${low.pct}%` })
  const topUntyped = desc([...untypedByFile.entries()], (e) => e[1], (e) => e[0])[0]
  if (topUntyped !== undefined) worst.push({ what: 'most untyped identifiers (strict)', file: topUntyped[0], line: 1, value: topUntyped[1] })
  const nn = (counters['nonNullAssertions'] as Obj)['worstFiles'] as Obj[]
  if (nn[0] !== undefined) worst.push({ what: 'most non-null assertions', file: nn[0]['file'] as string, line: 1, value: nn[0]['count'] as number })
  return {
    json: {
      typeCoverageStrict: programs,
      untypedIdentifiersTop20Files: desc([...untypedByFile.entries()], (e) => e[1], (e) => e[0]).slice(0, 20).map((e) => ({ file: e[0], count: e[1] })),
      counters,
    },
    worst,
  }
}

// ------------------------------------------------------------ 4. lint

function lint(inp: Inputs): { json: Obj; worst: Worst[] } {
  if (inp.typed === null) return { json: { status: 'failed' }, worst: [] }
  const kindOf = new Map(inp.files.map((f) => [f.path, f.kind]))
  const all: LintMessage[] = []
  const programs: Obj = {}
  for (const p of inp.typed.programs) {
    if (p.messages === null) {
      programs[p.name] = { status: 'failed', files: p.files }
      continue
    }
    all.push(...p.messages)
    programs[p.name] = { files: p.files, violations: p.messages.length }
  }
  const rules = all.filter((m) => m.rule !== null)
  const fatal = all.filter((m) => m.rule === null)
  const firstOf = new Map<string, { n: number; files: Set<string>; first: LintMessage }>()
  for (const m of rules) {
    const key = m.rule as string
    const cur = firstOf.get(key)
    if (cur === undefined) firstOf.set(key, { n: 1, files: new Set([m.file]), first: m })
    else {
      cur.n++
      cur.files.add(m.file)
      if (m.file + pad(m.line) < cur.first.file + pad(cur.first.line)) cur.first = m
    }
  }
  const byRule: Obj = Object.fromEntries(
    [...firstOf.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1)).map(([k, v]) => [k, { count: v.n, files: v.files.size, firstSite: site(v.first.file, v.first.line) }]),
  )
  const ruleRows = desc(Object.entries(byRule), (e) => (e[1] as Obj)['count'] as number, (e) => e[0])
  const byFile = new Map<string, { n: number; first: number }>()
  for (const m of all) {
    const cur = byFile.get(m.file)
    byFile.set(m.file, { n: (cur?.n ?? 0) + 1, first: Math.min(cur?.first ?? Infinity, m.line) })
  }
  const topFiles = desc([...byFile.entries()], (e) => e[1].n, (e) => e[0])
  const perPackage: Obj = {}
  for (const p of [...new Set(all.map((m) => pkgOf(m.file)))].sort()) {
    const mine = rules.filter((m) => pkgOf(m.file) === p)
    perPackage[p] = {
      violations: all.filter((m) => pkgOf(m.file) === p).length,
      topRules: desc(Object.entries(tally(mine, (m) => m.rule as string)), (e) => e[1] as number, (e) => e[0]).slice(0, 10).map((e) => ({ rule: e[0], count: e[1] as number })),
    }
  }
  const json: Obj = {
    config: 'typescript-eslint strictTypeChecked + @eslint/js recommended, inline disables ignored, one run per tsconfig program',
    programs,
    filesWithNoProgram: inp.typed.unprogrammed,
    total: all.length,
    parseErrors: fatal.length,
    bySeverity: tally(rules, (m) => (m.severity === 2 ? 'error' : 'warning')),
    byKind: tally(all, (m) => kindOf.get(m.file) ?? 'other'),
    byPackage: perPackage,
    byFolder: tally(all, (m) => folderOf(m.file)),
    byRule,
    worst20Files: topFiles.slice(0, 20).map((e) => ({ file: e[0], violations: e[1].n, firstLine: e[1].first })),
    parseErrorSites: fatal.map((m) => ({ file: m.file, line: m.line, message: m.message.slice(0, 120) })).slice(0, 50),
  }
  const worst: Worst[] = []
  if (ruleRows[0] !== undefined) {
    const top = firstOf.get(ruleRows[0][0]) as { n: number; first: LintMessage }
    worst.push({ what: `rule with most violations (${ruleRows[0][0]}), first site`, file: top.first.file, line: top.first.line, value: top.n })
  }
  if (topFiles[0] !== undefined) worst.push({ what: 'file with most violations', file: topFiles[0][0], line: topFiles[0][1].first, value: topFiles[0][1].n })
  return { json, worst }
}

// ------------------------------------------------------------ 5. duplication

function dupScope(r: JscpdResult | null): Obj {
  if (r === null) return { status: 'failed' }
  const cross = r.clones.filter((c) => pkgOf(c.a.file) !== pkgOf(c.b.file))
  const row = (c: Clone): Obj => ({ a: `${c.a.file}:${c.a.start}-${c.a.end}`, b: `${c.b.file}:${c.b.start}-${c.b.end}`, lines: c.lines })
  return {
    percent: r.lines === 0 ? 0 : round2((r.duplicatedLines / r.lines) * 100),
    clones: r.clones.length,
    duplicatedLines: r.duplicatedLines,
    scannedLines: r.lines,
    scannedFiles: r.files,
    crossPackageClones: cross.length,
    crossPackage: cross.map(row),
    largest20: desc(r.clones, (c) => c.lines, (c) => c.a.file + pad(c.a.start)).slice(0, 20).map(row),
  }
}

function duplication(inp: Inputs): { json: Obj; worst: Worst[] } {
  const json: Obj = {
    config: '.jscpd.json',
    settings: '.jscpd.json, the duplication gate\'s own configuration (50 tokens, 5 lines, typescript and tsx); "source" leaves out tests, e2e, audit, test helpers, fixtures and generated files; "allFiles" leaves out build output alone; "renamed" also treats names and literals as equal',
    source: dupScope(inp.jscpd.source),
    sourceRenamed: dupScope(inp.jscpd.renamed),
    allFiles: dupScope(inp.jscpd.all),
  }
  const worst: Worst[] = []
  const r = inp.jscpd.source
  if (r !== null) {
    const top = desc(r.clones, (c) => c.lines, (c) => c.a.file + pad(c.a.start))[0]
    if (top !== undefined) worst.push({ what: 'largest clone (source)', file: top.a.file, line: top.a.start, value: top.lines })
  }
  return { json, worst }
}

// ------------------------------------------------------------ 6. dead code

function deadCode(inp: Inputs): { json: Obj; worst: Worst[] } {
  if (inp.knip === null) return { json: { status: 'failed' }, worst: [] }
  const k = inp.knip
  const kinds = KNIP_KINDS
  const counts: Obj = {}
  const byPackage: Obj = {}
  const lists: Obj = {}
  for (const kind of kinds) {
    const mine = k.filter((x) => x.kind === kind)
    counts[kind] = mine.length
    byPackage[kind] = tally(mine, (x) => (x.file.startsWith('packages/') ? pkgOf(x.file) : '(repo)'))
    lists[kind] = mine.map((x) => (kind === 'files' ? x.file : `${site(x.file, x.line)} ${x.name}`))
  }
  const perFile = new Map<string, number>()
  for (const x of k) if (x.kind === 'exports' || x.kind === 'types') perFile.set(x.file, (perFile.get(x.file) ?? 0) + 1)
  const top = desc([...perFile.entries()], (e) => e[1], (e) => e[0])
  const worst: Worst[] = []
  if (top[0] !== undefined) worst.push({ what: 'file with most unused exports and types', file: top[0][0], line: 1, value: top[0][1] })
  return {
    json: {
      config: 'knip.json',
      counts,
      byPackage,
      byFolder: tally(k.filter((x) => x.file.startsWith('packages/')), (x) => folderOf(x.file)),
      worst15FilesByUnusedExports: top.slice(0, 15).map((e) => ({ file: e[0], count: e[1] })),
      findings: lists,
    },
    worst,
  }
}

// ------------------------------------------------------------ 7. architecture

function architecture(inp: Inputs): { json: Obj; worst: Worst[] } {
  if (inp.cruise === null) return { json: { status: 'failed' }, worst: [] }
  const c = inp.cruise
  const rules = c.violations.filter((v) => v.rule !== 'no-circular')
  const cyc = c.violations.filter((v) => v.rule === 'no-circular')
  const seen = new Map<string, string[]>()
  for (const v of cyc) {
    const members = v.cycle.length > 0 ? v.cycle.slice(0, -1) : [v.from]
    const min = [...members].sort()[0] as string
    const at = members.indexOf(min)
    const canon = [...members.slice(at), ...members.slice(0, at)]
    seen.set(canon.join(' > '), canon)
  }
  const cycles = [...seen.values()].sort((a, b) => b.length - a.length || (a.join() < b.join() ? -1 : 1))
  const json: Obj = {
    config: '.dependency-cruiser.cjs',
    cruisedModules: c.modules,
    cruisedDependencies: c.dependencies,
    violationsByRule: tally(c.violations, (v) => v.rule),
    distinctCycles: cycles.length,
    longestCycle: cycles[0]?.length ?? 0,
    cycles: cycles.map((m) => m.join(' > ')),
    violations: rules.map((v) => ({ rule: v.rule, from: v.from, to: v.to })),
  }
  const byRule = desc(Object.entries(tally(c.violations, (v) => v.rule)), (e) => e[1] as number, (e) => e[0])
  const worst: Worst[] = []
  if (byRule[0] !== undefined) {
    const first = c.violations.find((v) => v.rule === byRule[0]?.[0])
    worst.push({ what: `rule with most violations (${byRule[0][0]}), first edge`, file: first?.from ?? null, line: null, value: byRule[0][1] as number })
  }
  if (cycles[0] !== undefined) worst.push({ what: 'longest import cycle', file: (cycles[0][0] as string), line: 1, value: cycles[0].length })
  return { json, worst }
}

// ------------------------------------------------------------ 8. dependencies

const SEVERITIES = ['critical', 'high', 'moderate', 'low', 'info']

function sevCounts(list: Advisory[], pick: (a: Advisory) => boolean = () => true): Obj {
  return Object.fromEntries(SEVERITIES.map((s) => [s, list.filter((a) => a.severity === s && pick(a)).length]))
}

function dependencies(inp: Inputs): { json: Obj; worst: Worst[] } {
  const projects = [...new Set(inp.directDeps.map((d) => d.project))].sort()
  const per: Obj = {}
  for (const p of projects) {
    const mine = inp.directDeps.filter((d) => d.project === p)
    per[p] = {
      total: mine.length,
      dependencies: mine.filter((d) => d.kind === 'dependencies').length,
      devDependencies: mine.filter((d) => d.kind === 'devDependencies').length,
      optionalDependencies: mine.filter((d) => d.kind === 'optionalDependencies').length,
      workspaceLinks: mine.filter((d) => d.version === null).length,
    }
  }
  const prodIds = new Set((inp.audit.prod?.advisories ?? []).map((a) => a.id))
  const adv = inp.audit.all?.advisories ?? []
  const vulns: Obj =
    inp.audit.all === null
      ? { status: 'failed' }
      : {
          source: 'pnpm audit (the registry advisory service, as of the run)',
          total: adv.length,
          reportedByPnpm: inp.audit.all.reported,
          reportedByPnpmNote: 'pnpm counts each affected version of a package; total counts each distinct advisory once',
          bySeverity: sevCounts(adv),
          productionOnly: { total: prodIds.size, bySeverity: sevCounts(adv, (a) => prodIds.has(a.id)) },
          byProject: Object.fromEntries(
            [...new Set(adv.flatMap((a) => a.projects))].sort().map((p) => [p, sevCounts(adv, (a) => a.projects.includes(p))]),
          ),
          advisories: adv.map((a) => ({ id: a.id, module: a.module, severity: a.severity, title: a.title, projects: a.projects, production: prodIds.has(a.id) })),
        }
  // Packages published in the 30 days before the lockfile's last change.
  const ref = Date.parse(inp.lockfileDate)
  const young: Obj[] = []
  if (inp.publishTimes !== null) {
    for (const d of inp.directDeps) {
      if (d.version === null) continue
      const at = inp.publishTimes[d.name]?.[d.version]
      if (at === undefined) continue
      const days = (ref - Date.parse(at)) / 86400000
      if (days <= 30) young.push({ project: d.project, name: d.name, version: d.version, published: at.slice(0, 10), daysBeforeLockfile: Math.round(days) })
    }
  }
  young.sort((a, b) => ((a['name'] as string) + (a['project'] as string) < (b['name'] as string) + (b['project'] as string) ? -1 : 1))
  const directNames = new Set(inp.directDeps.map((d) => d.name))
  const install = inp.installScripts
  const json: Obj = {
    directPerProject: per,
    distinctDirectDependencies: directNames.size,
    vulnerabilities: vulns,
    installScripts:
      install === null
        ? { status: 'failed' }
        : {
            count: install.length,
            direct: install.filter((p) => directNames.has(p.name)).map((p) => `${p.name}@${p.version}`),
            all: install.map((p) => `${p.name}@${p.version} (${p.scripts.join(', ')})`),
          },
    publishedInLast30Days:
      inp.publishTimes === null
        ? { status: 'failed' }
        : { relativeTo: `${inp.lockfileDate.slice(0, 10)}, the lockfile's last change`, directDependenciesChecked: inp.directDeps.filter((d) => d.version !== null).length, count: young.length, packages: young },
  }
  const worst: Worst[] = []
  const most = desc(Object.entries(per), (e) => (e[1] as Obj)['total'] as number, (e) => e[0])[0]
  if (most !== undefined) worst.push({ what: 'project with most direct dependencies', file: `${most[0]}/package.json`, line: 1, value: (most[1] as Obj)['total'] as number })
  const crit = adv.filter((a) => a.severity === 'critical')
  if (crit[0] !== undefined) {
    const proj = crit[0].projects[0] ?? '.'
    worst.push({ what: `critical advisory in ${crit[0].module}, reached from ${crit[0].projects.join(', ')}`, file: proj === '.' ? 'package.json' : `${proj}/package.json`, line: 1, value: crit[0].title })
  }
  return { json, worst }
}

// ------------------------------------------------------------ 9. security

function electronChecks(inp: Inputs): Obj {
  const source = inp.facts.filter((f) => f.file.kind === 'source')
  const sitesOf = (pick: (f: FileFacts) => Array<Hit & { text?: string }>, among = source): string[] =>
    sortSites(among.flatMap((f) => pick(f).map((h) => `${site(f.file.path, h.line)}${h.text !== undefined ? ` ${h.text}` : ''}`)))
  const registry = source.flatMap((f) => f.security.registryHandlers.map((h) => ({ ...h, file: f.file.path })))
  const direct = source.flatMap((f) => f.security.ipcMain.map((h) => ({ ...h, file: f.file.path })))
  const directWithArgs = direct.filter((h) => h.params > 0)
  const builder = path.join(inp.root, 'packages/desktop/electron-builder.yml')
  const builderText = fs.existsSync(builder) ? fs.readFileSync(builder, 'utf8') : ''
  const html = path.join(inp.root, 'packages/desktop/index.html')
  const htmlText = fs.existsSync(html) ? fs.readFileSync(html, 'utf8') : ''
  const csp = /http-equiv="Content-Security-Policy"[\s\S]*?content="([^"]*)"/.exec(htmlText)
  const cspText = csp === null ? '' : (csp[1] as string)
  const fuses = /^electronFuses:[\s\S]*?(?=^\S|$(?![\s\S]))/m.exec(builderText)
  const hardened = /hardenedRuntime:\s*(\w+)/.exec(builderText)
  const sqlSource = source.flatMap((f) => f.security.sqlInterpolated.map((h) => ({ f, h })))
  const sqlTests = inp.facts.filter((f) => f.file.kind !== 'source').reduce((a, f) => a + f.security.sqlInterpolated.length, 0)
  return {
    windowSettings: sitesOf((f) => f.security.webPreferences),
    fuses: { configured: fuses !== null, settings: fuses === null ? [] : fuses[0].split('\n').slice(1).map((l) => l.trim()).filter((l) => l !== '') },
    hardenedRuntime: hardened === null ? 'unset' : (hardened[1] as string),
    contentSecurityPolicy: {
      present: csp !== null,
      allowsUnsafeInline: /unsafe-inline/.test(cspText),
      allowsUnsafeEval: /unsafe-eval/.test(cspText),
      connectSrc: (/connect-src([^;]*)/.exec(cspText)?.[1] ?? '').trim(),
    },
    ipc: {
      registryChannels: registry.length,
      registryChannelsWithAValidatingCall: registry.filter((h) => h.validated).length,
      directHandlers: direct.length,
      directHandlersTakingArguments: directWithArgs.length,
      directHandlersTakingArgumentsWithAValidatingCall: directWithArgs.filter((h) => h.validated).length,
      channelsWithNoSchema:
        registry.filter((h) => !h.validated).length + directWithArgs.filter((h) => !h.validated).length,
      rule: 'a channel counts as validated when its handler calls parse, safeParse, validate*, assert* or check*',
      directHandlerSites: sortSites(direct.map((h) => `${site(h.file, h.line)} ${h.channel}`)),
      preloadSites: inp.facts.filter((f) => f.file.path.includes('/preload/')).reduce((a, f) => a + f.security.ipcRenderer.length, 0),
    },
    shellOpenCallSites: sitesOf((f) => f.security.shellOpen),
    sqlBuiltByInterpolation: {
      inSource: sqlSource.length,
      inTestsAndTooling: sqlTests,
      sites: sortSites(sqlSource.map((x) => site(x.f.file.path, x.h.line))),
    },
    evalAndNewFunction: sitesOf((f) => f.security.evalLike),
    htmlSinks: sitesOf((f) => f.security.htmlSinks),
    childProcessCallSites: sitesOf((f) => f.security.childProcess.filter((h) => h.text !== 'import')),
  }
}

function security(inp: Inputs): { json: Obj; worst: Worst[] } {
  const sg = inp.semgrep
  const semgrep: Obj =
    sg === null
      ? { status: 'failed' }
      : {
          packs: sg.packs,
          filesScanned: sg.scanned,
          partialParses: sg.errors,
          total: sg.findings.length,
          bySeverity: tally(sg.findings, (f) => f.severity),
          byRule: tally(sg.findings, (f) => f.rule),
          findings: sg.findings.map((f) => ({ rule: f.rule, severity: f.severity, at: site(f.file, f.line) })),
        }
  const leaks: Obj =
    inp.leaks === null
      ? { status: 'failed' }
      : {
          scope: 'every branch, the whole history',
          total: inp.leaks.length,
          findings: inp.leaks.map((l) => ({ rule: l.rule, at: site(l.file, l.line), fingerprint: l.fingerprint })),
        }
  const electron = electronChecks(inp)
  const json: Obj = { semgrep, gitleaks: leaks, electron }
  const worst: Worst[] = []
  const first = sg?.findings[0]
  if (first !== undefined) worst.push({ what: 'semgrep finding', file: first.file, line: first.line, value: `${first.severity} ${first.rule.split('.').pop()}` })
  const sql = (electron['sqlBuiltByInterpolation'] as Obj)['sites'] as string[]
  if (sql[0] !== undefined) {
    const [f, l] = sql[0].split(':')
    worst.push({ what: 'SQL built by interpolation (first of the count)', file: f as string, line: Number(l), value: sql.length })
  }
  return { json, worst }
}

// ------------------------------------------------------------ 10. tests

function tests(inp: Inputs): { json: Obj; worst: Worst[] } {
  const pkgs = [...new Set(inp.facts.map((f) => f.file.pkg))].sort()
  const per: Obj = {}
  for (const p of pkgs) {
    const mine = inp.facts.filter((f) => f.file.pkg === p)
    const testFiles = mine.filter((f) => f.file.kind === 'test')
    const source = mine.filter((f) => f.file.kind === 'source')
    per[p] = {
      testFiles: testFiles.length,
      testCases: testFiles.reduce((a, f) => a + f.counters.testCases, 0),
      sourceFiles: source.length,
      sourceLines: source.reduce((a, f) => a + f.lines, 0),
      testLines: testFiles.reduce((a, f) => a + f.lines, 0),
      skips: mine.reduce((a, f) => a + f.counters.skip.length, 0),
      onlys: mine.reduce((a, f) => a + f.counters.only.length, 0),
    }
  }
  const skips = hits(inp.facts, (f) => f.counters.skip)
  const onlys = hits(inp.facts, (f) => f.counters.only)
  const json: Obj = {
    perPackage: per,
    skips: { total: skips.total, sites: skips.sites },
    onlys: { total: onlys.total, sites: onlys.sites },
    coverage: {
      status: 'not measured',
      why: 'A coverage run executes the unit suite (the desktop package alone is about 3,400 tests, 15 minutes on one worker), the brief for this run forbids the full suite, and the coverage provider is not a dependency of any package. CH1 sets coverage floors from a full run at a stage end.',
    },
    mutationScore: {
      status: 'not measured',
      why: 'Stryker runs the suite once per mutant and needs its Vitest runner beside the project. CH4 (the test audit) scopes it to @aleph/org and @aleph/shared.',
    },
  }
  const worst: Worst[] = []
  const top = desc(inp.facts.filter((f) => f.counters.skip.length + f.counters.only.length > 0), (f) => f.counters.skip.length + f.counters.only.length, (f) => f.file.path)[0]
  if (top !== undefined) worst.push({ what: 'file with most skips and onlys', file: top.file.path, line: (top.counters.only[0] ?? top.counters.skip[0])?.line ?? 1, value: top.counters.skip.length + top.counters.only.length })
  return { json, worst }
}

// ------------------------------------------------------------ 11. comments

function comments(inp: Inputs): { json: Obj; worst: Worst[] } {
  const ratio = (fs_: FileFacts[]): number => {
    const code = fs_.reduce((a, f) => a + f.codeLines, 0)
    return code === 0 ? 0 : round3(fs_.reduce((a, f) => a + f.commentLines, 0) / code)
  }
  const group = (key: (f: FileFacts) => string): Obj => {
    const m = new Map<string, FileFacts[]>()
    for (const f of inp.facts) m.set(key(f), [...(m.get(key(f)) ?? []), f])
    return Object.fromEntries(
      [...m.entries()]
        .sort((a, b) => (a[0] < b[0] ? -1 : 1))
        .map(([k, v]) => [k, { codeLines: v.reduce((a, f) => a + f.codeLines, 0), commentLines: v.reduce((a, f) => a + f.commentLines, 0), commentsPerCodeLine: ratio(v) }]),
    )
  }
  const eligible = (min: number): FileFacts[] => inp.facts.filter((f) => f.file.kind === 'source' && f.codeLines >= min)
  const least = desc(eligible(200), (f) => -f.commentLines / f.codeLines, (f) => f.file.path).slice(0, 20)
  const most = desc(eligible(100), (f) => f.commentLines / f.codeLines, (f) => f.file.path).slice(0, 10)
  const row = (f: FileFacts): Obj => ({ file: f.file.path, codeLines: f.codeLines, commentLines: f.commentLines, commentsPerCodeLine: round3(f.commentLines / f.codeLines) })
  const todo = hits(inp.facts, (f) => f.counters.todo)
  const fixme = hits(inp.facts, (f) => f.counters.fixme)
  const noReason = sortSites(inp.facts.flatMap((f) => f.noReason.map((h) => `${site(f.file.path, h.line)} ${h.text}`)))
  const json: Obj = {
    todo: { total: todo.total, byPackage: todo.byPackage, sites: todo.sites },
    fixme: { total: fixme.total, byPackage: fixme.byPackage, sites: fixme.sites },
    commentsPerCodeLine: { all: ratio(inp.facts), source: ratio(inp.facts.filter((f) => f.file.kind === 'source')), test: ratio(inp.facts.filter((f) => f.file.kind === 'test')) },
    byPackage: group((f) => f.file.pkg),
    byFolder: group((f) => `${f.file.pkg}/${f.file.folder}`),
    leastCommentedSourceFiles: { rule: 'source files with 200 or more code lines, lowest ratio first', files: least.map(row) },
    mostCommentedSourceFiles: { rule: 'source files with 100 or more code lines, highest ratio first', files: most.map(row) },
    suppressionsWithNoReason: { total: noReason.length, sites: noReason },
  }
  const worst: Worst[] = []
  if (least[0] !== undefined) worst.push({ what: 'least commented large source file', file: least[0].file.path, line: 1, value: round3(least[0].commentLines / least[0].codeLines) })
  const firstTodo = todo.sites[0]
  if (firstTodo !== undefined) {
    const [f, l] = firstTodo.split(':')
    worst.push({ what: 'a TODO', file: f as string, line: Number(l), value: todo.total })
  }
  return { json, worst }
}

// ------------------------------------------------------------ 12. hotspots

/** Each source and tooling file's change count, cyclomatic sum and their product. */
function hotspotTable(inp: Inputs, cyclomatic: Fn[]): Map<string, Obj> {
  const sum = new Map<string, number>()
  for (const f of cyclomatic) sum.set(f.file, (sum.get(f.file) ?? 0) + f.value)
  const out = new Map<string, Obj>()
  for (const f of inp.files) {
    const changes = inp.changes.get(f.path) ?? 0
    const cc = sum.get(f.path) ?? 0
    out.set(f.path, { changes, cyclomatic: cc, score: changes * cc })
  }
  return out
}

function hotspots(inp: Inputs, table: Map<string, Obj>): { json: Obj; worst: Worst[] } {
  const lines = new Map(inp.facts.map((f) => [f.file.path, f.lines]))
  const rows = inp.files
    .filter((f) => f.kind === 'source')
    .map((f) => ({ file: f.path, ...(table.get(f.path) as { changes: number; cyclomatic: number; score: number }), lines: lines.get(f.path) ?? 0 }))
  const top = desc(rows, (r) => r.score, (r) => r.file)
  const json: Obj = {
    score: 'commits that changed the file (renames not followed) times the sum of its functions\' cyclomatic complexity',
    top30: top.slice(0, 30).map((r) => ({ file: r.file, changes: r.changes, cyclomatic: r.cyclomatic, lines: r.lines, score: r.score })),
    totalCommitsScanned: [...inp.changes.values()].reduce((a, b) => a + b, 0) > 0 ? 'see changes' : 'none',
  }
  delete json['totalCommitsScanned']
  const worst: Worst[] = []
  if (top[0] !== undefined) worst.push({ what: 'highest hotspot score', file: top[0].file, line: 1, value: top[0].score })
  return { json, worst }
}

// ------------------------------------------------------------ all of them

export interface Built {
  measures: Obj
  worst: Record<string, Worst[]>
}

export function build(inp: Inputs): Built {
  const metrics = inp.metrics ?? []
  const names = namesOf(metrics)
  const fnLines = functionsOf(metrics, 'max-lines-per-function', /\((\d+)\)/, names)
  const cognitive = functionsOf(metrics, 'sonarjs/cognitive-complexity', /from (\d+) to/, names)
  const cyclomatic = functionsOf(metrics, 'complexity', /complexity of (\d+)/, names)
  const table = hotspotTable(inp, cyclomatic)
  const m1 = size(inp, fnLines, table)
  const m2 = complexity(cognitive, cyclomatic)
  const m3 = typeSafety(inp)
  const m4 = lint(inp)
  const m5 = duplication(inp)
  const m6 = deadCode(inp)
  const m7 = architecture(inp)
  const m8 = dependencies(inp)
  const m9 = security(inp)
  const m10 = tests(inp)
  const m11 = comments(inp)
  const m12 = hotspots(inp, table)
  return {
    measures: {
      '01-size': m1.json,
      '02-complexity': m2.json,
      '03-type-safety': m3.json,
      '04-lint': m4.json,
      '05-duplication': m5.json,
      '06-dead-code': m6.json,
      '07-architecture': m7.json,
      '08-dependencies': m8.json,
      '09-security': m9.json,
      '10-tests': m10.json,
      '11-comments': m11.json,
      '12-hotspots': m12.json,
    },
    worst: {
      '01-size': m1.worst,
      '02-complexity': m2.worst,
      '03-type-safety': m3.worst,
      '04-lint': m4.worst,
      '05-duplication': m5.worst,
      '06-dead-code': m6.worst,
      '07-architecture': m7.worst,
      '08-dependencies': m8.worst,
      '09-security': m9.worst,
      '10-tests': m10.worst,
      '11-comments': m11.worst,
      '12-hotspots': m12.worst,
    },
  }
}

/** JSON with every object's keys in alphabetical order, so a run's text never depends on insertion order. */
export function canonical(value: Json, indent = 2): string {
  const sort = (v: Json): Json => {
    if (Array.isArray(v)) return v.map(sort)
    if (v !== null && typeof v === 'object') {
      return Object.fromEntries(
        Object.keys(v)
          .sort()
          .map((k) => [k, sort((v as Obj)[k] as Json)]),
      )
    }
    return v
  }
  return `${JSON.stringify(sort(value), null, indent)}\n`
}
