#!/usr/bin/env node
// The type check for the packages some files belong to (docs/quality/gates.md,
// Type check). Each package's `tsc --noEmit` takes 0.5 to 4 s here, so the
// hook runs the programs the files are in, side by side. A change in `shared`
// or `org` also checks the packages that read them, and a change in `identity`
// or `export` checks desktop's main process, which imports both. A change in
// `look` checks desktop's renderer, which draws its glyphs. A change in `shared`
// or `identity` also checks the relay, and a change in the relay checks the
// instance, which compiles it. Desktop's `e2e` and
// `audit` folders are programs of their own (#1272). The test-helper folders
// are in no program yet: the full `pnpm typecheck` covers those.
//
//   node scripts/quality/hooks/typecheck-changed.mjs <files...>
import fs from 'node:fs'
import path from 'node:path'
import { relative, repoRoot, run } from './lib.mjs'

const root = repoRoot()
const files = process.argv
  .slice(2)
  .map((f) => relative(root, f))
  .filter((f) => /^packages\/.*\.(ts|tsx)$/.test(f))

/** [package folder, tsconfig] pairs. */
const programs = new Map()
const add = (dir, config = 'tsconfig.json') => programs.set(`${dir} ${config}`, [dir, config])
for (const f of files) {
  const [, pkg, ...rest] = f.split('/')
  const dir = `packages/${pkg}`
  if (pkg === 'desktop') {
    const top = rest[0]
    if (top === 'src') add(dir)
    if (top === 'e2e' || top === 'audit') add(dir, `${top}/tsconfig.json`)
    if (
      top === 'electron' ||
      (top === 'scripts' && rest.length === 2) ||
      f === 'packages/desktop/audit/budget-check.ts' ||
      f === 'packages/desktop/audit/budgets.ts'
    )
      add(dir, 'tsconfig.node.json')
  } else if (['org', 'shared', 'api', 'embeddings', 'identity', 'export', 'look', 'relay'].includes(pkg) && rest[0] === 'src') {
    add(dir)
    if (pkg === 'shared' || pkg === 'org') {
      add('packages/desktop')
      add('packages/desktop', 'tsconfig.node.json')
      add('packages/api')
    }
    // why: desktop's main process imports identity (its key store) and export (the document's export)
    if (pkg === 'identity' || pkg === 'export') add('packages/desktop', 'tsconfig.node.json')
    // why: the renderer draws the look's glyphs; the instance's pages join here once they import the look
    if (pkg === 'look') add('packages/desktop')
    // why: the relay imports shared and identity, and the instance compiles the relay it attaches
    if (pkg === 'shared' || pkg === 'identity') add('packages/relay')
    if (pkg === 'relay') add('packages/api')
  }
}
if (programs.size === 0) process.exit(0)

const tsc = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc')
if (!fs.existsSync(tsc)) {
  console.error('typecheck: typescript is not installed here (run pnpm install). Nothing was checked.')
  process.exit(0)
}
const results = await Promise.all(
  [...programs.values()].map(async ([dir, config]) => ({
    dir,
    config,
    ...(await run(process.execPath, [tsc, '--noEmit', '-p', path.join(root, dir, config)], { cwd: path.join(root, dir) })),
  })),
)
let failed = 0
for (const r of results) {
  if (r.status === 0) continue
  failed++
  console.error(`typecheck: ${r.dir}/${r.config} fails:`)
  process.stderr.write(r.stdout.split('\n').slice(0, 40).join('\n') + '\n')
  process.stderr.write(r.stderr)
}
process.exit(failed === 0 ? 0 : 1)
