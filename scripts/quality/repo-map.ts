#!/usr/bin/env -S npx tsx
// The repo map (docs/plans/ch2-readmes-and-repo-map.md): writes docs/repo-map.md,
// the most-imported exported symbols of each area, ranked, small and the same
// bytes on an unchanged tree. Run it before writing a helper.
//
//   pnpm repo-map              reads the working tree (tracked and new files)
//   pnpm repo-map --staged     reads the git index, so another session's uncommitted
//                              files never enter a commit's map (the commit hook's mode)
//   pnpm repo-map --check      writes nothing, exits 1 when the file differs
//   pnpm repo-map --top <n>    caps every area at n symbols (for tests)
//
// The file is written only when its content changed.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { git, repoRoot } from './files'
import { packageExports, rank, renderMap, type SourceFile } from './repo-map-lib'

const args = process.argv.slice(2)
const staged = args.includes('--staged')
const check = args.includes('--check')
const topArg = args.indexOf('--top')
const top = topArg >= 0 ? Number(args[topArg + 1]) : undefined
const isCode = (f: string): boolean => /\.(ts|tsx)$/.test(f) && !f.endsWith('.d.ts')
/** A package's manifest, read for the sub-paths it exports (`@aleph/shared/clock`). */
const isManifest = (f: string): boolean => /^packages\/[^/]+\/package\.json$/.test(f)

// why: the same listing `find-similar.ts` makes, written again because that one is private to its entry script
function workingTree(root: string, keep: (f: string) => boolean): SourceFile[] {
  const listed = git(root, ['ls-files', '-z', '-co', '--exclude-standard', '--', 'packages']).split('\0')
  return [...new Set(listed.filter(keep))]
    .filter((f) => fs.existsSync(path.join(root, f)))
    .sort()
    .map((f) => ({ path: f, text: fs.readFileSync(path.join(root, f), 'utf8') }))
}

/** The index's blobs, read through one `git cat-file --batch`. */
function indexTree(root: string, keep: (f: string) => boolean): SourceFile[] {
  const entries = git(root, ['ls-files', '-s', '-z', '--', 'packages'])
    .split('\0')
    .filter(Boolean)
    .map((e) => {
      const tab = e.indexOf('\t')
      return { sha: e.slice(0, tab).split(' ')[1] as string, path: e.slice(tab + 1) }
    })
    .filter((e) => keep(e.path))
    .sort((a, b) => (a.path < b.path ? -1 : 1))
  const out = execFileSync('git', ['cat-file', '--batch'], { cwd: root, input: entries.map((e) => `${e.sha}\n`).join(''), maxBuffer: 1024 * 1024 * 1024 })
  const files: SourceFile[] = []
  let at = 0
  for (const e of entries) {
    const nl = out.indexOf(0x0a, at)
    const size = Number(out.subarray(at, nl).toString('utf8').split(' ')[2])
    files.push({ path: e.path, text: out.subarray(nl + 1, nl + 1 + size).toString('utf8') })
    at = nl + 1 + size + 1
  }
  return files
}

const root = repoRoot()
const read = staged ? indexTree : workingTree
const text = renderMap(rank(read(root, isCode), packageExports(read(root, isManifest))), top)
const file = path.join(root, 'docs/repo-map.md')
const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
const lines = String(text.split('\n').length - 1)
const bytes = String(Buffer.byteLength(text))

if (check) {
  if (current === text) console.log('docs/repo-map.md is current')
  else {
    console.error('docs/repo-map.md is stale: run `pnpm repo-map` and commit it.')
    process.exit(1)
  }
} else if (current === text) console.log('docs/repo-map.md unchanged')
else {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
  console.log(`docs/repo-map.md written (${lines} lines, ${bytes} bytes)`)
}
