#!/usr/bin/env -S npx tsx
// The ratchet (docs/plans/code-health.md, CH1 step 5): no number a gate holds
// may rise. `pnpm check:ratchet` runs these checks and exits 1 on any
// violation:
//
//   1. counters      `as any`, `as unknown as`, `@ts-ignore`, `eslint-disable`,
//                    skipped and focused tests, TODO and FIXME, counted in the
//                    tree now, against the ceilings in docs/quality/ratchet.json
//   2. file size     every file against its ceiling in
//                    docs/quality/file-size-ceilings.json, and a file with no
//                    ceiling against the limit of 1,000 lines. ESLint's
//                    `max-lines` freezes a file at a count of one, so a frozen
//                    file can still grow there; here it cannot.
//   3. against HEAD  the committed numbers of every gate (the baseline, the
//                    counters, the ceilings, ESLint's suppressions, the
//                    duplication threshold and clone list, the architecture's
//                    known violations, knip's severities, the allowed secrets, the known
//                    advisories and the dependencies excused from a note)
//                    in the working tree against the last commit: none may rise.
//   4. the marker    with --message-file (the commit-msg hook): a commit that
//                    raises a number must start with `ratchet:`, which makes
//                    the loosening visible in the history.
//
//   pnpm check:ratchet                      the working tree against HEAD
//   pnpm check:ratchet --staged             the staged files against HEAD (pre-commit)
//   pnpm check:ratchet --message-file <f>   as --staged, and the marker rule on the message in <f>
//   pnpm check:ratchet --skip-rises         the counters and the file sizes alone (pre-commit, where the message is not known yet)
//   pnpm check:ratchet --only <files...>    answers for those files alone: their sizes, and the counters' rows they raised against HEAD (the Stop gate, one session's files)
//   pnpm check:ratchet --against <rev>      against another commit than HEAD
//   pnpm check:ratchet --tighten            lowers the counters' ceilings and the file-size
//                                           ceilings to what the tree holds now, and never raises one
//   pnpm check:ratchet --init               writes both files from the tree (a first run)
//   pnpm check:ratchet --scoreboard         prints the numbers and writes nothing
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { classify } from './files'
import {
  COUNTERS,
  countCounters,
  hasRatchetMarker,
  initialCeilings,
  overCeilings,
  overCounters,
  riseBaseline,
  riseCeilings,
  riseAdvisories,
  riseCounters,
  riseDependencies,
  riseJscpd,
  riseKnip,
  riseKnownViolations,
  riseListLines,
  riseSuppressions,
  tightenCeilings,
  tightenCounters,
  type Ceilings,
  type Rise,
} from './ratchet-lib'
import { scanFile, type FileFacts } from './scan'
import { scanFiles } from './scan-cache'

const COUNTERS_FILE = 'docs/quality/ratchet.json'
const CEILINGS_FILE = 'docs/quality/file-size-ceilings.json'

interface Options {
  staged: boolean
  against: string
  messageFile: string | null
  tighten: boolean
  init: boolean
  scoreboard: boolean
  skipRises: boolean
  /** The files one session edited (`--only a b`): what it answers for. Null holds the whole tree. */
  only: Set<string> | null
}

/** The paths after `--only`, up to the next flag. */
function onlyFiles(argv: string[]): Set<string> | null {
  const i = argv.indexOf('--only')
  if (i < 0) return null
  const out = new Set<string>()
  for (const a of argv.slice(i + 1)) {
    if (a.startsWith('--')) break
    out.add(a)
  }
  return out
}

function parse(argv: string[]): Options {
  const get = (flag: string): string | null => {
    const i = argv.indexOf(flag)
    return i >= 0 ? (argv[i + 1] ?? null) : null
  }
  const messageFile = get('--message-file')
  return {
    staged: argv.includes('--staged') || messageFile !== null,
    against: get('--against') ?? 'HEAD',
    messageFile,
    tighten: argv.includes('--tighten'),
    init: argv.includes('--init'),
    scoreboard: argv.includes('--scoreboard'),
    skipRises: argv.includes('--skip-rises'),
    only: onlyFiles(argv),
  }
}

function git(root: string, args: string[]): string {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
}

/** A file as a revision holds it (`:path` is the index), or null where the revision has none. */
function show(root: string, rev: string, file: string): string | null {
  try {
    return execFileSync('git', ['show', `${rev}:${file}`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 * 1024 * 1024 })
  } catch {
    // why: a file the revision does not hold is an answer, and no failure
    return null
  }
}

const has = (root: string, rev: string): boolean => {
  try {
    git(root, ['rev-parse', '--verify', '--quiet', `${rev}^{commit}`])
    return true
  } catch {
    // why: a repository with no commit yet has nothing to compare against
    return false
  }
}

/** The TypeScript files under packages/ in the working tree: tracked, and new ones not yet added. */
function workingFiles(root: string): string[] {
  const out = git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'packages'])
  return [...new Set(out.split('\0'))].filter((f) => /\.(ts|tsx)$/.test(f) && !/\.d\.ts$/.test(f) && fs.existsSync(path.join(root, f))).sort()
}

function readJson<T>(root: string, file: string): T | null {
  const p = path.join(root, file)
  return fs.existsSync(p) ? (JSON.parse(fs.readFileSync(p, 'utf8')) as T) : null
}

const writeJson = (root: string, file: string, value: unknown): void => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
  fs.writeFileSync(path.join(root, file), `${JSON.stringify(value, null, 2)}\n`)
}

const COUNTERS_ABOUT =
  "The ratchet's ceilings for the counters (scripts/quality/ratchet.ts): each number is what the tree held when it was last lowered, by package and kind. A commit may not raise one. `pnpm check:ratchet --tighten` lowers them to what the tree holds; a raise needs a commit that starts with `ratchet:`."
const CEILINGS_ABOUT =
  "The ratchet's file-size ceilings (scripts/quality/ratchet.ts): a file over the limit holds its length when it was last lowered, and may only shrink. A file with no entry may not pass the limit. `pnpm check:ratchet --tighten` lowers them; a raise needs a commit that starts with `ratchet:`."

interface Held {
  counters: Record<string, Record<string, number>>
  ceilings: Ceilings
}

/** What a revision (or the index, or the working tree when `rev` is null) holds of every gate's committed numbers. */
function snapshot(root: string, rev: string | null): { files: Map<string, string | null> } {
  const names = [
    'docs/quality/baseline.json',
    COUNTERS_FILE,
    CEILINGS_FILE,
    'eslint-suppressions.json',
    '.jscpd.json',
    '.jscpd-baseline.json',
    '.dependency-cruiser-known-violations.json',
    'knip.json',
    '.gitleaksignore',
    'docs/quality/advisories-known.json',
    'docs/quality/dependencies-known.json',
  ]
  const files = new Map<string, string | null>()
  for (const n of names) {
    if (rev === null) {
      const p = path.join(root, n)
      files.set(n, fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null)
    } else files.set(n, show(root, rev, n))
  }
  return { files }
}

/** Every number that rose between two snapshots. A file the earlier one lacks has nothing to rise from. */
function rises(root: string, prev: Map<string, string | null>, cur: Map<string, string | null>, prevRev: string): Rise[] {
  const both = (name: string): [unknown, unknown] | null => {
    const a = prev.get(name)
    const b = cur.get(name)
    return a === null || a === undefined || b === null || b === undefined ? null : [JSON.parse(a), JSON.parse(b)]
  }
  const out: Rise[] = []
  const baseline = both('docs/quality/baseline.json')
  if (baseline !== null) out.push(...riseBaseline(baseline[0], baseline[1]))
  const counters = both(COUNTERS_FILE)
  if (counters !== null)
    out.push(...riseCounters((counters[0] as { counters: Held['counters'] }).counters, (counters[1] as { counters: Held['counters'] }).counters))
  const ceilings = both(CEILINGS_FILE)
  if (ceilings !== null) out.push(...riseCeilings(ceilings[0] as Ceilings, ceilings[1] as Ceilings))
  const sup = both('eslint-suppressions.json')
  if (sup !== null) {
    const tree = new Set(git(root, ['ls-tree', '-r', '--name-only', prevRev, '--', 'packages']).split('\n'))
    out.push(...riseSuppressions(sup[0] as never, sup[1] as never, tree))
  }
  const jc = both('.jscpd.json')
  const jb = both('.jscpd-baseline.json')
  if (jc !== null) out.push(...riseJscpd(jc[0] as never, jc[1] as never, (jb?.[0] ?? null) as never, (jb?.[1] ?? null) as never))
  const dc = both('.dependency-cruiser-known-violations.json')
  if (dc !== null) out.push(...riseKnownViolations(dc[0] as never, dc[1] as never))
  const kn = both('knip.json')
  if (kn !== null) out.push(...riseKnip(kn[0] as never, kn[1] as never))
  const adv = both('docs/quality/advisories-known.json')
  if (adv !== null) out.push(...riseAdvisories(adv[0] as never, adv[1] as never))
  const dk = both('docs/quality/dependencies-known.json')
  if (dk !== null) out.push(...riseDependencies((dk[0] as { known: never }).known, (dk[1] as { known: never }).known))
  const gl = [prev.get('.gitleaksignore'), cur.get('.gitleaksignore')]
  if (typeof gl[0] === 'string' && typeof gl[1] === 'string') out.push(...riseListLines('.gitleaksignore', gl[0], gl[1]))
  return out
}

function scoreboard(live: Record<string, Record<string, number>>, held: Held | null, lengths: Map<string, number>, ceilings: Ceilings | null): string {
  const lines: string[] = ['counter                      now  ceiling']
  for (const name of Object.keys(COUNTERS)) {
    const now = Object.values(live[name] ?? {}).reduce((a, b) => a + b, 0)
    const cap = held === null ? '-' : String(Object.values(held.counters[name] ?? {}).reduce((a, b) => a + b, 0))
    lines.push(`${name.padEnd(26)} ${String(now).padStart(5)}  ${cap.padStart(7)}`)
  }
  const over = [...lengths.values()].filter((n) => n > (ceilings?.limit ?? 1000)).length
  lines.push(`files over the limit       ${String(over).padStart(5)}  ${String(Object.keys(ceilings?.files ?? {}).length).padStart(7)}`)
  return lines.join('\n')
}

/**
 * Of the counters over their ceilings, the rows the files of one session raised: its files' count in the
 * row now, against the same files at HEAD. A row another session's files pushed over is that session's.
 */
function ownCounterRises(root: string, own: Set<string>, facts: FileFacts[], over: Rise[]): Rise[] {
  if (over.length === 0) return []
  const mine = facts.filter((f) => own.has(f.file.path))
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'aleph-ratchet-'))
  try {
    const before: FileFacts[] = []
    for (const f of mine) {
      const text = show(root, 'HEAD', f.file.path)
      if (text === null) continue
      fs.mkdirSync(path.dirname(path.join(scratch, f.file.path)), { recursive: true })
      fs.writeFileSync(path.join(scratch, f.file.path), text)
      before.push(scanFile(scratch, classify(f.file.path)))
    }
    const now = countCounters(mine)
    const was = countCounters(before)
    return over.filter((r) => {
      const [name, , row] = r.what.split(' ') as [string, string, string]
      return (now[name]?.[row] ?? 0) > (was[name]?.[row] ?? 0)
    })
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true })
  }
}

function main(): number {
  const opt = parse(process.argv.slice(2))
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: process.cwd(), encoding: 'utf8' }).trim()

  const facts: FileFacts[] = scanFiles(root, workingFiles(root).map(classify))
  const live = countCounters(facts)
  const lengths = new Map(facts.map((f) => [f.file.path, f.lines]))

  const counterFile = readJson<{ counters: Held['counters'] }>(root, COUNTERS_FILE)
  const ceilings = readJson<Ceilings>(root, CEILINGS_FILE)

  if (opt.scoreboard) {
    console.log(scoreboard(live, counterFile === null ? null : { counters: counterFile.counters, ceilings: ceilings as Ceilings }, lengths, ceilings))
    return 0
  }

  if (opt.init) {
    if (counterFile !== null || ceilings !== null) {
      console.error('ratchet: --init writes the two files from a first run, and one of them exists. Use --tighten to lower them.')
      return 2
    }
    writeJson(root, COUNTERS_FILE, { about: COUNTERS_ABOUT, counters: live })
    writeJson(root, CEILINGS_FILE, { about: CEILINGS_ABOUT, ...initialCeilings(lengths) })
    console.log(`ratchet: wrote ${COUNTERS_FILE} and ${CEILINGS_FILE} from the tree.`)
    return 0
  }

  if (counterFile === null || ceilings === null) {
    console.error(`ratchet: ${COUNTERS_FILE} or ${CEILINGS_FILE} is missing. Run \`pnpm check:ratchet --init\` once.`)
    return 2
  }

  if (opt.tighten) {
    const next = tightenCounters(counterFile.counters, live)
    const nextCeilings = tightenCeilings(ceilings, lengths)
    writeJson(root, COUNTERS_FILE, { about: COUNTERS_ABOUT, counters: next })
    writeJson(root, CEILINGS_FILE, { about: CEILINGS_ABOUT, ...nextCeilings })
    const before = JSON.stringify([counterFile.counters, ceilings.files])
    const after = JSON.stringify([next, nextCeilings.files])
    console.log(before === after ? 'ratchet: nothing to lower.' : `ratchet: lowered ${COUNTERS_FILE} and ${CEILINGS_FILE}; commit them.`)
    return 0
  }

  const violations: Rise[] = []
  const label = new Map<Rise, string>()
  const add = (kind: string, list: Rise[]): void => {
    for (const r of list) {
      violations.push(r)
      label.set(r, kind)
    }
  }
  const own = opt.only
  add('counter', own === null ? overCounters(counterFile.counters, live) : ownCounterRises(root, own, facts, overCounters(counterFile.counters, live)))
  add('file size', overCeilings(ceilings, own === null ? lengths : new Map([...lengths].filter(([f]) => own.has(f)))))

  let comparedWith = opt.skipRises ? 'nothing (rises are judged at the commit message)' : 'nothing (no commit yet)'
  if (!opt.skipRises && has(root, opt.against)) {
    comparedWith = opt.staged ? `${opt.against}, from the staged files` : `${opt.against}, from the working tree`
    const prev = snapshot(root, opt.against).files
    const cur = snapshot(root, opt.staged ? '' : null).files
    add('raised', rises(root, prev, cur, opt.against))
  }

  const marked = opt.messageFile !== null && hasRatchetMarker(fs.readFileSync(opt.messageFile, 'utf8'))
  const raised = violations.filter((v) => label.get(v) === 'raised')
  const hard = violations.filter((v) => label.get(v) !== 'raised')
  for (const v of violations) console.error(`ratchet ${label.get(v) as string}: ${v.what}: ${v.from} -> ${v.to} (${v.file})`)

  if (hard.length > 0) {
    console.error(
      `\nratchet: ${hard.length} number(s) in the tree are above what the ratchet holds. Bring them down. A raise made on purpose is a commit that starts with \`ratchet:\`, with the ceiling raised in the same commit by the user.`,
    )
    return 1
  }
  if (raised.length > 0) {
    if (marked) {
      console.error(`\nratchet: ${raised.length} number(s) raised, and the commit starts with \`ratchet:\`: allowed, and recorded in the history.`)
      return 0
    }
    console.error(
      `\nratchet: ${raised.length} number(s) rose since ${comparedWith}. A number rises only in a commit whose message starts with \`ratchet:\`, and that is the user's call.` +
        (opt.messageFile === null ? ' Lower them again, or leave this change for the user to commit.' : ''),
    )
    return 1
  }
  console.log(`ratchet: pass (counters, file sizes, and the gates' numbers against ${comparedWith}).`)
  return 0
}

try {
  process.exit(main())
} catch (e) {
  console.error(`ratchet: could not run: ${e instanceof Error ? e.message : String(e)}`)
  process.exit(2)
}
