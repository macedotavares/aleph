#!/usr/bin/env -S npx tsx
// CH0's baseline (docs/plans/code-health.md): the twelve measures of the code,
// written as numbers a command reproduces.
//
//   pnpm quality:baseline                        (in packages/desktop)
//   pnpm quality:baseline --out <dir>            writes under <dir>/docs/ (the repo's docs/ when --out is absent)
//   pnpm quality:baseline --compare <dirA> <dirB>  says whether two runs wrote the same numbers
//
// It writes three files:
//   docs/quality/baseline.json         the numbers: deterministic, compared by the ratchet
//   docs/code-health-audit.md          the ledger: the same numbers, readable, plus the timings
//   docs/quality/baseline-timings.json how long each tool took: NOT deterministic, left out of any comparison
//
// The measuring tools are installed outside the repo. QUALITY_TOOLS (or
// --tools) names the directory that holds them: node_modules/.bin (eslint,
// knip, jscpd, depcruise, type-coverage), semvenv/bin/semgrep and
// bin/gitleaks. Nothing is added to any package.json and nothing is written
// into the repo's tree other than the three files above.
//
// Determinism. Every list is sorted, every path is relative to the repo root,
// and nothing in baseline.json or the ledger (apart from the marked timings
// section) reads a clock. Three measures ask a service whose data changes
// over time (the advisory database, the registry's publish dates, the
// semgrep rule packs); two runs minutes apart see the same data. The
// measured tree is `packages/` as the working tree holds it (tracked files);
// the baseline names it by its git tree hash, which equals HEAD:packages once
// that content is committed.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { git, leftOut, listFiles, packagesTree, programs, repoRoot } from './files'
import { build, canonical, type Inputs, type Json } from './measures'
import { ledger, TIMINGS_BEGIN, TIMINGS_END } from './report'
import { scanFile } from './scan'
import * as tools from './tools'

const BASELINE = 'docs/quality/baseline.json'
const LEDGER = 'docs/code-health-audit.md'
const TIMINGS = 'docs/quality/baseline-timings.json'

function args(): { out: string | null; tools: string | null; compare: [string, string] | null } {
  const argv = process.argv.slice(2)
  const get = (flag: string): string | null => {
    const i = argv.indexOf(flag)
    return i >= 0 ? (argv[i + 1] ?? null) : null
  }
  const cmp = argv.indexOf('--compare')
  return {
    out: get('--out'),
    tools: get('--tools'),
    compare: cmp >= 0 ? [argv[cmp + 1] as string, argv[cmp + 2] as string] : null,
  }
}

/** The ledger without its timings section, for comparing two runs. */
function withoutTimings(text: string): string {
  const a = text.indexOf(TIMINGS_BEGIN)
  const b = text.indexOf(TIMINGS_END)
  return a >= 0 && b > a ? text.slice(0, a) + text.slice(b + TIMINGS_END.length) : text
}

function compare(a: string, b: string): number {
  let same = true
  for (const rel of [BASELINE, LEDGER]) {
    const x = fs.readFileSync(path.join(a, rel), 'utf8')
    const y = fs.readFileSync(path.join(b, rel), 'utf8')
    const eq = rel === LEDGER ? withoutTimings(x) === withoutTimings(y) : x === y
    console.log(`${eq ? 'identical' : 'DIFFERENT'}  ${rel}${rel === LEDGER ? ' (timings section left out)' : ''}`)
    if (!eq) same = false
  }
  console.log(`left out of the comparison: ${TIMINGS}`)
  return same ? 0 : 1
}

async function main(): Promise<number> {
  const a = args()
  if (a.compare !== null) return compare(a.compare[0], a.compare[1])

  const toolsDir = a.tools ?? process.env['QUALITY_TOOLS'] ?? ''
  if (toolsDir === '' || !fs.existsSync(path.join(toolsDir, 'node_modules', '.bin', 'eslint'))) {
    console.error('QUALITY_TOOLS (or --tools) must name the directory holding the measuring tools: node_modules/.bin with eslint, knip, jscpd, depcruise and type-coverage, semvenv/bin/semgrep and bin/gitleaks. Install them outside the repo; see scripts/quality/baseline.ts.')
    return 2
  }
  const root = repoRoot()
  const outRoot = a.out === null ? root : path.resolve(a.out)
  const ctx = tools.makeCtx(root, path.resolve(toolsDir))
  const tree = packagesTree(root, ctx.scratch)
  if (tree !== git(root, ['rev-parse', 'HEAD:packages']).trim()) console.error('note: packages/ differs from HEAD; the numbers belong to the working tree, named by its tree hash.')
  const started = performance.now()
  try {
    const files = listFiles(root)
    await tools.detectVersions(ctx)

    // The syntax pass: line counts, comments, counters and the security call sites.
    const facts = (await tools.timed(ctx, 'syntax scan (TypeScript API, every file)', async () => files.map((f) => scanFile(root, f)))) ?? []
    const changes = (await tools.timed(ctx, 'git history (commits per file)', () => tools.changeCounts(ctx))) ?? new Map<string, number>()
    const metrics = await tools.timed(ctx, 'eslint: function length and complexity', () => tools.eslintMetrics(ctx, files.map((f) => f.path)))

    // The type-aware lint and the type coverage, one tsconfig program at a time.
    const progs = programs(root, files)
    const typedPrograms: Array<{ name: string; files: number; messages: tools.LintMessage[] | null }> = []
    for (const p of progs.programs) {
      const messages = await tools.timed(ctx, `eslint strict-type-checked: ${p.name}`, () => tools.eslintTyped(ctx, p.files, p.tsconfig))
      typedPrograms.push({ name: p.name, files: p.files.length, messages })
    }
    const covPlans: Array<[string, string, string]> = [
      ['api', 'packages/api', 'tsconfig.json'],
      ['desktop-main', 'packages/desktop', 'tsconfig.node.json'],
      ['desktop-renderer', 'packages/desktop', 'tsconfig.json'],
      ['embeddings', 'packages/embeddings', 'tsconfig.json'],
      ['org', 'packages/org', 'tsconfig.json'],
      ['shared', 'packages/shared', 'tsconfig.json'],
      ['site', 'packages/site', 'tsconfig.json'],
    ]
    const typeCoverage: Inputs['typeCoverage'] = []
    for (const [name, dir, tsconfig] of covPlans) {
      typeCoverage.push({ program: name, result: await tools.timed(ctx, `type-coverage: ${name}`, () => tools.typeCoverage(ctx, dir, tsconfig)) })
    }

    const jscpd = {
      source: await tools.timed(ctx, 'jscpd: source', () => tools.jscpd(ctx, 'source', { tests: false, renamed: false })),
      renamed: await tools.timed(ctx, 'jscpd: source, names and literals ignored', () => tools.jscpd(ctx, 'renamed', { tests: false, renamed: true })),
      all: await tools.timed(ctx, 'jscpd: all files', () => tools.jscpd(ctx, 'all', { tests: true, renamed: false })),
    }
    const knip = await tools.timed(ctx, 'knip', () => tools.knip(ctx))
    const cruise = await tools.timed(ctx, 'dependency-cruiser', () => tools.depcruise(ctx))
    const semgrep = await tools.timed(ctx, 'semgrep (4 rule packs)', async () => ({ ...(await tools.semgrep(ctx)), packs: tools.SEMGREP_PACKS }))
    const leaks = await tools.timed(ctx, 'gitleaks (whole history)', () => tools.gitleaks(ctx))
    const audit = {
      all: await tools.timed(ctx, 'pnpm audit', () => tools.pnpmAudit(ctx, false)),
      prod: await tools.timed(ctx, 'pnpm audit --prod', () => tools.pnpmAudit(ctx, true)),
    }
    const directDeps = tools.directDeps(ctx)
    const installScripts = await tools.timed(ctx, 'install scripts (installed packages)', async () => tools.installScripts(ctx))
    const names = [...new Set(directDeps.filter((d) => d.version !== null).map((d) => d.name))].sort()
    const publishTimes = await tools.timed(ctx, 'npm registry (publish dates of direct dependencies)', () => tools.publishTimes(ctx, names))

    const lockfileDate = git(root, ['log', '-1', '--format=%cI', '--', 'pnpm-lock.yaml']).trim()
    const inputs: Inputs = {
      root,
      files,
      facts,
      changes,
      metrics,
      typed: typedPrograms.some((p) => p.messages !== null) ? { programs: typedPrograms, unprogrammed: progs.rest.length } : null,
      typeCoverage,
      jscpd,
      knip,
      cruise,
      semgrep,
      leaks,
      audit,
      directDeps,
      installScripts,
      publishTimes,
      lockfileDate,
      packagesTree: tree,
    }
    const built = build(inputs)

    const measuredLines = facts.reduce((s, f) => s + f.lines, 0)
    const meta = {
      packagesTree: tree,
      measuredFiles: files.length,
      measuredLines,
      byKind: Object.fromEntries((['source', 'test', 'tooling'] as const).map((k) => [k, facts.filter((f) => f.file.kind === k).reduce((a, f) => a + f.lines, 0)])) as Record<string, number>,
      leftOut: leftOut(root),
      versions: ctx.versions,
      failures: ctx.failures,
    }
    const byPkg: Record<string, Json> = {}
    for (const pkg of [...new Set(files.map((f) => f.pkg))].sort()) {
      const mine = facts.filter((f) => f.file.pkg === pkg)
      byPkg[pkg] = { files: mine.length, lines: mine.reduce((s, f) => s + f.lines, 0) }
    }
    const baseline: Json = {
      schema: 1,
      about: 'CH0 baseline: scripts/quality/baseline.ts wrote this file; docs/code-health-audit.md reads it. Deterministic: two runs on one tree write the same bytes.',
      source: { packagesTree: tree },
      scope: { measuredFiles: files.length, measuredLines, byPackage: byPkg, leftOut: meta.leftOut },
      tools: ctx.versions,
      failures: ctx.failures.map((f) => ({ tool: f.tool, error: f.error.slice(0, 300) })),
      worstOffenders: Object.fromEntries(
        Object.entries(built.worst).map(([k, v]) => [k, v.map((w) => ({ what: w.what, file: w.file, line: w.line, value: w.value }))]),
      ),
      measures: built.measures,
    }

    // Timings: the one thing that differs between two runs.
    const total = (performance.now() - started) / 1000
    const timingRows = Object.entries(ctx.timings).map(([name, seconds]) => ({ name, seconds }))
    const machine = `${os.cpus().length} cores, ${Math.round(os.totalmem() / 2 ** 30)} GB, ${os.platform()} ${os.arch()}`
    const timings = { tools: timingRows, totalSeconds: total, machine }
    const timingsJson = {
      nonDeterministic: true,
      about: 'How long each tool took. These change on every run and are left out of any comparison of two runs. The ledger shows the same numbers between its timings markers.',
      machine,
      measuredAt: new Date().toISOString(),
      totalSeconds: round1(total),
      tools: timingRows.map((t) => ({ name: t.name, seconds: round1(t.seconds) })),
    }

    const write = (rel: string, text: string): void => {
      const abs = path.join(outRoot, rel)
      fs.mkdirSync(path.dirname(abs), { recursive: true })
      fs.writeFileSync(abs, text)
    }
    write(BASELINE, canonical(baseline))
    write(LEDGER, ledger(built.measures, built.worst, meta, { ...timings, tools: timingRows.map((t) => ({ name: t.name, seconds: t.seconds })) }))
    write(TIMINGS, `${JSON.stringify(timingsJson, null, 2)}\n`)
    console.log(`wrote ${BASELINE}, ${LEDGER}, ${TIMINGS} under ${outRoot} in ${total.toFixed(0)} s`)
    if (ctx.failures.length > 0) {
      for (const f of ctx.failures) console.error(`FAILED ${f.tool}: ${f.error.slice(0, 300)}`)
      return 1
    }
    return 0
  } finally {
    tools.cleanup(ctx)
  }
}

const round1 = (x: number): number => Math.round(x * 10) / 10

main().then(
  (code) => process.exit(code),
  (e: unknown) => {
    console.error(e)
    process.exit(1)
  },
)
