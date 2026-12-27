import { describe, expect, it } from 'vitest'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkGit } from './check-bundled-git.js'

const DESKTOP = join(dirname(fileURLToPath(import.meta.url)), '..')
// dugite's development git, in the packaged layout (git/bin/git) the bundle carries.
const DEV_GIT = join(DESKTOP, 'node_modules', 'dugite', 'git', 'bin', 'git')

describe('check-bundled-git', () => {
  it('runs a git that commits, repacks and reads back, and names its version', () => {
    expect(checkGit(DEV_GIT)).toMatch(/^git version /u)
  })

  it('throws on a git that is not there', () => {
    expect(() => checkGit(join(DESKTOP, 'no-such-folder', 'git'))).toThrow(/ENOENT/u)
  })
})
