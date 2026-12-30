#!/usr/bin/env -S npx tsx
// Known vulnerabilities in the dependencies (docs/plans/code-health.md, CH1 step
// 8), as two commands that pass or fail with no one judging. Each runs a tool
// over the lockfile and compares the advisories it reports with the list of
// the ones known the day the gate went in (docs/quality/advisories-known.json).
// A new advisory fails the run; one the tool no longer reports is named, and
// `--tighten` takes it off the list so the gain is kept.
//
// `pnpm audit:deps` also holds the desktop app's Electron to its line
// (backlog #1451): it fails when the pinned Electron is in a major older than
// the three Electron supports, or behind its line's newest release, read from
// the registry's dist-tags. Electron's own advisories reach pnpm audit only
// once they are filed, and a line's patch releases carry Chromium's security
// fixes, so a version behind its line is a risk before any advisory names it.
//
//   pnpm audit:deps          pnpm audit (the registry's advisory service), and Electron's line
//   pnpm audit:osv           osv-scanner (OSV.dev), a second source: `brew install osv-scanner`
//   --init                   writes the tool's list from what it reports now (a first run)
//   --tighten                takes the advisories the tool no longer reports off the list
//
// Exit 0: nothing new. Exit 1: an advisory the list does not hold, or an
// Electron out of support or behind its line. Exit 2: the tool or the
// network could not be reached, which is no pass. The advisory
// service moves on its own, so these run on demand and at the end of a stage;
// the commit hook does not run them. A new advisory is dealt with by upgrading
// what carries it; the list grows only in a commit that starts with `ratchet:`.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {
  clearedAdvisories,
  electronProblems,
  installedElectron,
  newAdvisories,
  parseElectronView,
  parseOsv,
  parsePnpmAudit,
  tightenKnown,
  type Found,
  type Known,
} from './supply-chain-lib'

const KNOWN = 'docs/quality/advisories-known.json'
const root = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).stdout.trim()
const tool = process.argv.includes('--osv') ? 'osv' : 'pnpm'

function osvBinary(): string | null {
  const candidates = [
    process.env['QUALITY_TOOLS'] === undefined ? '' : path.join(process.env['QUALITY_TOOLS'], 'bin', 'osv-scanner'),
    ...(process.env['PATH'] ?? '').split(path.delimiter).map((d) => path.join(d, 'osv-scanner')),
  ]
  return candidates.find((c) => c !== '' && fs.existsSync(c)) ?? null
}

function report(): Found {
  if (tool === 'pnpm') {
    const r = spawnSync('pnpm', ['audit', '--json'], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
    return parsePnpmAudit(r.stdout)
  }
  const bin = osvBinary()
  if (bin === null)
    throw new Error('osv-scanner is not installed (brew install osv-scanner, or put its binary in the directory QUALITY_TOOLS names, under bin/).')
  const r = spawnSync(bin, ['scan', 'source', '--lockfile', path.join(root, 'pnpm-lock.yaml'), '--format', 'json'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  })
  // Exit 1 is osv-scanner's word for "found vulnerabilities".
  if (r.status !== 0 && r.status !== 1) throw new Error(`osv-scanner failed: ${(r.stderr || r.stdout).slice(0, 300)}`)
  return parseOsv(r.stdout)
}

/** What is wrong with the desktop app's Electron; throws when the registry can't be reached. */
function electronLine(): string[] {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'packages/desktop/package.json'), 'utf8')) as {
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
  }
  const installed = installedElectron(
    pkg.devDependencies?.['electron'] ?? pkg.dependencies?.['electron'],
    fs.readFileSync(path.join(root, 'pnpm-lock.yaml'), 'utf8'),
  )
  if ('problem' in installed) return [installed.problem]
  const r = spawnSync('pnpm', ['view', 'electron', 'dist-tags', 'time', '--json'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const view = parseElectronView(r.stdout)
  if (view === null) throw new Error(`the registry gave no dist-tags for electron: ${(r.stderr || r.stdout).slice(0, 300)}`)
  const problems = electronProblems(installed.version, view)
  if (problems.length === 0) console.log(`audit electron: pass (${installed.version}, the newest of its line).`)
  return problems
}

function main(): number {
  const live = report()
  const file = path.join(root, KNOWN)
  const known: Known = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as Known) : { pnpm: {}, osv: {} }
  const write = (next: Known): void => {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const sorted = (f: Found): Found => Object.fromEntries(Object.entries(f).sort(([a], [b]) => (a < b ? -1 : 1)))
    fs.writeFileSync(
      file,
      `${JSON.stringify({ about: 'Advisories known the day the audit gates went in (scripts/quality/audit-deps.ts), by tool and id. A new advisory fails `pnpm audit:deps` and `pnpm audit:osv`; `--tighten` drops the ones a tool no longer reports. A line added here is a commit that starts with `ratchet:`.', pnpm: sorted(next.pnpm), osv: sorted(next.osv) }, null, 2)}\n`,
    )
  }
  if (process.argv.includes('--init')) {
    if (Object.keys(known[tool]).length > 0) {
      console.error(`audit: the list for ${tool} exists. Use --tighten to lower it.`)
      return 2
    }
    write({ ...known, [tool]: live })
    console.log(`audit: wrote ${Object.keys(live).length} known advisories for ${tool} to ${KNOWN}.`)
    return 0
  }
  const fresh = newAdvisories(known[tool], live)
  const cleared = clearedAdvisories(known[tool], live)
  if (process.argv.includes('--tighten')) {
    write({ ...known, [tool]: tightenKnown(known[tool], live) })
    console.log(`audit: took ${cleared.length} cleared advisories off the ${tool} list.`)
    return 0
  }
  const electron = tool === 'pnpm' ? electronLine() : []
  for (const problem of electron) console.error(`audit electron: ${problem} Upgrade electron in packages/desktop/package.json.`)
  for (const [id, line] of Object.entries(fresh)) console.error(`audit ${tool}: new ${id}: ${line}`)
  if (cleared.length > 0) console.log(`audit ${tool}: ${cleared.length} known advisories are no longer reported. Run with --tighten to keep the gain.`)
  if (Object.keys(fresh).length > 0) {
    console.error(
      `\naudit ${tool}: ${Object.keys(fresh).length} advisory(ies) the list does not hold. Upgrade what carries them. A line added to ${KNOWN} is a commit that starts with \`ratchet:\`.`,
    )
    return 1
  }
  console.log(`audit ${tool}: pass (${Object.keys(live).length} reported, all known).`)
  return electron.length > 0 ? 1 : 0
}

try {
  process.exit(main())
} catch (e) {
  console.error(`audit ${tool}: could not run: ${e instanceof Error ? e.message : String(e)}`)
  process.exit(2)
}
