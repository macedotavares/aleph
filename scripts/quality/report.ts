// The readable half of the baseline: docs/code-health-audit.md, the fourth
// ledger (docs/plans/code-health.md). It is rewritten whole on every run from
// the same numbers as baseline.json. Its only part that changes between two
// runs on one tree is the timings section, between the two marker lines.
import { GATES_SECTION } from './gates-section'
import type { Json, Worst } from './measures'

type Obj = { [key: string]: Json }

export const TIMINGS_BEGIN = '<!-- timings:begin (not deterministic: the comparison leaves this section out) -->'
export const TIMINGS_END = '<!-- timings:end -->'

const n = (v: Json | undefined): string => (typeof v === 'number' ? v.toLocaleString('en-GB') : String(v ?? ''))
const o = (v: Json | undefined): Obj => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const a = (v: Json | undefined): Json[] => (Array.isArray(v) ? v : [])
const code = (s: string): string => `\`${s}\``

function table(head: string[], rows: string[][]): string {
  if (rows.length === 0) return '_none_\n'
  const line = (cells: string[]): string => `| ${cells.join(' | ')} |`
  return [line(head), line(head.map(() => '---')), ...rows.map(line)].join('\n') + '\n'
}

function entries(v: Json | undefined): Array<[string, Json]> {
  return Object.entries(o(v))
}

const sites = (list: Json | undefined, max: number): string => {
  const l = a(list).map(String)
  const shown = l.slice(0, max).map(code).join(', ')
  return l.length > max ? `${shown}, and ${l.length - max} more in baseline.json` : shown
}

function worstLine(w: Worst): string {
  const where = w.file === null ? '' : ` ${code(w.line === null ? w.file : `${w.file}:${w.line}`)}`
  return `${w.what}${where}: ${typeof w.value === 'number' ? w.value.toLocaleString('en-GB') : w.value}`
}

export interface Meta {
  packagesTree: string
  measuredFiles: number
  measuredLines: number
  byKind: Record<string, number>
  leftOut: Record<string, number>
  versions: Record<string, string>
  failures: Array<{ tool: string; error: string }>
}

export interface Timings {
  tools: Array<{ name: string; seconds: number }>
  totalSeconds: number
  machine: string
}

/** Imports that break a layering rule: every violation but a cycle. */
function layering(ar: Record<string, Json>): number {
  return Object.entries(o(ar['violationsByRule'])).reduce((sum, [rule, count]) => (rule === 'no-circular' ? sum : sum + (count as number)), 0)
}

export function ledger(measures: Obj, worst: Record<string, Worst[]>, meta: Meta, timings: Timings): string {
  const m = (k: string): Obj => o(measures[k])
  const out: string[] = []
  const p = (s: string): void => {
    out.push(s)
  }

  p('# Code health ledger')
  p('')
  p(
    'The fourth ledger, beside the architecture audit, the design system and the efficiency audit. It holds the twelve measures of `docs/plans/code-health.md` as one run of `pnpm quality:baseline` (in `packages/desktop`) wrote them. The numbers are in `docs/quality/baseline.json`, which CH1\'s ratchet compares against. This file is written whole by the script: change nothing here by hand.',
  )
  p('')
  p(`Measured: ${n(meta.measuredFiles)} TypeScript files, ${n(meta.measuredLines)} lines (${Object.entries(meta.byKind).map(([k, v]) => `${n(v)} ${k}`).join(', ')}), under \`packages/\` (declaration files, JavaScript, Astro pages and the phone's Swift are left out). The tree is \`packages/\` at git tree \`${meta.packagesTree.slice(0, 12)}\`. Two runs on one tree write the same baseline and the same ledger; only the timings section at the end differs.`)
  p('')
  p('Tools and versions: ' + Object.entries(meta.versions).map(([k, v]) => `${k} ${v}`).join(', ') + '.')
  p('')
  if (meta.failures.length > 0) {
    p('**A tool failed in this run**, so its measure is missing below:')
    p('')
    for (const f of meta.failures) p(`- ${f.tool}: ${f.error.replace(/\s+/g, ' ').slice(0, 200)}`)
    p('')
  }

  // ---- summary
  p('## The twelve measures at a glance')
  p('')
  const size = m('01-size')
  const cx = m('02-complexity')
  const ty = m('03-type-safety')
  const li = m('04-lint')
  const du = m('05-duplication')
  const dc = m('06-dead-code')
  const ar = m('07-architecture')
  const de = m('08-dependencies')
  const se = m('09-security')
  const te = m('10-tests')
  const co = m('11-comments')
  const ho = m('12-hotspots')
  const w = (k: string): string => (worst[k] ?? []).map(worstLine).join('<br>')
  p(
    table(
      ['#', 'Measure', 'Headline', 'Worst offender'],
      [
        ['1', 'Size', `${n(o(size['filesOver2000'])['count'])} files over 2,000 lines, ${n(o(size['total'])['over1000'])} over 1,000, ${n(o(size['total'])['over500'])} over 500; ${n(o(size['functionsOver100Lines'])['count'])} functions over 100 lines`, w('01-size')],
        ['2', 'Complexity', `${n(o(cx['cognitiveOver15'])['count'])} functions over cognitive 15; ${n(o(cx['cyclomaticOver20'])['count'])} over cyclomatic 20`, w('02-complexity')],
        ['3', 'Type safety', entries(ty['typeCoverageStrict']).map(([k, v]) => `${k} ${n(o(v)['percent'])}%`).join(', ') + `; ${n(o(o(ty['counters'])['asAny'])['total'])} \`as any\`, ${n(o(o(ty['counters'])['asUnknownAs'])['total'])} \`as unknown as\``, w('03-type-safety')],
        ['4', 'Lint', `${n(li['total'])} violations of strict-type-checked, ${n(Object.keys(o(li['byRule'])).length)} rules`, w('04-lint')],
        ['5', 'Duplication', `${n(o(du['source'])['percent'])}% of source lines, ${n(o(du['source'])['clones'])} clones (${n(o(du['allFiles'])['percent'])}%, ${n(o(du['allFiles'])['clones'])} clones with tests)`, w('05-duplication')],
        ['6', 'Dead code', `${n(o(dc['counts'])['files'])} unused files, ${n(o(dc['counts'])['exports'])} unused exports, ${n(o(dc['counts'])['types'])} unused types, ${n(o(dc['counts'])['dependencies'])} unused dependencies`, w('06-dead-code')],
        ['7', 'Architecture', `${n(layering(ar))} imports against the layering rules (${n(o(ar['violationsByRule'])['components-not-services'] ?? 0)} components import the data service), ${n(ar['distinctCycles'])} import cycles`, w('07-architecture')],
        ['8', 'Dependencies', `${n(de['distinctDirectDependencies'])} direct; ${n(o(de['vulnerabilities'])['total'])} known advisories (${n(o(o(de['vulnerabilities'])['productionOnly'])['total'])} production); ${n(o(de['installScripts'])['count'])} with install scripts; ${n(o(de['publishedInLast30Days'])['count'])} published in the 30 days before the lockfile`, w('08-dependencies')],
        ['9', 'Security', `${n(o(se['semgrep'])['total'])} semgrep findings; ${n(o(se['gitleaks'])['total'])} gitleaks hits; ${n(o(o(se['electron'])['ipc'])['channelsWithNoSchema'])} IPC channels with no schema; ${n(o(o(se['electron'])['sqlBuiltByInterpolation'])['inSource'])} SQL call sites built by interpolation`, w('09-security')],
        ['10', 'Tests', `${n(Object.values(o(te['perPackage'])).reduce<number>((s, v) => s + (o(v)['testCases'] as number), 0))} test cases; ${n(o(te['skips'])['total'])} skips, ${n(o(te['onlys'])['total'])} onlys; coverage and mutation not measured`, w('10-tests')],
        ['11', 'Comments', `${n(o(co['todo'])['total'])} TODO, ${n(o(co['fixme'])['total'])} FIXME; ${n(o(co['commentsPerCodeLine'])['source'])} comment lines per code line in source; ${n(o(co['suppressionsWithNoReason'])['total'])} suppressions with no reason`, w('11-comments')],
        ['12', 'Hotspots', 'the files that are large, complex and changed often', w('12-hotspots')],
      ],
    ),
  )

  // ---- sizing
  p('## The sizing for the burn-down (CH3)')
  p('')
  const big = o(size['filesOver2000'])
  p(
    `**${n(big['count'])} files are over 2,000 lines** (${n(big['source'])} source, ${n(Number(big['count']) - Number(big['source']))} test). At one file a session, that is the number of sessions CH3's step 4 holds. In hotspot order, the first to split first (hotspot is the file's commit count times the sum of its functions' cyclomatic complexity):`,
  )
  p('')
  p(
    table(
      ['Order', 'File', 'Lines', 'Kind', 'Commits', 'Cyclomatic sum', 'Hotspot'],
      a(big['inHotspotOrder']).map((r, i) => {
        const x = o(r)
        return [String(i + 1), code(String(x['file'])), n(x['lines']), String(x['kind']), n(x['changes']), n(x['cyclomatic']), n(x['hotspot'])]
      }),
    ),
  )
  p(`A file of 2,000 lines is about 27,000 tokens and one of 4,500 about 60,000, at roughly 13 tokens a line.`)
  p('')

  // ---- 1
  p('## 1. Size')
  p('')
  p(
    table(
      ['Package', 'Files', 'Lines', '> 500', '> 1,000', '> 2,000'],
      entries(size['byPackage']).map(([k, v]) => [k, n(o(v)['files']), n(o(v)['lines']), n(o(v)['over500']), n(o(v)['over1000']), n(o(v)['over2000'])]),
    ),
  )
  p(
    table(
      ['Folder', 'Files', 'Lines', '> 500', '> 1,000', '> 2,000'],
      entries(size['byFolder']).map(([k, v]) => [code(k), n(o(v)['files']), n(o(v)['lines']), n(o(v)['over500']), n(o(v)['over1000']), n(o(v)['over2000'])]),
    ),
  )
  p('The 20 largest files:')
  p('')
  p(table(['File', 'Lines', 'Kind'], a(size['largest20']).map((r) => [code(String(o(r)['file'])), n(o(r)['lines']), String(o(r)['kind'])])))
  const fn = o(size['functionsOver100Lines'])
  p(`Functions over 100 lines: ${n(fn['count'])} (${entries(fn['byPackage']).map(([k, v]) => `${k} ${n(v)}`).join(', ')}). The 10 longest, the first 30 in baseline.json:`)
  p('')
  p(table(['Function', 'Where', 'Lines'], a(fn['worst30']).slice(0, 10).map((r) => [String(o(r)['name']), code(`${o(r)['file']}:${o(r)['line']}`), n(o(r)['value'])])))

  // ---- 2
  p('## 2. Complexity')
  p('')
  for (const [key, label] of [['cognitiveOver15', 'Cognitive complexity over 15 (SonarSource\'s measure)'], ['cyclomaticOver20', 'Cyclomatic complexity over 20']] as const) {
    const c = o(cx[key])
    p(`${label}: ${n(c['count'])} functions (${entries(c['byPackage']).map(([k, v]) => `${k} ${n(v)}`).join(', ')}). The 10 worst:`)
    p('')
    p(table(['Function', 'Where', 'Score'], a(c['worst30']).slice(0, 10).map((r) => [String(o(r)['name']), code(`${o(r)['file']}:${o(r)['line']}`), n(o(r)['value'])])))
  }

  // ---- 3
  p('## 3. Type safety')
  p('')
  p('Type coverage is `type-coverage --strict` per tsconfig program, run from each package, so a program counts only its own package\'s files. Strict mode counts `any`, assertions (`as X`) and non-null `!` as untyped.')
  p('')
  p(table(['Program', 'Coverage', 'Typed / total identifiers', 'Untyped'], entries(ty['typeCoverageStrict']).map(([k, v]) => [k, `${n(o(v)['percent'])}%`, `${n(o(v)['correctIdentifiers'])} / ${n(o(v)['totalIdentifiers'])}`, n(o(v)['untyped'])])))
  const ctr = o(ty['counters'])
  const rows = (keys: Array<[string, string]>): string[][] =>
    keys.map(([k, label]) => {
      const c = o(ctr[k])
      const bp = entries(c['byPackage'])
        .filter(([, v]) => v !== 0)
        .map(([pk, v]) => `${pk} ${n(v)}`)
        .join(', ')
      const bk = o(c['byKind'])
      return [label, n(c['total']), `${n(bk['source'] ?? 0)} / ${n(bk['test'] ?? 0)} / ${n(bk['tooling'] ?? 0)}`, bp]
    })
  p('Counters (the baseline lists the file and line of each, except the two marked):')
  p('')
  p(
    table(
      ['Counter', 'Total', 'Source / test / tooling', 'By package'],
      rows([
        ['asAny', '`as any`'],
        ['asUnknownAs', '`as unknown as T`'],
        ['angleAny', '`<any>x`'],
        ['tsIgnore', '`@ts-ignore`'],
        ['tsExpectError', '`@ts-expect-error`'],
        ['tsNocheck', '`@ts-nocheck`'],
        ['eslintDisable', '`eslint-disable`'],
        ['nonNullAssertions', 'non-null `!` (per-file counts only)'],
        ['explicitAnyKeywords', 'the `any` keyword anywhere (per-file counts only)'],
        ['emptyCatch', '`catch` with no statement'],
        ['testSkips', 'skipped or todo tests'],
        ['testOnlys', '`.only` tests'],
      ]),
    ),
  )
  const ec = o(ctr['emptyCatch'])
  p(`Empty \`catch\` blocks: ${n(ec['total'])}, of which ${n(ec['withoutAnyText'])} hold no comment either. The plan's rule is that a catch rethrows, logs or carries a reason. Sites: ${sites(ec['sites'], 12)}.`)
  p('')
  p(`\`as any\` sites: ${sites(o(ctr['asAny'])['sites'], 20)}.`)
  p('')
  p(`\`@ts-expect-error\` sites: ${sites(o(ctr['tsExpectError'])['sites'], 10)}. \`eslint-disable\` sites: ${sites(o(ctr['eslintDisable'])['sites'], 12)}.`)
  p('')
  p('Files with the most untyped identifiers (strict mode):')
  p('')
  p(table(['File', 'Untyped'], a(ty['untypedIdentifiersTop20Files']).slice(0, 10).map((r) => [code(String(o(r)['file'])), n(o(r)['count'])])))
  p('Files with the most non-null `!`:')
  p('')
  p(table(['File', 'Count'], a(o(ctr['nonNullAssertions'])['worstFiles']).slice(0, 10).map((r) => [code(String(o(r)['file'])), n(o(r)['count'])])))

  // ---- 4
  p('## 4. Lint')
  p('')
  p(`typescript-eslint \`strictTypeChecked\` with ESLint's recommended rules, one run per tsconfig program, inline \`eslint-disable\` comments ignored. ${n(li['filesWithNoProgram'])} files belong to no tsconfig (the end-to-end specs, the audit harness, test helpers) and are not linted here. ${n(li['parseErrors'])} files did not parse.`)
  p('')
  p(table(['Program', 'Files linted', 'Violations'], entries(li['programs']).map(([k, v]) => [k, n(o(v)['files']), n(o(v)['violations'])])))
  p(table(['Package', 'Violations', 'Its top rules'], entries(li['byPackage']).map(([k, v]) => [k, n(o(v)['violations']), a(o(v)['topRules']).slice(0, 4).map((r) => `${code(String(o(r)['rule']))} ${n(o(r)['count'])}`).join(', ')])))
  p('The 15 rules with the most violations:')
  p('')
  const ruleRows = entries(li['byRule']).sort((x, y) => (o(y[1])['count'] as number) - (o(x[1])['count'] as number) || (x[0] < y[0] ? -1 : 1)).slice(0, 15)
  p(table(['Rule', 'Violations', 'Files', 'First site'], ruleRows.map(([k, v]) => [code(k), n(o(v)['count']), n(o(v)['files']), code(String(o(v)['firstSite']))])))
  p('The 10 files with the most violations (the first line a violation sits on):')
  p('')
  p(table(['File', 'Violations', 'First line'], a(li['worst20Files']).slice(0, 10).map((r) => [code(String(o(r)['file'])), n(o(r)['violations']), n(o(r)['firstLine'])])))

  // ---- 5
  p('## 5. Duplication')
  p('')
  p(String(du['settings']) + '.')
  p('')
  p(
    table(
      ['Scope', 'Duplicated', 'Clones', 'Lines scanned', 'Across packages'],
      [['source', 'sourceRenamed', 'allFiles'].map((k) => {
        const s = o(du[k])
        return [k, `${n(s['percent'])}% (${n(s['duplicatedLines'])} lines)`, n(s['clones']), n(s['scannedLines']), n(s['crossPackageClones'])]
      })].flatMap((r) => r),
    ),
  )
  p('The 10 largest clones in source:')
  p('')
  p(table(['One copy', 'The other', 'Lines'], a(o(du['source'])['largest20']).slice(0, 10).map((r) => [code(String(o(r)['a'])), code(String(o(r)['b'])), n(o(r)['lines'])])))
  const cross = a(o(du['source'])['crossPackage'])
  p(cross.length === 0 ? 'No clone in source joins two packages.' : `Clones that join two packages in source (${cross.length}): ${cross.slice(0, 10).map((r) => `${code(String(o(r)['a']))} with ${code(String(o(r)['b']))}`).join('; ')}.`)
  p('')

  // ---- 6
  p('## 6. Dead code')
  p('')
  p('knip with `knip.json`, the dead-code gate\'s own configuration (the end-to-end specs, the audit harness, scripts and test helpers are entry points; each kind of issue has a severity there). A count here is knip\'s reading: a dependency it calls unused may be loaded by a name it cannot see.')
  p('')
  const counts = o(dc['counts'])
  const bpk = o(dc['byPackage'])
  const pkgs = [...new Set(Object.values(bpk).flatMap((v) => Object.keys(o(v))))].sort()
  p(
    table(
      ['Kind', 'Total', ...pkgs],
      Object.keys(counts)
        .filter((k) => counts[k] !== 0)
        .map((k) => [k, n(counts[k]), ...pkgs.map((pk) => n(o(bpk[k])[pk] ?? 0))]),
    ),
  )
  const fnd = o(dc['findings'])
  for (const k of ['files', 'dependencies', 'devDependencies', 'unlisted', 'binaries', 'duplicates']) {
    if (a(fnd[k]).length > 0) p(`${k}: ${sites(fnd[k], 40)}`)
    if (a(fnd[k]).length > 0) p('')
  }
  p('The 10 files with the most unused exports and types:')
  p('')
  p(table(['File', 'Unused'], a(dc['worst15FilesByUnusedExports']).slice(0, 10).map((r) => [code(String(o(r)['file'])), n(o(r)['count'])])))

  // ---- 7
  p('## 7. Architecture')
  p('')
  p('dependency-cruiser with `.dependency-cruiser.cjs`, the architecture gate\'s own configuration, run without `--ignore-known` so the count includes what `.dependency-cruiser-known-violations.json` freezes. It states CLAUDE.md rules 1, 2 and 3 (the renderer and the main process import each other only through the bridge; a component calls hooks, a hook the data service; the instance server\'s routers call services; the package direction), tests imported by shipped code, and cycles. An import edge has no line number in this tool\'s report, so a finding names the two files.')
  p('')
  p(`${n(ar['cruisedModules'])} modules and ${n(ar['cruisedDependencies'])} dependencies cruised.`)
  p('')
  p(table(['Rule', 'Violations'], entries(ar['violationsByRule']).map(([k, v]) => [code(k), n(v)])))
  p(`${n(ar['distinctCycles'])} distinct import cycles, the longest of ${n(ar['longestCycle'])} files. The five longest:`)
  p('')
  for (const c of a(ar['cycles']).slice(0, 5)) p(`- ${String(c).split(' > ').map(code).join(' → ')}`)
  p('')
  const vio = a(ar['violations']).map(o)
  for (const rule of Object.keys(o(ar['violationsByRule'])).filter((k) => k !== 'no-circular' && k !== 'components-not-services')) {
    const mine = vio.filter((v) => v['rule'] === rule)
    p(`${code(rule)} (${mine.length}):`)
    p('')
    p(table(['From', 'To'], mine.map((v) => [code(String(v['from'])), code(String(v['to']))])))
  }
  const cns = vio.filter((v) => v['rule'] === 'components-not-services')
  if (cns.length > 0) {
    const byTarget = new Map<string, number>()
    for (const v of cns) byTarget.set(String(v['to']), (byTarget.get(String(v['to'])) ?? 0) + 1)
    p(`Components that import the renderer's data service (${cns.length}), by the service file: ${[...byTarget.entries()].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([k, c]) => `${code(k)} ${c}`).join(', ')}; every edge is in baseline.json.`)
    p('')
  }

  // ---- 8
  p('## 8. Dependencies')
  p('')
  p(table(['Project', 'Direct', 'Production', 'Development', 'Workspace links'], entries(de['directPerProject']).map(([k, v]) => [k, n(o(v)['total']), n(o(v)['dependencies']), n(o(v)['devDependencies']), n(o(v)['workspaceLinks'])])))
  const vu = o(de['vulnerabilities'])
  if (vu['total'] !== undefined) {
    p(`Known advisories (pnpm audit, the registry's service as of the run): ${n(vu['total'])} distinct advisories. pnpm's own summary counts each affected version of a package and reads ${Object.entries(o(vu['reportedByPnpm'])).filter(([, v]) => v !== 0).map(([k, v]) => `${n(v)} ${k}`).join(', ')}. An advisory has no line: it names a package and the projects whose dependencies reach it.`)
    p('')
    const sev = ['critical', 'high', 'moderate', 'low']
    p(
      table(
        ['Where', ...sev],
        [
          ['all', ...sev.map((s) => n(o(vu['bySeverity'])[s]))],
          ['production dependencies only', ...sev.map((s) => n(o(o(vu['productionOnly'])['bySeverity'])[s]))],
          ...entries(vu['byProject']).map(([k, v]) => [`reached from ${k}`, ...sev.map((s) => n(o(v)[s]))]),
        ],
      ),
    )
  }
  const ins = o(de['installScripts'])
  p(`Packages with an install script: ${n(ins['count'])}; direct: ${a(ins['direct']).map((x) => code(String(x))).join(', ') || 'none'}.`)
  p('')
  const young = o(de['publishedInLast30Days'])
  p(`Direct dependencies whose locked version was published in the 30 days before ${String(young['relativeTo'])}: ${n(young['count'])} of ${n(young['directDependenciesChecked'])}. ${a(young['packages']).map((r) => `${code(`${o(r)['name']}@${o(r)['version']}`)} (${o(r)['published']})`).join(', ')}.`)
  p('')

  // ---- 9
  p('## 9. Security')
  p('')
  p('The call-site audit by reading is in `docs/quality/security-findings.md`. This section counts the same things by tool and by script, so a later run shows whether they moved.')
  p('')
  const sg = o(se['semgrep'])
  p(`semgrep (${a(sg['packs']).map(String).join(', ')}): ${n(sg['total'])} findings in ${n(sg['filesScanned'])} files scanned, ${n(sg['partialParses'])} files it parsed in part. ${a(sg['findings']).map((f) => `${code(String(o(f)['at']))} ${String(o(f)['severity']).toLowerCase()} ${String(o(f)['rule']).split('.').pop()}`).join('; ')}.`)
  p('')
  const gl = o(se['gitleaks'])
  p(`gitleaks over every branch's history: ${n(gl['total'])} hits: ${a(gl['findings']).map((f) => `${code(String(o(f)['at']))} (${o(f)['rule']})`).join(', ')}. Each hit's fingerprint is in baseline.json. The history audit of 2026-11-30 (\`docs/quality/security-findings.md\`) read the six it found as keyboard shortcuts and model checksums.`)
  p('')
  const el = o(se['electron'])
  const ipc = o(el['ipc'])
  const csp = o(el['contentSecurityPolicy'])
  const fuse = o(el['fuses'])
  p(
    table(
      ['Electron and code check', 'Result'],
      [
        ['Window settings (`webPreferences` sites)', a(el['windowSettings']).map((s) => code(String(s))).join('<br>')],
        ['Fuses set in the builder', fuse['configured'] === true ? 'yes' : 'none set'],
        ['Hardened runtime', code(String(el['hardenedRuntime']))],
        ['Content-Security-Policy meta tag', `${csp['present'] === true ? 'present' : 'absent'}; unsafe-inline ${csp['allowsUnsafeInline'] === true ? 'allowed' : 'not allowed'}; unsafe-eval ${csp['allowsUnsafeEval'] === true ? 'allowed' : 'not allowed'}; connect-src ${code(String(csp['connectSrc']))}`],
        ['IPC channels with no schema', `${n(ipc['channelsWithNoSchema'])} of ${n(ipc['registryChannels'])} registry channels and ${n(ipc['directHandlersTakingArguments'])} direct handlers that take arguments. A channel counts as checked when its handler calls \`parse\`, \`safeParse\`, \`validate*\`, \`assert*\` or \`check*\`: ${n(ipc['registryChannelsWithAValidatingCall'])} registry channels and ${n(ipc['directHandlersTakingArgumentsWithAValidatingCall'])} direct handlers do`],
        ['`shell.openExternal`, `openPath`, `showItemInFolder` call sites', a(el['shellOpenCallSites']).map((s) => code(String(s))).join('<br>')],
        ['SQL built by interpolation', `${n(o(el['sqlBuiltByInterpolation'])['inSource'])} call sites in source (${n(o(el['sqlBuiltByInterpolation'])['inTestsAndTooling'])} more in tests and tooling) whose SQL text holds an interpolation, counted by syntax. The call-site audit read about 150 interpolated strings by hand and found each to be a constant, a table name from the code, a list of \`?\`, a number or a fixed operator`],
        ['`eval` and `new Function`', a(el['evalAndNewFunction']).length === 0 ? 'none' : a(el['evalAndNewFunction']).map((s) => code(String(s))).join('<br>')],
        ['HTML sinks (`innerHTML`, `dangerouslySetInnerHTML`, `insertAdjacentHTML`, `document.write`)', `${a(el['htmlSinks']).length}: ${sites(el['htmlSinks'], 25)}`],
        ['`child_process` call sites', `${a(el['childProcessCallSites']).length}: ${sites(el['childProcessCallSites'], 12)}`],
      ],
    ),
  )
  p(`The SQL interpolation sites are listed in baseline.json: ${sites(o(el['sqlBuiltByInterpolation'])['sites'], 8)}.`)
  p('')

  // ---- 10
  p('## 10. Tests')
  p('')
  p(table(['Package', 'Test files', 'Test cases', 'Source files', 'Source lines', 'Test lines', 'Skips', 'Onlys'], entries(te['perPackage']).map(([k, v]) => [k, n(o(v)['testFiles']), n(o(v)['testCases']), n(o(v)['sourceFiles']), n(o(v)['sourceLines']), n(o(v)['testLines']), n(o(v)['skips']), n(o(v)['onlys'])])))
  p(`Skips and todo tests: ${sites(o(te['skips'])['sites'], 10)}. Onlys: ${sites(o(te['onlys'])['sites'], 20)}. A \`test.skip(condition)\` inside an end-to-end test counts as a skip.`)
  p('')
  p(`**Coverage: not measured.** ${String(o(te['coverage'])['why'])}`)
  p('')
  p(`**Mutation score: not measured.** ${String(o(te['mutationScore'])['why'])}`)
  p('')

  // ---- 11
  p('## 11. Comments')
  p('')
  const ratio = o(co['commentsPerCodeLine'])
  p(`TODO: ${n(o(co['todo'])['total'])}, FIXME: ${n(o(co['fixme'])['total'])}. TODO sites: ${sites(o(co['todo'])['sites'], 20)}.`)
  p('')
  p(`Comment lines per code line: ${n(ratio['all'])} over everything, ${n(ratio['source'])} in source, ${n(ratio['test'])} in tests.`)
  p('')
  p(table(['Package', 'Code lines', 'Comment lines', 'Comments per code line'], entries(co['byPackage']).map(([k, v]) => [k, n(o(v)['codeLines']), n(o(v)['commentLines']), n(o(v)['commentsPerCodeLine'])])))
  p(table(['Folder', 'Code lines', 'Comment lines', 'Comments per code line'], entries(co['byFolder']).map(([k, v]) => [code(k), n(o(v)['codeLines']), n(o(v)['commentLines']), n(o(v)['commentsPerCodeLine'])])))
  p('The least commented source files (200 or more code lines):')
  p('')
  p(table(['File', 'Code lines', 'Comment lines', 'Ratio'], a(o(co['leastCommentedSourceFiles'])['files']).slice(0, 10).map((r) => [code(String(o(r)['file'])), n(o(r)['codeLines']), n(o(r)['commentLines']), n(o(r)['commentsPerCodeLine'])])))
  p('The most commented (100 or more code lines):')
  p('')
  p(table(['File', 'Code lines', 'Comment lines', 'Ratio'], a(o(co['mostCommentedSourceFiles'])['files']).slice(0, 5).map((r) => [code(String(o(r)['file'])), n(o(r)['codeLines']), n(o(r)['commentLines']), n(o(r)['commentsPerCodeLine'])])))
  const nr = o(co['suppressionsWithNoReason'])
  p(`Suppressions with no reason beside them (\`eslint-disable\` without \`-- why\`, \`@ts-expect-error\` and \`@ts-ignore\` with no text): ${n(nr['total'])}. ${sites(nr['sites'], 15)}.`)
  p('')

  // ---- 12
  p('## 12. Hotspots')
  p('')
  p(`Source files only. The score is ${String(ho['score'])}.`)
  p('')
  p(table(['Order', 'File', 'Commits', 'Cyclomatic sum', 'Lines', 'Score'], a(ho['top30']).slice(0, 20).map((r, i) => [String(i + 1), code(String(o(r)['file'])), n(o(r)['changes']), n(o(r)['cyclomatic']), n(o(r)['lines']), n(o(r)['score'])])))

  // ---- the gates
  for (const line of GATES_SECTION) p(line)

  // ---- not measured
  p('## Not measured, and why')
  p('')
  p('- **Test coverage and mutation score** (measure 10): see section 10.')
  p(`- **Files outside the count:** ${Object.entries(meta.leftOut).map(([k, v]) => `${v} \`.${k}\``).join(', ')} under \`packages/\` (fixtures aside), and the phone's Swift (\`packages/mobile\`). The Astro pages of the site are not TypeScript files.`)
  p('- **Files with no tsconfig** are measured for size, complexity, counters, comments and duplication, and left out of the type-aware lint and the type coverage (section 4).')
  p('- **What no command can check** (the plan names three): whether a component breaks rule 10, whether a comment says why, whether a new name is a synonym of an old one. The proxies are measures 5, 7 and 11.')
  p('')

  // ---- timings
  p('## How long each tool took')
  p('')
  p(TIMINGS_BEGIN)
  p('')
  p(`Seconds of wall-clock time on ${timings.machine}, one tool at a time. These change from run to run; CH1's hook design reads them. The same numbers are in \`docs/quality/baseline-timings.json\`.`)
  p('')
  p(table(['Tool', 'Seconds'], [...timings.tools.map((t) => [t.name, t.seconds.toFixed(1)]), ['**all together**', `**${timings.totalSeconds.toFixed(1)}**`]]))
  p(TIMINGS_END)
  p('')
  return out.join('\n')
}
