// Checks that the git a bundle carries runs, and reads back what it wrote
// (docs/plans/windows-releases.md, decision 12). It makes a commit in a folder
// of its own, repacks it (repack starts pack-objects through git's own folder),
// and reads the note back, all through Aleph's own createGit, so the check runs
// the environment History runs in. release-installer.ts runs it on each
// runner's unpacked bundle, and release.ts runs it on the signed Mac app. Run
// alone, with the folder that holds git/bin/git (the packaged app's Resources):
//
//   pnpm exec tsx scripts/check-bundled-git.ts <resources folder>

import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { createGit } from '../electron/main/history/git'
import { bundledGit } from '../electron/main/platform'

const NOTE = 'A note made up for the check.\n'

/**
 * Runs `binary` through Aleph's git runner in a folder of its own, and returns its
 * version once it has read back the note it committed. Throws when any step fails.
 */
export function checkGit(binary: string): string {
  const folder = mkdtempSync(join(tmpdir(), 'aleph-check-git-'))
  try {
    const git = createGit(binary, join(folder, '.git'))
    git.runSync(['init', '--quiet'])
    const blob = git.runSync(['hash-object', '-w', '--stdin'], NOTE).trim()
    const tree = git.runSync(['mktree'], `100644 blob ${blob}\tnote.org\n`).trim()
    const commit = git.runSync(['commit-tree', tree, '-m', 'check'], undefined, Date.UTC(2026, 0, 1)).trim()
    git.runSync(['update-ref', 'refs/heads/main', commit])
    git.runSync(['repack', '-a', '-d', '-q'])
    if (git.runSync(['cat-file', '-p', `${commit}:note.org`]) !== NOTE) throw new Error('the bundled git read back something else')
    return git.runSync(['--version']).trim()
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [resources] = process.argv.slice(2)
  if (resources === undefined) {
    console.error('usage: check-bundled-git.ts <resources folder>')
    process.exit(2)
  }
  const binary = bundledGit(process.platform, { packaged: true, resourcesPath: resources, appPath: '' })
  if (!existsSync(binary)) {
    console.error(`no git at ${binary}`)
    process.exit(1)
  }
  try {
    console.log(`The bundled git runs: ${checkGit(binary)}`)
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err))
    process.exit(1)
  }
}
