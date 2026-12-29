// The push check's own test (push-history-lib.ts), over small repositories made here: a clean
// history, and an old one that shares no commit with it.

import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { isArchive, parsePushed, pushFindings } from './push-history-lib'

const ZERO = '0'.repeat(40)
let dir: string
let repo: string
let clean: string

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], { cwd, encoding: 'utf8', stdio: 'pipe' }).trim()
const commit = (message: string) => git(repo, 'commit', '--allow-empty', '--no-verify', '-m', message)
const ref = (name: string) => ({ local: `refs/heads/${name}`, sha: git(repo, 'rev-parse', name), remote: `refs/heads/${name}` })

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'aleph-push-history-'))
  repo = path.join(dir, 'repo')
  git(dir, 'init', '-q', '-b', 'main', repo)
  commit('the clean start')
  clean = git(repo, 'rev-parse', 'HEAD')
  commit('work')
  git(repo, 'checkout', '-q', '--orphan', 'old')
  commit('the old start')
  git(repo, 'checkout', '-q', '-b', 'merged', 'main')
  git(repo, 'merge', '-q', '--no-verify', '--allow-unrelated-histories', '-m', 'old into new', 'old')
  git(repo, 'tag', '-a', 'v-old', '-m', 'a tag', 'old')
})

afterAll(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('pushFindings', () => {
  it('passes a ref that starts at the clean commit', () => {
    expect(pushFindings(repo, [ref('main')], [clean])).toEqual([])
  })

  it('refuses an old branch, and an old annotated tag', () => {
    expect(pushFindings(repo, [ref('old')], [clean])).toEqual([expect.stringMatching(/^refs\/heads\/old .* is on another history/)])
    expect(pushFindings(repo, [ref('v-old')], [clean])).toHaveLength(1)
  })

  it('refuses the old history merged into the new, which GitHub takes as a normal push', () => {
    expect(pushFindings(repo, [ref('merged')], [clean])).toEqual([expect.stringMatching(/has another history merged into it/)])
  })

  it('names each refused ref of a push of several', () => {
    expect(pushFindings(repo, [ref('main'), ref('old'), ref('merged')], [clean])).toHaveLength(2)
  })

  it('refuses a shallow clone, with the command that fetches the rest', () => {
    const shallow = path.join(dir, 'shallow')
    git(dir, 'clone', '-q', '--depth', '1', '--branch', 'main', `file://${repo}`, shallow)
    const sha = git(shallow, 'rev-parse', 'HEAD')
    expect(pushFindings(shallow, [{ local: 'main', sha, remote: 'main' }], [clean])).toEqual([expect.stringContaining('git fetch --unshallow')])
  })
})

describe('parsePushed', () => {
  it('reads the lines git hands the hook, and leaves out a deletion', () => {
    expect(parsePushed(`refs/heads/a 1234 refs/heads/b ${ZERO}\n(delete) ${ZERO} refs/heads/c 5678\n`)).toEqual([
      { local: 'refs/heads/a', sha: '1234', remote: 'refs/heads/b' },
    ])
    expect(parsePushed('')).toEqual([])
  })
})

describe('isArchive', () => {
  it.each(['https://github.com/macedotavares/aleph-archive', 'git@github.com:macedotavares/aleph-archive.git'])('knows %s', (url) => {
    expect(isArchive(url)).toBe(true)
  })

  it.each(['https://github.com/macedotavares/aleph', 'git@github.com:someone/aleph.git', '/tmp/aleph-archive-copy'])('checks a push to %s', (url) => {
    expect(isArchive(url)).toBe(false)
  })
})
