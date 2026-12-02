#!/usr/bin/env node
// Prettier, checked on some files (docs/quality/gates.md, Formatting). The repo
// was not written with Prettier: about a third of its files already match
// `.prettierrc.json`. So a file that did not match at HEAD is left as it is,
// and a file that matched at HEAD, or that HEAD does not hold, must still
// match. No file is rewritten: the failure names the command that does it.
//
//   node scripts/quality/hooks/format-check.mjs <files...>   (paths from the repo root, or absolute)
import fs from 'node:fs'
import path from 'node:path'
import prettier from 'prettier'
import { headText, relative, repoRoot } from './lib.mjs'

const root = repoRoot()
const files = process.argv.slice(2).map((f) => relative(root, f))
let failed = 0

for (const rel of files) {
  const abs = path.join(root, rel)
  if (!fs.existsSync(abs)) continue
  const info = await prettier.getFileInfo(abs, { ignorePath: path.join(root, '.prettierignore') })
  if (info.ignored || info.inferredParser === null) continue
  const options = { ...(await prettier.resolveConfig(abs)), filepath: abs }
  if (await prettier.check(fs.readFileSync(abs, 'utf8'), options)) continue
  const before = headText(root, rel)
  if (before !== null && !(await prettier.check(before, options))) {
    console.log(`format: ${rel} differs from Prettier's output, as it did at HEAD: left as it is.`)
    continue
  }
  failed++
  console.error(
    `format: ${rel} does not match Prettier's output${before === null ? ' (a new file)' : ' (it matched at HEAD)'}. Fix: pnpm exec prettier --write ${rel}`,
  )
}
process.exit(failed === 0 ? 0 : 1)
