// The files the baseline measures (docs/plans/code-health.md, CH0): every
// tracked TypeScript file under packages/, sorted, each with its package, its
// top-level folder and its kind. A run reads the tracked files so that an
// untracked scratch file, a build output or node_modules never joins a count.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

/** source: what ships. test: specs, tests and their helpers. tooling: audit harness, scripts, configs. */
export type Kind = 'source' | 'test' | 'tooling'

export interface RepoFile {
  /** Path from the repo root, with `/`. */
  path: string
  pkg: string
  /** The first folder under the package, or `(root)` for a file beside its package.json. */
  folder: string
  kind: Kind
}

export function git(root: string, args: string[], maxBuffer = 512 * 1024 * 1024): string {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer })
}

export function repoRoot(): string {
  return execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: process.cwd(), encoding: 'utf8' }).trim()
}

const TEST_FOLDERS = new Set(['e2e', 'test', 'test-support'])
const TOOLING_FOLDERS = new Set(['audit', 'scripts'])

export function classify(file: string): RepoFile {
  const parts = file.split('/')
  const pkg = parts[1] ?? ''
  const rest = parts.slice(2)
  const folder = rest.length > 1 ? (rest[0] as string) : '(root)'
  const base = rest[rest.length - 1] as string
  let kind: Kind = 'source'
  if (/\.(test|spec)\.tsx?$/.test(base) || TEST_FOLDERS.has(folder) || base.startsWith('test-')) kind = 'test'
  else if (TOOLING_FOLDERS.has(folder) || (rest.length === 1 && /\.config\.ts$/.test(base))) kind = 'tooling'
  return { path: file, pkg, folder, kind }
}

/** Every tracked .ts and .tsx file under packages/ (declaration files left out), sorted. */
export function listFiles(root: string): RepoFile[] {
  const out = git(root, ['ls-files', '-z', '--', 'packages'])
  return out
    .split('\0')
    .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.d\.ts$/.test(f))
    .sort()
    .map(classify)
}

/** Tracked files under packages/ that a count leaves out, by extension (js, mjs, cjs, astro, swift). */
export function leftOut(root: string): Record<string, number> {
  const out = git(root, ['ls-files', '-z', '--', 'packages']).split('\0').filter(Boolean)
  const counts: Record<string, number> = {}
  for (const f of out) {
    if (/\.(ts|tsx)$/.test(f) && !/\.d\.ts$/.test(f)) continue
    if (/\/fixtures\//.test(f)) continue
    const m = /\.(d\.ts|js|mjs|cjs|jsx|astro|swift)$/.exec(f)
    if (m !== null) counts[m[1] as string] = (counts[m[1] as string] ?? 0) + 1
  }
  return counts
}

export function readSource(root: string, file: string): string {
  return fs.readFileSync(path.join(root, file), 'utf8')
}

/** A tsconfig's program: the name a run reports, its config and the files its include matches. */
export interface Program {
  name: string
  tsconfig: string
  files: string[]
}

const PROGRAMS: Array<[string, string]> = [
  ['api', 'packages/api/tsconfig.json'],
  ['desktop-main', 'packages/desktop/tsconfig.node.json'],
  ['desktop-renderer', 'packages/desktop/tsconfig.json'],
  ['embeddings', 'packages/embeddings/tsconfig.json'],
  ['org', 'packages/org/tsconfig.json'],
  ['shared', 'packages/shared/tsconfig.json'],
  ['site', 'packages/site/tsconfig.json'],
]

/**
 * The files each tsconfig includes, restricted to the measured files. A file
 * is in the first program that names it, so each is linted once. The files no
 * tsconfig names (end-to-end specs, the audit harness) come back as `rest`.
 */
export function programs(root: string, files: RepoFile[]): { programs: Program[]; rest: string[] } {
  const measured = new Set(files.map((f) => f.path))
  const taken = new Set<string>()
  const out: Program[] = []
  for (const [name, tsconfig] of PROGRAMS) {
    const abs = path.join(root, tsconfig)
    const cfg = ts.readConfigFile(abs, ts.sys.readFile)
    if (cfg.error !== undefined) throw new Error(`${tsconfig}: ${ts.flattenDiagnosticMessageText(cfg.error.messageText, '\n')}`)
    const parsed = ts.parseJsonConfigFileContent(cfg.config, ts.sys, path.dirname(abs))
    const mine: string[] = []
    for (const abs of parsed.fileNames) {
      const rel = path.relative(root, abs).split(path.sep).join('/')
      if (measured.has(rel) && !taken.has(rel)) {
        taken.add(rel)
        mine.push(rel)
      }
    }
    mine.sort()
    out.push({ name, tsconfig, files: mine })
  }
  const rest = files.map((f) => f.path).filter((f) => !taken.has(f))
  return { programs: out, rest }
}

/**
 * The git tree of `packages/` as the working tree holds it (tracked files, current
 * content), made in a throwaway index. It names the content a run measured, so the
 * hash is the same before and after that content is committed.
 */
export function packagesTree(root: string, scratch: string): string {
  const env = { ...process.env, GIT_INDEX_FILE: path.join(scratch, 'index') }
  const opts = { cwd: root, env, encoding: 'utf8' as const }
  execFileSync('git', ['read-tree', 'HEAD'], opts)
  execFileSync('git', ['add', '-u', '--', 'packages'], opts)
  return execFileSync('git', ['write-tree', '--prefix=packages/'], opts).trim()
}
