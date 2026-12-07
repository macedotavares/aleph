#!/usr/bin/env -S npx tsx
// The README check (docs/plans/ch2-readmes-and-repo-map.md): every code folder
// under a package's `src` and under `packages/desktop/electron/main` holds a
// five-line README (purpose, exports, what it must not import).
//
//   pnpm check:readmes           checks the READMEs and that docs/quality/readme-rules.json is current
//   pnpm check:readmes --write   writes that file from the READMEs' third lines, then checks
//
// The rules file is what dependency-cruiser reads to forbid each folder's imports.
// Exit 0: clean. Exit 1: findings. Exit 2: it could not run.
import fs from 'node:fs'
import path from 'node:path'
import { git, repoRoot } from './files'
import { directoriesNeedingReadme, parseReadme, rulesFrom, type ReadmeContext, type SourceFile } from './readme-lib'

const write = process.argv.includes('--write')
const RULES = 'docs/quality/readme-rules.json'

function main(): number {
  const root = repoRoot()
  // why: the same listing `find-similar.ts` makes, with the code extensions this check reads
  const listed = git(root, ['ls-files', '-z', '-co', '--exclude-standard', '--', 'packages']).split('\0')
  const files: SourceFile[] = [...new Set(listed.filter((f) => /\.(ts|tsx|astro|mjs)$/.test(f)))]
    .filter((f) => fs.existsSync(path.join(root, f)))
    .sort()
    .map((f) => ({ path: f, text: fs.readFileSync(path.join(root, f), 'utf8').slice(0, 64) }))
  const dirs = directoriesNeedingReadme(files)
  const ctx: ReadmeContext = {
    folderExists: (p) => fs.existsSync(path.join(root, p)) && fs.statSync(path.join(root, p)).isDirectory(),
    packages: new Set(
      fs
        .readdirSync(path.join(root, 'packages'), { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => e.name),
    ),
  }

  const findings: string[] = []
  const readmes: Array<{ dir: string; text: string }> = []
  for (const dir of dirs) {
    const file = path.join(root, dir, 'README.md')
    if (!fs.existsSync(file)) {
      findings.push(`${dir}: no README.md.`)
      continue
    }
    const text = fs.readFileSync(file, 'utf8')
    const mine = parseReadme(dir, text, ctx)
    findings.push(...mine)
    if (mine.length === 0) readmes.push({ dir, text })
  }

  const expected = `${JSON.stringify(rulesFrom(readmes), null, 2)}\n`
  const rulesFile = path.join(root, RULES)
  if (write) {
    fs.mkdirSync(path.dirname(rulesFile), { recursive: true })
    if (!fs.existsSync(rulesFile) || fs.readFileSync(rulesFile, 'utf8') !== expected) fs.writeFileSync(rulesFile, expected)
  } else if (findings.length === 0 && (!fs.existsSync(rulesFile) || fs.readFileSync(rulesFile, 'utf8') !== expected)) {
    findings.push(`${RULES} is stale: run \`pnpm check:readmes --write\` and commit it.`)
  }

  for (const f of findings) console.error(f)
  if (findings.length > 0) {
    console.error(`check:readmes: ${String(findings.length)} ${findings.length === 1 ? 'finding' : 'findings'} across ${String(dirs.length)} folders.`)
    return 1
  }
  console.log(`check:readmes: ${String(dirs.length)} folders, every README in place.`)
  return 0
}

try {
  process.exit(main())
} catch (e) {
  console.error(`check:readmes: it could not run (${e instanceof Error ? e.message.split('\n')[0] : String(e)}).`)
  process.exit(2)
}
