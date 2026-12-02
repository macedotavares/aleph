#!/usr/bin/env -S npx tsx
// The notes on dependencies and the lockfile's hosts (docs/plans/code-health.md,
// CH1 step 8). `pnpm check:dependencies` fails when:
//   - a package.json declares a dependency that has no line in docs/dependencies.md
//     (and is not on the frozen list of what the repo held when the notes began,
//     docs/quality/dependencies-known.json);
//   - a line has no reason, no word on its install script, a version other than the
//     declared one, or says "none" for a package whose installed copy runs a script;
//   - a line names a dependency nothing declares any more;
//   - the lockfile holds a package from a host other than the registry's, over http,
//     fetched from git or a folder, or with no sha512 hash.
// It reads files and runs no network call, so the commit hook can run it.
//
//   pnpm check:dependencies          the checks
//   pnpm check:dependencies --init   writes the frozen list from the tree (a first run)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { declaredDependencies, initialKnown, lockfileProblems, noteProblems, readNotes, type Declared, type KnownDependencies } from './supply-chain-lib'

const KNOWN = 'docs/quality/dependencies-known.json'
const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim()

const packageFiles = ['package.json', ...fs.readdirSync(path.join(root, 'packages')).map((p) => `packages/${p}/package.json`)].filter((f) =>
  fs.existsSync(path.join(root, f)),
)
const declared: Declared[] = packageFiles.flatMap((f) =>
  declaredDependencies(f, JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')) as Parameters<typeof declaredDependencies>[1]),
)
const rows = readNotes(fs.readFileSync(path.join(root, 'docs/dependencies.md'), 'utf8'))

if (process.argv.includes('--init')) {
  if (fs.existsSync(path.join(root, KNOWN))) {
    console.error(`dependencies: ${KNOWN} exists. A name is added to it only in a commit that starts with \`ratchet:\`.`)
    process.exit(2)
  }
  const known = initialKnown(declared, rows)
  fs.mkdirSync(path.dirname(path.join(root, KNOWN)), { recursive: true })
  fs.writeFileSync(
    path.join(root, KNOWN),
    `${JSON.stringify({ about: 'The dependencies each package.json held when docs/dependencies.md began (scripts/quality/check-dependencies.ts): none of these needs a line there. A dependency added later does. A name added here is a commit that starts with `ratchet:`.', known }, null, 2)}\n`,
  )
  console.log(`dependencies: wrote ${KNOWN}.`)
  process.exit(0)
}

const knownFile = path.join(root, KNOWN)
if (!fs.existsSync(knownFile)) {
  console.error(`dependencies: ${KNOWN} is missing. Run \`pnpm check:dependencies --init\` once.`)
  process.exit(2)
}
const known = (JSON.parse(fs.readFileSync(knownFile, 'utf8')) as { known: KnownDependencies }).known

/** Whether the installed copy of a package runs a script at install, found in the node_modules of the root or of the package that declares it. */
function installScripts(name: string): boolean | null {
  for (const dir of ['', ...packageFiles.map((f) => path.dirname(f))]) {
    const p = path.join(root, dir, 'node_modules', name, 'package.json')
    if (!fs.existsSync(p)) continue
    const scripts = (JSON.parse(fs.readFileSync(p, 'utf8')) as { scripts?: Record<string, string> }).scripts ?? {}
    return ['preinstall', 'install', 'postinstall'].some((s) => scripts[s] !== undefined)
  }
  return null
}

const problems = [...noteProblems(declared, rows, known, installScripts), ...lockfileProblems(fs.readFileSync(path.join(root, 'pnpm-lock.yaml'), 'utf8'))]
for (const p of problems) console.error(`dependencies: ${p}`)
if (problems.length > 0) process.exit(1)
console.log(`dependencies: pass (${declared.length} declared, ${rows.length} lines of notes, the lockfile's hosts and hashes).`)
