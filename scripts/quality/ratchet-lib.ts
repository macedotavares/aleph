// The ratchet's rules as functions of data (docs/plans/code-health.md, CH1 step
// 5). Each takes what was committed and what is there now and returns what
// rose. Nothing here reads a file or runs git: `ratchet.ts` does, and
// `ratchet.test.ts` holds every rule with small made-up data.
import type { FileFacts } from './scan'
import { addedDependencies, addedIds, type Found, type KnownDependencies } from './supply-chain-lib'

/** Something a number in a gate's committed file did that it may not: it rose, or a new entry stands where none was. */
export interface Rise {
  /** The committed file the number lives in. */
  file: string
  /** Which number, in words a person can find it by. */
  what: string
  from: number
  to: number
}

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
type Obj = { [key: string]: Json }

const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x)

/** The line limit a file may have with no ceiling of its own. It is the lint gate's `max-lines`. */
export const FILE_LIMIT = 1000

// ------------------------------------------------------------ the counters

/** What the counters count, by the name the ratchet's file keeps it under. */
export const COUNTERS: Record<string, (f: FileFacts) => number> = {
  asAny: (f) => f.counters.asAny.length,
  asUnknownAs: (f) => f.counters.asUnknownAs.length,
  angleAny: (f) => f.counters.angleAny.length,
  tsIgnore: (f) => f.counters.tsIgnore.length,
  tsNocheck: (f) => f.counters.tsNocheck.length,
  eslintDisable: (f) => f.counters.eslintDisable.length,
  suppressionWithoutReason: (f) => f.noReason.length,
  skip: (f) => f.counters.skip.length,
  only: (f) => f.counters.only.length,
  todo: (f) => f.counters.todo.length,
  fixme: (f) => f.counters.fixme.length,
}

/** Each counter's total by `package/kind` (kind: source, test or tooling), zero rows left out. */
export function countCounters(facts: FileFacts[]): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {}
  for (const name of Object.keys(COUNTERS).sort()) {
    const rows: Record<string, number> = {}
    for (const f of facts) {
      const n = (COUNTERS[name] as (f: FileFacts) => number)(f)
      if (n > 0) rows[`${f.file.pkg}/${f.file.kind}`] = (rows[`${f.file.pkg}/${f.file.kind}`] ?? 0) + n
    }
    out[name] = Object.fromEntries(Object.entries(rows).sort(([a], [b]) => (a < b ? -1 : 1)))
  }
  return out
}

/** Where `live` is above `ceiling`: a counter nobody may raise. A counter or a row the ceiling lacks has a ceiling of zero. */
export function overCounters(ceiling: Record<string, Record<string, number>>, live: Record<string, Record<string, number>>): Rise[] {
  const out: Rise[] = []
  for (const [name, rows] of Object.entries(live)) {
    for (const [row, n] of Object.entries(rows)) {
      const max = ceiling[name]?.[row] ?? 0
      if (n > max) out.push({ file: 'docs/quality/ratchet.json', what: `${name} in ${row}`, from: max, to: n })
    }
  }
  return out
}

/** The ceilings lowered to what is live and no higher: a gain kept. A row that fell to zero is dropped. */
export function tightenCounters(
  ceiling: Record<string, Record<string, number>>,
  live: Record<string, Record<string, number>>,
): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {}
  for (const name of Object.keys(live).sort()) {
    const rows: Record<string, number> = {}
    for (const row of Object.keys(ceiling[name] ?? {}).sort()) {
      const n = Math.min(ceiling[name]?.[row] ?? 0, live[name]?.[row] ?? 0)
      if (n > 0) rows[row] = n
    }
    out[name] = rows
  }
  return out
}

// ------------------------------------------------------------ the file-size ceilings

export interface Ceilings {
  limit: number
  files: Record<string, number>
}

/**
 * A file over its ceiling, or over the limit with no ceiling. The lint gate
 * freezes a file's `max-lines` at a count of one, which lets a frozen file
 * grow: this check does not.
 */
export function overCeilings(c: Ceilings, lengths: Map<string, number>): Rise[] {
  const out: Rise[] = []
  for (const [file, n] of [...lengths.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const max = c.files[file] ?? c.limit
    if (n > max)
      out.push({
        file: 'docs/quality/file-size-ceilings.json',
        what: `${file} has ${n} lines${c.files[file] === undefined ? `, over the limit of ${c.limit}` : ''}`,
        from: max,
        to: n,
      })
  }
  return out
}

/** The ceilings lowered to what the files are: one that shrank gets its new length, one at or under the limit leaves the list, a deleted one too. */
export function tightenCeilings(c: Ceilings, lengths: Map<string, number>): Ceilings {
  const files: Record<string, number> = {}
  for (const file of Object.keys(c.files).sort()) {
    const n = lengths.get(file)
    if (n !== undefined && n > c.limit) files[file] = Math.min(c.files[file] as number, n)
  }
  return { limit: c.limit, files }
}

/** The ceilings a first run writes: every file over the limit holds its length today. */
export function initialCeilings(lengths: Map<string, number>, limit = FILE_LIMIT): Ceilings {
  const files: Record<string, number> = {}
  for (const [file, n] of [...lengths.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) if (n > limit) files[file] = n
  return { limit, files }
}

// ------------------------------------------------------------ against the last commit

/** A number to hold in `docs/quality/baseline.json`: its path (a `*` stands for every key there), and which way is better. */
export interface Spec {
  path: string[]
  better: 'lower' | 'higher'
  label: string
}

const lower = (label: string, ...path: string[]): Spec => ({ path, better: 'lower', label })

/** The baseline's numbers that are debts. Sizes of the code and counts of what is there to be held, such as the dependencies, stay out. */
export const BASELINE_SPECS: Spec[] = [
  lower('files over 500 lines', '01-size', 'total', 'over500'),
  lower('files over 1,000 lines', '01-size', 'total', 'over1000'),
  lower('files over 2,000 lines', '01-size', 'total', 'over2000'),
  lower('functions over 100 lines', '01-size', 'functionsOver100Lines', 'count'),
  lower('functions over cognitive complexity 15', '02-complexity', 'cognitiveOver15', 'count'),
  lower('functions over cyclomatic complexity 20', '02-complexity', 'cyclomaticOver20', 'count'),
  { path: ['03-type-safety', 'typeCoverageStrict', '*', 'percent'], better: 'higher', label: 'type coverage' },
  lower('type-safety counter', '03-type-safety', 'counters', '*', 'total'),
  lower('lint violations', '04-lint', 'total'),
  lower('lint violations by rule', '04-lint', 'byRule', '*', 'count'),
  lower('duplicated blocks in source', '05-duplication', 'source', 'clones'),
  lower('dead-code findings', '06-dead-code', 'counts', '*'),
  lower('architecture violations by rule', '07-architecture', 'violationsByRule', '*'),
  lower('import cycles', '07-architecture', 'distinctCycles'),
  lower('packages with an install script', '08-dependencies', 'installScripts', 'count'),
  lower('semgrep findings by severity', '09-security', 'semgrep', 'bySeverity', '*'),
  lower('skipped tests', '10-tests', 'skips', 'total'),
  lower('focused tests', '10-tests', 'onlys', 'total'),
  lower('TODO comments', '11-comments', 'todo', 'total'),
  lower('FIXME comments', '11-comments', 'fixme', 'total'),
]

/** Every value a spec's path reaches, with the path it reached it by. */
function reach(root: unknown, path: string[], at: string[] = []): Array<{ at: string[]; value: unknown }> {
  const [head, ...rest] = path
  if (head === undefined) return [{ at, value: root }]
  if (!isObj(root)) return []
  if (head === '*')
    return Object.keys(root)
      .sort()
      .flatMap((k) => reach(root[k], rest, [...at, k]))
  return head in root ? reach(root[head], rest, [...at, head]) : []
}

/** Numbers in the baseline that moved the wrong way since `prev`. A number the earlier file lacks is not compared. */
export function riseBaseline(prev: unknown, cur: unknown, specs: Spec[] = BASELINE_SPECS): Rise[] {
  const out: Rise[] = []
  for (const spec of specs) {
    const before = new Map(reach((prev as Obj)['measures'], spec.path).map((r) => [r.at.join('.'), r.value]))
    for (const r of reach((cur as Obj)['measures'], spec.path)) {
      const key = r.at.join('.')
      const a = before.get(key)
      if (typeof a !== 'number' || typeof r.value !== 'number') continue
      const worse = spec.better === 'lower' ? r.value > a : r.value < a
      if (worse) out.push({ file: 'docs/quality/baseline.json', what: `${spec.label}: ${key}`, from: a, to: r.value })
    }
  }
  return out
}

/** Entries of a ratchet file's counters, or its ceilings, that rose or appeared since `prev`. */
export function riseCounters(prev: Record<string, Record<string, number>>, cur: Record<string, Record<string, number>>): Rise[] {
  return overCounters(prev, cur).map((r) => ({ ...r, what: `${r.what}, a ceiling raised` }))
}

export function riseCeilings(prev: Ceilings, cur: Ceilings): Rise[] {
  const out: Rise[] = []
  if (cur.limit > prev.limit) out.push({ file: 'docs/quality/file-size-ceilings.json', what: 'the limit', from: prev.limit, to: cur.limit })
  for (const [file, n] of Object.entries(cur.files).sort(([a], [b]) => (a < b ? -1 : 1))) {
    const was = prev.files[file] ?? prev.limit
    if (n > was) out.push({ file: 'docs/quality/file-size-ceilings.json', what: `the ceiling of ${file}`, from: was, to: n })
  }
  return out
}

type Suppressions = Record<string, Record<string, { count: number }>>

/**
 * ESLint's frozen violations (`eslint-suppressions.json`). A rule's total may
 * not rise anywhere, and a file that stood in the last commit may not gain
 * violations of a rule it did not have. A file new to the commit may hold
 * violations as long as no rule's total rose: code moved from one file to
 * another (a split) keeps its count.
 */
export function riseSuppressions(prev: Suppressions, cur: Suppressions, filesBefore: Set<string> | null): Rise[] {
  const total = (s: Suppressions): Map<string, number> => {
    const t = new Map<string, number>()
    for (const rules of Object.values(s)) for (const [rule, v] of Object.entries(rules)) t.set(rule, (t.get(rule) ?? 0) + v.count)
    return t
  }
  const out: Rise[] = []
  const before = total(prev)
  for (const [rule, n] of [...total(cur).entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const was = before.get(rule) ?? 0
    if (n > was) out.push({ file: 'eslint-suppressions.json', what: `violations of ${rule}, in all files`, from: was, to: n })
  }
  for (const [file, rules] of Object.entries(cur).sort(([a], [b]) => (a < b ? -1 : 1))) {
    const stood = prev[file] !== undefined || (filesBefore?.has(file) ?? false)
    if (!stood) continue
    for (const [rule, v] of Object.entries(rules)) {
      const was = prev[file]?.[rule]?.count ?? 0
      if (v.count > was) out.push({ file: 'eslint-suppressions.json', what: `${rule} in ${file}`, from: was, to: v.count })
    }
  }
  return out
}

export function riseJscpd(
  prevConfig: Obj,
  curConfig: Obj,
  prevBase: { fingerprints: Record<string, number> } | null,
  curBase: { fingerprints: Record<string, number> } | null,
): Rise[] {
  const out: Rise[] = []
  const a = prevConfig['threshold']
  const b = curConfig['threshold']
  if (typeof a === 'number' && typeof b === 'number' && b > a)
    out.push({ file: '.jscpd.json', what: 'the duplication threshold (percent of source lines)', from: a, to: b })
  if (prevBase !== null && curBase !== null) {
    for (const [fp, n] of Object.entries(curBase.fingerprints).sort(([x], [y]) => (x < y ? -1 : 1))) {
      const was = prevBase.fingerprints[fp] ?? 0
      if (n > was) out.push({ file: '.jscpd-baseline.json', what: `a clone with fingerprint ${fp} added to the frozen list`, from: was, to: n })
    }
  }
  return out
}

interface Known {
  type?: string
  from?: string
  to?: string
  rule?: { name?: string }
  cycle?: Array<{ name?: string }>
}

const knownKey = (k: Known): string => JSON.stringify([k.type, k.from, k.to, k.rule?.name, k.cycle?.map((c) => c.name)])

/** The architecture's frozen violations: an entry the last commit did not list is a violation hidden. */
export function riseKnownViolations(prev: Known[], cur: Known[]): Rise[] {
  const before = new Set(prev.map(knownKey))
  const out: Rise[] = []
  for (const k of cur) {
    if (before.has(knownKey(k))) continue
    out.push({
      file: '.dependency-cruiser-known-violations.json',
      what: `${k.rule?.name ?? 'a rule'}: ${k.from ?? ''} -> ${k.to ?? ''} added to the frozen list`,
      from: 0,
      to: 1,
    })
  }
  return out
}

const SEVERITY: Record<string, number> = { off: 0, warn: 1, error: 2 }

/** The dead-code gate's severities: a kind that was an error and is now less, or a kind of issue that was held and is now off. */
export function riseKnip(prev: Obj, cur: Obj): Rise[] {
  const a = prev['rules']
  const b = cur['rules']
  const out: Rise[] = []
  if (!isObj(a) || !isObj(b)) return out
  for (const [kind, was] of Object.entries(a)) {
    const now = b[kind]
    const x = SEVERITY[String(was)] ?? 2
    const y = SEVERITY[String(now ?? 'off')] ?? 2
    if (y < x) out.push({ file: 'knip.json', what: `the severity of ${kind}: ${String(was)} to ${String(now ?? 'off')}`, from: x, to: y })
  }
  return out
}

/** Lines of a list file (`.gitleaksignore`) that the last commit did not hold, comments and blanks apart. */
export function riseListLines(file: string, prev: string, cur: string): Rise[] {
  const lines = (t: string): string[] =>
    t
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l !== '' && !l.startsWith('#'))
  const before = new Set(lines(prev))
  return lines(cur)
    .filter((l) => !before.has(l))
    .map((l) => ({ file, what: `an allowed line added: ${l}`, from: 0, to: 1 }))
}

/** Advisories newly allowed on a known-advisories list (`docs/quality/advisories-known.json`), for each tool. */
export function riseAdvisories(prev: { pnpm: Found; osv: Found }, cur: { pnpm: Found; osv: Found }): Rise[] {
  return (['pnpm', 'osv'] as const).flatMap((tool) =>
    addedIds(prev[tool], cur[tool]).map((id) => ({
      file: 'docs/quality/advisories-known.json',
      what: `advisory ${id} added to the ${tool} list, ${cur[tool][id] ?? ''}`,
      from: 0,
      to: 1,
    })),
  )
}

/** Dependencies newly excused from a line in docs/dependencies.md (`docs/quality/dependencies-known.json`). */
export function riseDependencies(prev: KnownDependencies, cur: KnownDependencies): Rise[] {
  return addedDependencies(prev, cur).map((what) => ({
    file: 'docs/quality/dependencies-known.json',
    what: `${what} added to the list that needs no line`,
    from: 0,
    to: 1,
  }))
}

// ------------------------------------------------------------ the commit message

/** True when a commit message's first line starts with `ratchet:`, the marker that says a number was raised on purpose. Comment lines (git's) are not the first line. */
export function hasRatchetMarker(message: string): boolean {
  const first = message.split('\n').find((l) => !l.startsWith('#') && l.trim() !== '')
  return first !== undefined && /^ratchet(\([^)]*\))?:/.test(first)
}
