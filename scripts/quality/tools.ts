// The measuring tools, run against the repo. A tool the repo holds as a
// devDependency (the gates' own: eslint, knip, and from the later steps
// jscpd and dependency-cruiser) is run from there, so the baseline and the
// gate read the same version. The others come from the directory QUALITY_TOOLS
// names, installed outside the repo.
// Each runner returns what the tool said, parsed, with every path made
// relative to the repo root. The measures read these in `measures.ts`.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export interface Ctx {
  root: string
  /** The directory holding node_modules/.bin, bin/ and semvenv/. */
  tools: string
  /** A scratch directory for reports, removed when the run ends. */
  scratch: string
  /** Wall-clock seconds each tool took, by its name. Not part of the deterministic output. */
  timings: Record<string, number>
  /** What each tool reported as its version. */
  versions: Record<string, string>
  /** A tool that could not run: its name and why. */
  failures: Array<{ tool: string; error: string }>
}

export function makeCtx(root: string, tools: string): Ctx {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'aleph-quality-'))
  return { root, tools, scratch, timings: {}, versions: {}, failures: [] }
}

export function cleanup(ctx: Ctx): void {
  fs.rmSync(ctx.scratch, { recursive: true, force: true })
}

export interface Ran {
  stdout: string
  stderr: string
  status: number
}

/** The repo's own copy of a tool when it is a devDependency (the gates' versions), the tools directory's copy otherwise. */
function bin(ctx: Ctx, name: string): string {
  const own = path.join(ctx.root, 'node_modules', '.bin', name)
  return fs.existsSync(own) ? own : path.join(ctx.tools, 'node_modules', '.bin', name)
}

export function run(cmd: string, args: string[], opts: { cwd: string; env?: Record<string, string> }): Promise<Ran> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: opts.cwd, env: { ...process.env, ...opts.env }, stdio: ['ignore', 'pipe', 'pipe'] })
    const out: Buffer[] = []
    const err: Buffer[] = []
    child.stdout.on('data', (d: Buffer) => out.push(d))
    child.stderr.on('data', (d: Buffer) => err.push(d))
    child.on('error', reject)
    child.on('close', (status) => resolve({ stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8'), status: status ?? -1 }))
  })
}

/** Runs `fn`, adds its wall time to `name`'s timing, and records a failure (returning null) when it throws. */
export async function timed<T>(ctx: Ctx, name: string, fn: () => Promise<T>): Promise<T | null> {
  const t0 = performance.now()
  try {
    return await fn()
  } catch (e) {
    ctx.failures.push({ tool: name, error: e instanceof Error ? e.message : String(e) })
    return null
  } finally {
    ctx.timings[name] = (ctx.timings[name] ?? 0) + (performance.now() - t0) / 1000
  }
}

const rel = (ctx: Ctx, p: string): string => (path.isAbsolute(p) ? path.relative(ctx.root, p) : p).split(path.sep).join('/')

async function version(ctx: Ctx, name: string, cmd: string, args: string[]): Promise<void> {
  const r = await run(cmd, args, { cwd: ctx.root })
  const m = /(\d+\.\d+\.\d+)/.exec(r.stdout + r.stderr)
  ctx.versions[name] = m === null ? 'unknown' : (m[1] as string)
}

export async function detectVersions(ctx: Ctx): Promise<void> {
  await version(ctx, 'eslint', bin(ctx, 'eslint'), ['--version'])
  await version(ctx, 'knip', bin(ctx, 'knip'), ['--version'])
  await version(ctx, 'jscpd', bin(ctx, 'jscpd'), ['--version'])
  await version(ctx, 'dependency-cruiser', bin(ctx, 'depcruise'), ['--version'])
  await version(ctx, 'semgrep', path.join(ctx.tools, 'semvenv', 'bin', 'semgrep'), ['--version'])
  await version(ctx, 'gitleaks', path.join(ctx.tools, 'bin', 'gitleaks'), ['version'])
  for (const pkg of ['typescript', 'typescript-eslint', 'eslint-plugin-sonarjs', 'type-coverage']) {
    const p = path.join(ctx.tools, 'node_modules', pkg, 'package.json')
    ctx.versions[pkg] = (JSON.parse(fs.readFileSync(p, 'utf8')) as { version: string }).version
  }
  const pn = await run('pnpm', ['--version'], { cwd: ctx.root })
  ctx.versions['pnpm'] = pn.stdout.trim()
}

// ---------------------------------------------------------------- ESLint

export interface LintMessage {
  file: string
  line: number
  rule: string | null
  severity: number
  message: string
}

function eslintEnv(ctx: Ctx, mode: string, tsconfig?: string): Record<string, string> {
  const env: Record<string, string> = {
    QUALITY_TOOLS: ctx.tools,
    QUALITY_ESLINT_MODE: mode,
    NODE_OPTIONS: '--max-old-space-size=6144',
  }
  if (tsconfig !== undefined) env['QUALITY_TSCONFIG'] = path.join(ctx.root, tsconfig)
  return env
}

async function eslint(ctx: Ctx, mode: string, files: string[], tsconfig?: string): Promise<LintMessage[]> {
  if (files.length === 0) return []
  const out = path.join(ctx.scratch, `eslint-${mode}-${tsconfig?.replace(/\W/g, '_') ?? 'all'}.json`)
  // The gate's frozen violations (eslint-suppressions.json) stay out of a count: an empty list stands in for it.
  const none = path.join(ctx.scratch, 'no-suppressions.json')
  fs.writeFileSync(none, '{}\n')
  const r = await run(bin(ctx, 'eslint'), ['-c', 'scripts/quality/measure-eslint.config.mjs', '--suppressions-location', none, '-f', 'json', '-o', out, '--no-warn-ignored', ...files], {
    cwd: ctx.root,
    env: eslintEnv(ctx, mode, tsconfig),
  })
  if (r.status === 2 || !fs.existsSync(out)) throw new Error(`eslint ${mode} ${tsconfig ?? ''} failed: ${(r.stderr || r.stdout).slice(0, 600)}`)
  const results = JSON.parse(fs.readFileSync(out, 'utf8')) as Array<{
    filePath: string
    messages: Array<{ ruleId: string | null; severity: number; message: string; line?: number; fatal?: boolean }>
  }>
  const msgs: LintMessage[] = []
  for (const res of results) {
    for (const m of res.messages) {
      // With noInlineConfig on, ESLint notes each eslint-disable comment it ignored. Those are no violation.
      if (m.ruleId === null && m.fatal !== true) continue
      msgs.push({ file: rel(ctx, res.filePath), line: m.line ?? 0, rule: m.ruleId, severity: m.severity, message: m.message })
    }
  }
  return msgs
}

export const eslintMetrics = (ctx: Ctx, files: string[]): Promise<LintMessage[]> => eslint(ctx, 'metrics', files)
export const eslintTyped = (ctx: Ctx, files: string[], tsconfig: string): Promise<LintMessage[]> => eslint(ctx, 'typed', files, tsconfig)

// ---------------------------------------------------------------- type-coverage

export interface TypeCoverage {
  correct: number
  total: number
  /** Each identifier the strict mode counts as untyped, by file. */
  untyped: Array<{ file: string; line: number; text: string }>
}

export async function typeCoverage(ctx: Ctx, pkgDir: string, tsconfig: string): Promise<TypeCoverage> {
  const r = await run(bin(ctx, 'type-coverage'), ['-p', tsconfig, '--strict', '--detail', '--show-relative-path'], { cwd: path.join(ctx.root, pkgDir) })
  const summary = /\((\d+) \/ (\d+)\) [\d.]+%/.exec(r.stdout)
  if (summary === null) throw new Error(`type-coverage ${pkgDir}/${tsconfig}: no summary in ${r.stdout.slice(-300)} ${r.stderr.slice(0, 300)}`)
  const untyped: TypeCoverage['untyped'] = []
  for (const line of r.stdout.split('\n')) {
    const m = /^(.+?):(\d+):\d+: (.*)$/.exec(line)
    if (m !== null) untyped.push({ file: `${pkgDir}/${m[1] as string}`, line: Number(m[2]), text: m[3] as string })
  }
  untyped.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line))
  return { correct: Number(summary[1]), total: Number(summary[2]), untyped }
}

// ---------------------------------------------------------------- jscpd

export interface Clone {
  a: { file: string; start: number; end: number }
  b: { file: string; start: number; end: number }
  lines: number
  tokens: number
  kind: string
}

export interface JscpdResult {
  clones: Clone[]
  duplicatedLines: number
  lines: number
  files: number
}

/** What a run over every file, tests included, still leaves out: build output. The gate's own ignore list (`.jscpd.json`) adds the tests and the generated files. */
const JSCPD_IGNORE_BASE = ['**/node_modules/**', '**/dist/**', '**/out/**', '**/release/**', '**/build/**', '**/test-results/**']

export async function jscpd(ctx: Ctx, label: string, opts: { tests: boolean; renamed: boolean }): Promise<JscpdResult> {
  const outDir = path.join(ctx.scratch, `jscpd-${label}`)
  // The gate's configuration (.jscpd.json: paths, formats, tokens, ignore list) with the report written as JSON.
  const args = ['--config', '.jscpd.json', '--reporters', 'json,silent', '--output', outDir, '--no-colors']
  if (opts.tests) args.push('--ignore', JSCPD_IGNORE_BASE.join(','))
  if (opts.renamed) args.push('--ignore-identifiers', '--ignore-literals')
  const r = await run(bin(ctx, 'jscpd'), args, { cwd: ctx.root })
  const report = path.join(outDir, 'jscpd-report.json')
  if (!fs.existsSync(report)) throw new Error(`jscpd ${label} failed: ${(r.stderr || r.stdout).slice(0, 500)}`)
  const d = JSON.parse(fs.readFileSync(report, 'utf8')) as {
    statistics: { total: { duplicatedLines: number; lines: number; sources: number } }
    duplicates: Array<{
      firstFile: { name: string; start: number; end: number }
      secondFile: { name: string; start: number; end: number }
      lines: number
      tokens?: number
      kind?: string
    }>
  }
  const clones: Clone[] = d.duplicates.map((c) => ({
    a: { file: `packages/${c.firstFile.name}`, start: c.firstFile.start, end: c.firstFile.end },
    b: { file: `packages/${c.secondFile.name}`, start: c.secondFile.start, end: c.secondFile.end },
    lines: c.lines,
    tokens: c.tokens ?? 0,
    kind: c.kind ?? 'exact',
  }))
  const key = (c: Clone): string => `${c.a.file}:${String(c.a.start).padStart(7, '0')}|${c.b.file}:${String(c.b.start).padStart(7, '0')}`
  clones.sort((x, y) => (key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : 0))
  return { clones, duplicatedLines: d.statistics.total.duplicatedLines, lines: d.statistics.total.lines, files: d.statistics.total.sources }
}

// ---------------------------------------------------------------- knip

/** Every kind of issue knip reports and `knip.json` can give a severity (`rules`). */
export const KNIP_KINDS = [
  'files',
  'exports',
  'types',
  'dependencies',
  'devDependencies',
  'unlisted',
  'unresolved',
  'binaries',
  'duplicates',
  'enumMembers',
  'namespaceMembers',
  'nsExports',
  'nsTypes',
  'optionalPeerDependencies',
  'subpaths',
  'catalog',
  'catalogReferences',
] as const

export interface KnipIssue {
  kind: (typeof KNIP_KINDS)[number]
  file: string
  line: number
  name: string
}

export async function knip(ctx: Ctx): Promise<KnipIssue[]> {
  const r = await run(bin(ctx, 'knip'), ['--reporter', 'json', '--no-progress', '--no-exit-code'], { cwd: ctx.root })
  const start = r.stdout.indexOf('{"issues"')
  if (start < 0) throw new Error(`knip printed no report: ${(r.stderr || r.stdout).slice(0, 500)}`)
  const d = JSON.parse(r.stdout.slice(start)) as { issues: Array<Record<string, unknown> & { file: string }> }
  const kinds = KNIP_KINDS
  const out: KnipIssue[] = []
  for (const it of d.issues) {
    for (const kind of kinds) {
      const list = it[kind] as unknown[] | undefined
      if (list === undefined) continue
      for (const x of list as unknown[]) {
        // A duplicate export is a group of names, written as an array.
        if (Array.isArray(x)) {
          const group = x as Array<{ name: string; line?: number }>
          out.push({ kind, file: it.file, line: group[0]?.line ?? 0, name: group.map((g) => g.name).join('|') })
        } else {
          const e = x as { name: string; line?: number }
          out.push({ kind, file: it.file, line: e.line ?? 0, name: e.name })
        }
      }
    }
  }
  out.sort((a, b) => (a.kind + a.file + String(a.line).padStart(7, '0') + a.name < b.kind + b.file + String(b.line).padStart(7, '0') + b.name ? -1 : 1))
  return out
}

// ---------------------------------------------------------------- dependency-cruiser

export interface Violation {
  rule: string
  from: string
  to: string
  /** For a cycle: its members in order. */
  cycle: string[]
}

export interface Cruise {
  modules: number
  dependencies: number
  violations: Violation[]
}

export async function depcruise(ctx: Ctx): Promise<Cruise> {
  const r = await run(bin(ctx, 'depcruise'), ['packages', '--config', '.dependency-cruiser.cjs', '--output-type', 'json'], { cwd: ctx.root })
  if (!r.stdout.startsWith('{')) throw new Error(`depcruise printed no report: ${(r.stderr || r.stdout).slice(0, 500)}`)
  const d = JSON.parse(r.stdout) as {
    summary: {
      totalCruised: number
      totalDependenciesCruised: number
      violations: Array<{ rule: { name: string }; from: string; to: string; cycle?: Array<{ name: string }> }>
    }
  }
  const violations: Violation[] = d.summary.violations.map((v) => ({ rule: v.rule.name, from: v.from, to: v.to, cycle: (v.cycle ?? []).map((c) => c.name) }))
  violations.sort((a, b) => (a.rule + a.from + a.to < b.rule + b.from + b.to ? -1 : 1))
  return { modules: d.summary.totalCruised, dependencies: d.summary.totalDependenciesCruised, violations }
}

// ---------------------------------------------------------------- semgrep

export interface SemgrepFinding {
  rule: string
  severity: string
  file: string
  line: number
}

export const SEMGREP_PACKS = ['p/typescript', 'p/javascript', 'p/nodejs', 'p/owasp-top-ten']

export async function semgrep(ctx: Ctx): Promise<{ findings: SemgrepFinding[]; errors: number; scanned: number }> {
  const out = path.join(ctx.scratch, 'semgrep.json')
  const args = ['scan', ...SEMGREP_PACKS.flatMap((p) => ['--config', p]), '--metrics', 'off', '--disable-version-check', '--json', '--quiet', '-o', out]
  for (const ex of ['node_modules', 'dist', 'out', 'release', 'build', 'test-results', 'eval-results', '.astro']) args.push('--exclude', ex)
  args.push('packages')
  const r = await run(path.join(ctx.tools, 'semvenv', 'bin', 'semgrep'), args, { cwd: ctx.root })
  if (!fs.existsSync(out)) throw new Error(`semgrep failed: ${(r.stderr || r.stdout).slice(0, 500)}`)
  const d = JSON.parse(fs.readFileSync(out, 'utf8')) as {
    results: Array<{ check_id: string; path: string; start: { line: number }; extra: { severity: string } }>
    errors: unknown[]
    paths: { scanned: string[] }
  }
  const findings = d.results.map((x) => ({ rule: x.check_id, severity: x.extra.severity, file: rel(ctx, x.path), line: x.start.line }))
  findings.sort((a, b) => (a.file + String(a.line).padStart(7, '0') + a.rule < b.file + String(b.line).padStart(7, '0') + b.rule ? -1 : 1))
  return { findings, errors: d.errors.length, scanned: d.paths.scanned.length }
}

// ---------------------------------------------------------------- gitleaks

export interface Leak {
  rule: string
  file: string
  line: number
  fingerprint: string
}

export async function gitleaks(ctx: Ctx): Promise<Leak[]> {
  const out = path.join(ctx.scratch, 'gitleaks.json')
  await run(path.join(ctx.tools, 'bin', 'gitleaks'), ['git', '.', '--log-opts=--all', '--redact', '--report-format', 'json', '--report-path', out, '--exit-code', '0', '--no-banner'], { cwd: ctx.root })
  if (!fs.existsSync(out)) throw new Error('gitleaks wrote no report')
  const d = JSON.parse(fs.readFileSync(out, 'utf8')) as Array<{ RuleID: string; File: string; StartLine: number; Fingerprint: string }>
  const leaks = d.map((x) => ({ rule: x.RuleID, file: x.File, line: x.StartLine, fingerprint: x.Fingerprint }))
  leaks.sort((a, b) => (a.fingerprint < b.fingerprint ? -1 : 1))
  return leaks
}

// ---------------------------------------------------------------- pnpm audit

export interface Advisory {
  id: number
  module: string
  severity: string
  title: string
  /** The workspace projects whose dependency paths reach it ('.' is the root). */
  projects: string[]
}

export interface AuditResult {
  advisories: Advisory[]
  /** The service's own summary, which counts each affected version of a package once. */
  reported: Record<string, number>
}

export async function pnpmAudit(ctx: Ctx, prodOnly: boolean): Promise<AuditResult> {
  const r = await run('pnpm', ['audit', '--json', ...(prodOnly ? ['--prod'] : [])], { cwd: ctx.root })
  if (!r.stdout.trim().startsWith('{')) throw new Error(`pnpm audit printed no report: ${(r.stderr || r.stdout).slice(0, 400)}`)
  const d = JSON.parse(r.stdout) as {
    advisories: Record<string, { id: number; module_name: string; severity: string; title: string; findings: Array<{ paths: string[] }> }>
    metadata: { vulnerabilities: Record<string, number> }
  }
  const out: Advisory[] = []
  for (const a of Object.values(d.advisories)) {
    const projects = new Set<string>()
    for (const f of a.findings) for (const p of f.paths) projects.add((p.split('>')[0] as string).trim().replace(/__/g, '/'))
    out.push({ id: a.id, module: a.module_name, severity: a.severity, title: a.title, projects: [...projects].sort() })
  }
  out.sort((a, b) => a.id - b.id)
  return { advisories: out, reported: d.metadata.vulnerabilities }
}

// ---------------------------------------------------------------- dependencies

export interface DirectDep {
  project: string
  name: string
  kind: 'dependencies' | 'devDependencies' | 'optionalDependencies'
  specifier: string
  /** The version the lockfile resolves, or null for a workspace link. */
  version: string | null
}

/** Every direct dependency of every workspace project, from the lockfile's importers section. */
export function directDeps(ctx: Ctx): DirectDep[] {
  const lines = fs.readFileSync(path.join(ctx.root, 'pnpm-lock.yaml'), 'utf8').split('\n')
  const out: DirectDep[] = []
  let inImporters = false
  let project = ''
  let kind: DirectDep['kind'] | null = null
  let name = ''
  let specifier = ''
  for (const line of lines) {
    if (/^importers:/.test(line)) {
      inImporters = true
      continue
    }
    if (!inImporters) continue
    if (/^\S/.test(line)) break
    let m = /^ {2}(\S.*):$/.exec(line)
    if (m !== null) {
      project = (m[1] as string).replace(/^'|'$/g, '')
      kind = null
      continue
    }
    m = /^ {4}(dependencies|devDependencies|optionalDependencies):$/.exec(line)
    if (m !== null) {
      kind = m[1] as DirectDep['kind']
      continue
    }
    m = /^ {6}(.+):$/.exec(line)
    if (m !== null && kind !== null) {
      name = (m[1] as string).replace(/^'|'$/g, '')
      continue
    }
    m = /^ {8}specifier: (.+)$/.exec(line)
    if (m !== null) {
      specifier = (m[1] as string).replace(/^'|'$/g, '')
      continue
    }
    m = /^ {8}version: (.+)$/.exec(line)
    if (m !== null && kind !== null) {
      const v = (m[1] as string).replace(/^'|'$/g, '')
      out.push({ project, name, kind, specifier, version: v.startsWith('link:') ? null : (v.split('(')[0] as string) })
    }
  }
  return out
}

/** Packages in the installed tree with an install, preinstall or postinstall script. */
export function installScripts(ctx: Ctx): Array<{ name: string; version: string; scripts: string[] }> {
  const store = path.join(ctx.root, 'node_modules', '.pnpm')
  const out: Array<{ name: string; version: string; scripts: string[] }> = []
  for (const entry of fs.readdirSync(store)) {
    const inner = path.join(store, entry, 'node_modules')
    if (!fs.existsSync(inner)) continue
    // The entry is `name@version`, with a scope's slash written `+` and a peer suffix after.
    const m = /^(@[^+]+\+[^@]+|[^@]+)@/.exec(entry)
    if (m === null) continue
    const pkgName = (m[1] as string).replace('+', '/')
    const dir = path.join(inner, ...pkgName.replace(/\+/g, '/').split('/'))
    const pj = path.join(dir, 'package.json')
    if (!fs.existsSync(pj)) continue
    try {
      const j = JSON.parse(fs.readFileSync(pj, 'utf8')) as { name?: string; version?: string; scripts?: Record<string, string> }
      const found = ['preinstall', 'install', 'postinstall'].filter((s) => j.scripts?.[s] !== undefined)
      if (found.length > 0) out.push({ name: j.name ?? pkgName, version: j.version ?? '', scripts: found })
    } catch {
      // A package.json that does not parse is not an install script; the entry is skipped.
    }
  }
  const seen = new Set<string>()
  return out
    .filter((p) => {
      const k = `${p.name}@${p.version}`
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
    .sort((a, b) => (a.name + a.version < b.name + b.version ? -1 : 1))
}

/** When each version of a package was published, from the registry. */
export async function publishTimes(ctx: Ctx, names: string[]): Promise<Record<string, Record<string, string>>> {
  const out: Record<string, Record<string, string>> = {}
  const queue = [...names]
  const worker = async (): Promise<void> => {
    for (;;) {
      const name = queue.shift()
      if (name === undefined) return
      const r = await run('npm', ['view', name, 'time', '--json'], { cwd: ctx.scratch })
      if (!r.stdout.trim().startsWith('{')) throw new Error(`npm view ${name} time: ${(r.stderr || r.stdout).slice(0, 300)}`)
      out[name] = JSON.parse(r.stdout) as Record<string, string>
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker))
  return out
}

// ---------------------------------------------------------------- git history

/** How many commits changed each file (renames not followed), over the history HEAD reaches. */
export async function changeCounts(ctx: Ctx): Promise<Map<string, number>> {
  const r = await run('git', ['log', '--no-renames', '--format=', '--name-only', 'HEAD', '--', 'packages'], { cwd: ctx.root })
  const counts = new Map<string, number>()
  for (const line of r.stdout.split('\n')) {
    if (line === '') continue
    counts.set(line, (counts.get(line) ?? 0) + 1)
  }
  return counts
}
