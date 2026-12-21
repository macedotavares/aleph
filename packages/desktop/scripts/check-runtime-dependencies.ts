// Checks that every package the built main process and preload load at
// runtime is a `dependency`, and that every `dependency` is one they load.
// electron-builder packs `dependencies` alone into app.asar; the renderer's
// packages are bundled by Vite into out/renderer and stay devDependencies,
// so their own copies never ship. A package the main process loads at
// runtime (an import kept external, or a createRequire like loro-crdt's and
// @mozilla/readability's) must stay a dependency, or the packaged app fails
// where `pnpm dev` works. The installer and port workflows run it after the
// build.
//
//   pnpm exec tsx scripts/check-runtime-dependencies.ts   (after electron-vite build)

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Named in the code but never loaded from the package: Electron provides
 * itself, and dugite is a path `pnpm dev` reads git from, where the packaged
 * app runs the git in resources/git (electron/main/index.ts, extraResources).
 */
const PROVIDED = new Set(['electron', 'dugite'])

/** Whether `code` names `name` as a module: a quoted specifier, the package or a path inside it. */
export function names(code: string, name: string): boolean {
  return [`"${name}"`, `"${name}/`, `'${name}'`, `'${name}/`].some((quoted) => code.includes(quoted))
}

/** What is wrong: a package the code loads that is not a dependency, and a dependency it never loads. */
export function runtimeProblems(code: string, dependencies: readonly string[], devDependencies: readonly string[]): string[] {
  const problems: string[] = []
  for (const name of devDependencies) {
    if (!PROVIDED.has(name) && names(code, name)) problems.push(`${name}: loaded by the main process or preload, so it must be a dependency`)
  }
  for (const name of dependencies) {
    if (!names(code, name)) problems.push(`${name}: a dependency the main process and preload never load; a devDependency keeps it out of the package`)
  }
  return problems
}

function builtCode(dir: string): string {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(c|m)?js$/u.test(entry.name))
    .map((entry) => readFileSync(join(entry.parentPath, entry.name), 'utf8'))
    .join('\n')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
  }
  const code = builtCode(join(root, 'out/main')) + builtCode(join(root, 'out/preload'))
  const problems = runtimeProblems(code, Object.keys(pkg.dependencies ?? {}), Object.keys(pkg.devDependencies ?? {}))
  for (const problem of problems) console.error(problem)
  if (problems.length > 0) process.exit(1)
  console.log(`runtime dependencies: the ${Object.keys(pkg.dependencies ?? {}).length} the main process loads, no more`)
}
