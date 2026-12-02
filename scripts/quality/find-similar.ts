#!/usr/bin/env -S npx tsx
// Find what exists before writing it (docs/plans/code-health.md, CH2). A session
// cannot hold files of 3,000 lines, so it writes a helper that is already there.
// This reads the functions every TypeScript file under packages/ declares at its
// top level, tests left out, and answers four questions. Run it before writing a
// helper, a formatter, a path function or a parser.
//
//   pnpm find-similar <words>                  by name: `pnpm find-similar debounce`, `pnpm find-similar "format bytes"`
//   pnpm find-similar "(path: string): string" by signature: the same parameter types and return type
//   pnpm find-similar --like <file>[:<name>]   by body: the functions built like this one, renamed or not
//   pnpm find-similar --duplicates             every body that stands in more than one place
//   --min-size <n>                             tokens a body needs to count as a copy (default 30)
//   --tests                                    index the tests too
//
// A file that is new and untracked is read too, so a helper written a minute ago
// is found. Nothing is cached: a run reads the tree and takes about ten seconds.
import fs from 'node:fs'
import path from 'node:path'
import { git, repoRoot } from './files'
import { duplicateGroups, indexSource, searchByBody, searchByName, searchBySignature, type FunctionEntry, type Match } from './find-similar-lib'

const args = process.argv.slice(2)

function option(name: string): string | undefined {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}

const minSize = Number(option('--min-size') ?? '30')
const withTests = args.includes('--tests')

function isTestFile(file: string): boolean {
  return /\.(test|spec)\.tsx?$/.test(file) || /\/(e2e|test|test-support|audit)\//.test(file)
}

function sourceFiles(root: string): string[] {
  const listed = git(root, ['ls-files', '-z', '-co', '--exclude-standard', '--', 'packages']).split('\0')
  const files = new Set(listed.filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith('.d.ts')))
  return [...files].filter((f) => (withTests || !isTestFile(f)) && fs.existsSync(path.join(root, f))).sort()
}

function buildIndex(root: string): FunctionEntry[] {
  return sourceFiles(root).flatMap((f) => indexSource(f, fs.readFileSync(path.join(root, f), 'utf8')))
}

function line(e: FunctionEntry): string {
  return `${e.exported ? 'export ' : 'local  '} ${e.name}  ${e.file}:${String(e.line)}  ${e.signature}`
}

function print(title: string, matches: Match[]): void {
  console.log(`${title}: ${String(matches.length)}`)
  for (const m of matches) console.log(`  ${line(m.entry)}\n      ${m.why}`)
}

function like(index: FunctionEntry[], spec: string): void {
  const [file = '', name] = spec.split(/:(?=[^/]*$)/)
  const inFile = index.filter((e) => e.file === file || e.file.endsWith(`/${file}`))
  const picked = inFile.filter((e) => (name === undefined ? true : e.name === name || String(e.line) === name))
  if (picked.length === 0) {
    console.error(`find-similar: no function found in ${spec}. Give a path from the repo root, and a name or a line after a colon.`)
    process.exit(2)
  }
  for (const target of picked) {
    const found = searchByBody(index, target, minSize)
    console.log(`${line(target)}  (${String(target.size)} tokens)`)
    if (target.size < minSize) console.log(`  under ${String(minSize)} tokens: too small to be called a copy (--min-size lowers it)`)
    else if (found.length === 0) console.log('  nothing is built like it')
    for (const m of found) console.log(`  ${line(m.entry)}\n      ${m.why}`)
  }
}

function duplicates(index: FunctionEntry[]): void {
  const groups = duplicateGroups(index, minSize)
  console.log(`bodies standing in more than one place: ${String(groups.length)}`)
  for (const g of groups) {
    console.log(`  ${String(g.length)} places, ${String(g[0]?.size ?? 0)} tokens each`)
    for (const e of g) console.log(`    ${line(e)}`)
  }
}

function main(): void {
  const index = buildIndex(repoRoot())
  const likeSpec = option('--like')
  const free = args.filter((a, i) => !a.startsWith('--') && !['--like', '--min-size'].includes(args[i - 1] ?? ''))
  if (likeSpec !== undefined) like(index, likeSpec)
  else if (args.includes('--duplicates')) duplicates(index)
  else if (free.length > 0) {
    const query = free.join(' ')
    if (query.includes('(')) print(`signature ${query}`, searchBySignature(index, query))
    else print(`name ${query}`, searchByName(index, query))
  } else {
    console.error('find-similar: give words, a signature, --like <file>[:<name>] or --duplicates. See the head of scripts/quality/find-similar.ts.')
    process.exit(2)
  }
  console.log(`(${String(index.length)} functions read)`)
}

main()
