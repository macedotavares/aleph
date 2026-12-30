// The supply-chain checks as functions of data (docs/plans/code-health.md, CH1
// step 8): the known-advisories lists of `pnpm audit` and osv-scanner, the
// lockfile's hosts and hashes, the rule that a dependency a package.json
// gains has a line in docs/dependencies.md, and Electron's line (#1451). `audit-deps.ts` and
// `check-dependencies.ts` read the files and run the tools;
// `supply-chain.test.ts` holds every rule with small made-up data.
//
// Why a lockfile check of our own: lockfile-lint reads npm and yarn lockfiles
// and has no parser for pnpm's (5.1.1, 2026-12-02), so the same checks, the
// registry host, https and a sha512 hash on every package, are written for
// `pnpm-lock.yaml`.

// ------------------------------------------------------------ advisories

/** What a tool reported: the ids of its advisories, each with a line that says what it is. */
export type Found = Record<string, string>

interface PnpmAudit {
  advisories?: Record<string, { id: number; module_name: string; severity: string; title: string }>
}

/** The advisories `pnpm audit --json` printed, by id: `module (severity): title`. */
export function parsePnpmAudit(stdout: string): Found {
  if (!stdout.trim().startsWith('{')) throw new Error(`pnpm audit printed no report: ${stdout.slice(0, 200)}`)
  const d = JSON.parse(stdout) as PnpmAudit
  const out: Found = {}
  for (const a of Object.values(d.advisories ?? {})) out[String(a.id)] = `${a.module_name} (${a.severity}): ${a.title}`
  return out
}

interface OsvReport {
  results?: Array<{ packages?: Array<{ package: { name: string; version: string }; vulnerabilities?: Array<{ id: string; summary?: string }> }> }>
}

/** The advisories `osv-scanner --format json` printed, by id: `name@version: summary`. */
export function parseOsv(stdout: string): Found {
  const d = JSON.parse(stdout) as OsvReport
  const out: Found = {}
  for (const r of d.results ?? []) {
    for (const p of r.packages ?? []) {
      for (const v of p.vulnerabilities ?? []) {
        const line = `${p.package.name}@${p.package.version}: ${v.summary ?? ''}`.trim()
        out[v.id] = out[v.id] === undefined ? line : `${out[v.id]}; ${p.package.name}@${p.package.version}`
      }
    }
  }
  return out
}

/** The committed lists: advisories that were known the day the gate went in, by tool. */
export interface Known {
  pnpm: Found
  osv: Found
}

/** Ids a tool reports that the list does not hold. */
export function newAdvisories(known: Found, live: Found): Found {
  return Object.fromEntries(Object.entries(live).filter(([id]) => known[id] === undefined))
}

/** Ids on the list that the tool no longer reports: advisories fixed by an upgrade. */
export function clearedAdvisories(known: Found, live: Found): string[] {
  return Object.keys(known).filter((id) => live[id] === undefined)
}

/** The list lowered to what is still reported, and no higher. */
export function tightenKnown(known: Found, live: Found): Found {
  return Object.fromEntries(Object.entries(known).filter(([id]) => live[id] !== undefined))
}

/** Ids a later list holds that an earlier one did not: advisories newly allowed, which only a `ratchet:` commit may do. */
export function addedIds(prev: Found, cur: Found): string[] {
  return Object.keys(cur).filter((id) => prev[id] === undefined)
}

// ------------------------------------------------------------ the lockfile

export interface Resolution {
  /** `name@version` as the lockfile keys it. */
  key: string
  integrity?: string
  tarball?: string
  type?: string
  repo?: string
  commit?: string
  directory?: string
}

/** The hosts a tarball may come from. A package from the registry has no tarball line at all. */
export const ALLOWED_HOSTS = ['registry.npmjs.org']

/** The `packages:` section of a pnpm lockfile (version 9): each entry's key and the fields of its `resolution`. */
export function readResolutions(lock: string): Resolution[] {
  const lines = lock.split('\n')
  const start = lines.findIndex((l) => l === 'packages:')
  if (start < 0) return []
  const out: Resolution[] = []
  let cur: Resolution | null = null
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i] as string
    if (/^\S/.test(line)) break
    const key = /^ {2}(\S.*):$/.exec(line)
    if (key !== null) {
      cur = { key: (key[1] as string).replace(/^'|'$/g, '') }
      out.push(cur)
      continue
    }
    const res = /^ {4}resolution: \{(.*)\}$/.exec(line)
    if (res !== null && cur !== null) {
      for (const part of (res[1] as string).split(/,\s+/)) {
        const kv = /^(\w+):\s*(.*)$/.exec(part)
        if (kv !== null) (cur as unknown as Record<string, string>)[kv[1] as string] = kv[2] as string
      }
    }
  }
  return out
}

/** The importers' specifiers, which name where a direct dependency comes from. */
export function readSpecifiers(lock: string): string[] {
  const out: string[] = []
  let inImporters = false
  for (const line of lock.split('\n')) {
    if (/^importers:/.test(line)) inImporters = true
    else if (inImporters && /^\S/.test(line)) break
    else if (inImporters) {
      const m = /^ {8}specifier: (.*)$/.exec(line)
      if (m !== null) out.push((m[1] as string).replace(/^'|'$/g, ''))
    }
  }
  return out
}

/** What is wrong with a lockfile: a package not from the registry's host, over http, with no or a weak hash, or fetched from git or a folder. */
export function lockfileProblems(lock: string): string[] {
  const out: string[] = []
  for (const r of readResolutions(lock)) {
    if (r.type === 'git' || r.repo !== undefined) {
      out.push(`${r.key}: fetched from git (${r.repo ?? 'a repository'}). Packages come from the registry.`)
      continue
    }
    if (r.directory !== undefined || r.type === 'directory') {
      out.push(`${r.key}: a folder on a disk, not a package of the registry.`)
      continue
    }
    if (r.tarball !== undefined) {
      let url: URL | null = null
      try {
        url = new URL(r.tarball)
      } catch {
        // why: an address that does not parse is a finding below
        url = null
      }
      if (url === null) out.push(`${r.key}: a tarball address that does not parse (${r.tarball}).`)
      else if (url.protocol !== 'https:') out.push(`${r.key}: a tarball over ${url.protocol.replace(':', '')} (${r.tarball}). Packages come over https.`)
      else if (!ALLOWED_HOSTS.includes(url.host)) out.push(`${r.key}: a tarball from ${url.host}. Packages come from ${ALLOWED_HOSTS.join(' or ')}.`)
    }
    if (r.integrity === undefined) out.push(`${r.key}: no integrity hash.`)
    else if (!r.integrity.startsWith('sha512-')) out.push(`${r.key}: an integrity hash that is not sha512 (${r.integrity.split('-')[0] ?? ''}).`)
  }
  for (const s of readSpecifiers(lock)) {
    if (/^(git\+|git:|github:|gitlab:|bitbucket:|https?:|file:|link:)/.test(s)) out.push(`a direct dependency's specifier points outside the registry: ${s}`)
  }
  return out
}

// ------------------------------------------------------------ the notes on dependencies

export interface NoteRow {
  name: string
  version: string
  where: string
  reason: string
  installScript: string
}

/** The rows of docs/dependencies.md's table. */
export function readNotes(markdown: string): NoteRow[] {
  const out: NoteRow[] = []
  for (const line of markdown.split('\n')) {
    const m = /^\| `([^`]+)` \| (.+?) \| (.+?) \| (.+) \| (.*?) \|$/.exec(line)
    if (m !== null) out.push({ name: m[1] as string, version: m[2] as string, where: m[3] as string, reason: m[4] as string, installScript: m[5] as string })
  }
  return out
}

export interface Declared {
  /** The package.json, from the repo root. */
  file: string
  name: string
  specifier: string
}

interface PackageJson {
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
}

/** Each dependency a package.json declares from the registry (workspace links left out). */
export function declaredDependencies(file: string, json: PackageJson): Declared[] {
  const out: Declared[] = []
  for (const group of [json.dependencies, json.devDependencies, json.optionalDependencies]) {
    for (const [name, specifier] of Object.entries(group ?? {})) if (!specifier.startsWith('workspace:')) out.push({ file, name, specifier })
  }
  return out
}

/** The dependencies the repo held when the notes began (a frozen list, by package.json). A name here needs no line. */
export type KnownDependencies = Record<string, string[]>

const MIN_REASON = 25

/**
 * What is wrong with the notes: a declared dependency with no line (and not on
 * the frozen list), a line for a dependency nothing declares, a line with no
 * reason or no word on its install script, a version that is not the declared
 * one, and an install script the installed package has but the line calls none.
 * `installScripts` says, for a name, whether its installed package.json runs a
 * script at install (null when it is not installed here).
 */
export function noteProblems(declared: Declared[], rows: NoteRow[], known: KnownDependencies, installScripts: (name: string) => boolean | null): string[] {
  const out: string[] = []
  const documented = new Map(rows.map((r) => [r.name, r]))
  for (const d of declared) {
    if (known[d.file]?.includes(d.name) === true) continue
    if (!documented.has(d.name))
      out.push(
        `${d.file} declares ${d.name} (${d.specifier}) with no line in docs/dependencies.md. Add one: what it is, where it sits, its reason, and whether it has an install script.`,
      )
  }
  const names = new Set(declared.map((d) => d.name))
  for (const r of rows) {
    if (!names.has(r.name)) out.push(`docs/dependencies.md has a line for ${r.name}, which no package.json declares any more. Remove the line.`)
    if (r.reason.trim().length < MIN_REASON) out.push(`docs/dependencies.md: the line for ${r.name} gives no reason (at least ${MIN_REASON} characters).`)
    if (r.installScript.trim() === '') out.push(`docs/dependencies.md: the line for ${r.name} says nothing on an install script (write none, or what it runs).`)
    const mine = declared.filter((d) => d.name === r.name)
    if (mine.length > 0 && !mine.some((d) => r.version.includes(d.specifier) || r.version.includes(d.specifier.replace(/^[\^~]/, '')))) {
      out.push(`docs/dependencies.md: the line for ${r.name} says ${r.version}, and the package.json says ${mine.map((d) => d.specifier).join(' and ')}.`)
    }
    if (/^none\b/i.test(r.installScript.trim()) && installScripts(r.name) === true)
      out.push(`docs/dependencies.md: the line for ${r.name} says it has no install script, and the installed package runs one.`)
  }
  return out
}

/** The first run's frozen list: every declared dependency with no line. */
export function initialKnown(declared: Declared[], rows: NoteRow[]): KnownDependencies {
  const documented = new Set(rows.map((r) => r.name))
  const out: KnownDependencies = {}
  for (const d of declared) {
    if (documented.has(d.name)) continue
    ;(out[d.file] ??= []).push(d.name)
  }
  return Object.fromEntries(
    Object.entries(out)
      .map(([k, v]) => [k, [...new Set(v)].sort()])
      .sort(([a], [b]) => ((a as string) < (b as string) ? -1 : 1)),
  )
}

/** Names a later frozen list holds that an earlier one did not: dependencies newly excused from a line. */
export function addedDependencies(prev: KnownDependencies, cur: KnownDependencies): string[] {
  const out: string[] = []
  for (const [file, names] of Object.entries(cur)) for (const n of names) if (prev[file]?.includes(n) !== true) out.push(`${file}: ${n}`)
  return out
}

// ------------------------------------------------------------ Electron's line

/**
 * The registry's dist-tags for `electron`: `latest`, the newest stable
 * release, and `<major>-x-y`, each line's newest, among alpha, beta and
 * nightly tags, which the check leaves out.
 */
export type DistTags = Record<string, string>

const STABLE = /^(\d+)\.(\d+)\.(\d+)$/

/** A stable version's three numbers, or null for anything else, a pre-release among them. */
function stableParts(version: string): [number, number, number] | null {
  const m = STABLE.exec(version)
  return m === null ? null : [Number(m[1]), Number(m[2]), Number(m[3])]
}

/** The majors Electron supports: the newest stable one and the two before it (its release policy). */
export const SUPPORTED_MAJORS = 3

/** What the registry said about `electron`: its dist-tags, and each version's release time. */
export interface ElectronView {
  tags: DistTags
  released: Record<string, string>
}

/**
 * What `pnpm view electron dist-tags time --json` printed, or null when it
 * holds no stable `latest`, as when the registry couldn't be reached (then it
 * prints an error): the check can't say, which is no pass.
 */
export function parseElectronView(stdout: string): ElectronView | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(stdout)
  } catch {
    return null
  }
  const strings = (v: unknown): Record<string, string> =>
    typeof v === 'object' && v !== null && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === 'string'))
      : {}
  if (typeof parsed !== 'object' || parsed === null) return null
  const view = parsed as Record<string, unknown>
  const tags = strings(view['dist-tags'])
  return stableParts(tags['latest'] ?? '') === null ? null : { tags, released: strings(view['time']) }
}

/**
 * The Electron the desktop app pins, held against what the lockfile resolved:
 * the version, or what is wrong. The pin is exact, so the check reads the
 * version the app is built with.
 */
export function installedElectron(pin: string | undefined, lock: string): { version: string } | { problem: string } {
  if (pin === undefined) return { problem: 'packages/desktop/package.json declares no electron.' }
  if (stableParts(pin) === null) return { problem: `packages/desktop/package.json pins electron to "${pin}", which is no exact stable version.` }
  const resolved = readResolutions(lock)
    .map((r) => /^electron@(\d[^(]*)$/.exec(r.key)?.[1])
    .filter((v): v is string => v !== undefined)
  if (resolved.length !== 1 || resolved[0] !== pin)
    return { problem: `packages/desktop/package.json pins electron ${pin}, and the lockfile resolves ${resolved.join(', ') || 'none'}: run pnpm install.` }
  return { version: pin }
}

/**
 * What is wrong with the installed Electron against the registry's dist-tags:
 * a major older than the supported three, or a version behind its line's
 * newest release. Empty when it is the newest of a supported line. A
 * pre-release never counts: `latest` is the newest stable release, and a
 * line's tag is read only when it names a stable version. Each message gives
 * the newer release's date, when the registry said it.
 */
export function electronProblems(installed: string, { tags, released }: ElectronView): string[] {
  const now = stableParts(installed)
  const latest = tags['latest'] ?? ''
  const newest = stableParts(latest)
  if (now === null) return [`Electron ${installed} is no exact stable version.`]
  if (newest === null) return [`the registry's latest Electron, "${latest}", is no stable version.`]
  const day = (version: string): string => released[version]?.slice(0, 10) ?? 'date unknown'
  const supported = Array.from({ length: SUPPORTED_MAJORS }, (_, i) => newest[0] - i)
  const oldest = supported[supported.length - 1] as number
  if (now[0] < oldest)
    return [`Electron ${installed} is out of support: Electron supports ${supported.join(', ')}, and its newest release is ${latest} (${day(latest)}).`]
  const line = tags[`${now[0]}-x-y`] ?? ''
  const top = stableParts(line)
  if (top === null) return []
  const behind = now[1] < top[1] || (now[1] === top[1] && now[2] < top[2])
  return behind ? [`Electron ${installed} is behind its line's newest release, ${line} (${day(line)}).`] : []
}
