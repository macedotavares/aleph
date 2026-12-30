// The commit hook's scripts (docs/plans/code-health.md, CH1 step 6), each run
// in a throwaway git repository: the format check's rule about files that
// were not formatted at HEAD, the secrets scan on a seeded token, the lint and
// type-check scripts with nothing to check, and the hook configuration's jobs.

import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const hooks = path.join(root, 'scripts/quality/hooks')

describe('the commit hook scripts', () => {
  const made: string[] = []
  afterAll(() => {
    for (const dir of made) rmSync(dir, { recursive: true, force: true })
  })

  const git = (cwd: string, ...args: string[]): string =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' })
  const node = (cwd: string, script: string, args: string[], env: Record<string, string> = {}): { status: number; output: string } => {
    const r = spawnSync(process.execPath, [path.join(hooks, script), ...args], { cwd, encoding: 'utf8', env: { ...process.env, ...env } })
    return { status: r.status ?? -1, output: r.stdout + r.stderr }
  }
  const repo = (): string => {
    const dir = mkdtempSync(path.join(tmpdir(), 'aleph-hooks-seed-'))
    made.push(dir)
    git(dir, 'init', '-q', '-b', 'main')
    copyFileSync(path.join(root, '.prettierrc.json'), path.join(dir, '.prettierrc.json'))
    copyFileSync(path.join(root, '.prettierignore'), path.join(dir, '.prettierignore'))
    writeFileSync(path.join(dir, 'README.txt'), 'seed\n')
    git(dir, 'add', '-A')
    git(dir, 'commit', '-q', '-m', 'first')
    return dir
  }
  const write = (dir: string, file: string, text: string): void => {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    writeFileSync(path.join(dir, file), text)
  }

  const FORMATTED = 'export const a = 1\n'
  const UNFORMATTED = 'export const   a = 1;\n'

  describe('format-check', () => {
    it('passes a new file that matches the format and fails one that does not, naming the fix', () => {
      const dir = repo()
      write(dir, 'a.ts', FORMATTED)
      expect(node(dir, 'format-check.mjs', ['a.ts']).status).toBe(0)
      write(dir, 'b.ts', UNFORMATTED)
      const r = node(dir, 'format-check.mjs', ['b.ts'])
      expect(r.status).toBe(1)
      expect(r.output).toContain('pnpm exec prettier --write b.ts')
    }, 30_000)

    it('fails a file that matched at HEAD and no longer does', () => {
      const dir = repo()
      write(dir, 'a.ts', FORMATTED)
      git(dir, 'add', '-A')
      git(dir, 'commit', '-q', '-m', 'a')
      write(dir, 'a.ts', UNFORMATTED)
      const r = node(dir, 'format-check.mjs', ['a.ts'])
      expect(r.status).toBe(1)
      expect(r.output).toContain('it matched at HEAD')
    }, 30_000)

    it('leaves a file that did not match at HEAD as it is, and leaves ignored files alone', () => {
      const dir = repo()
      write(dir, 'old.ts', UNFORMATTED)
      git(dir, 'add', '-A')
      git(dir, 'commit', '-q', '-m', 'old')
      write(dir, 'old.ts', 'export const   a = 2;\n')
      const r = node(dir, 'format-check.mjs', ['old.ts'])
      expect(r.status).toBe(0)
      expect(r.output).toContain('left as it is')
      write(dir, 'packages/x/fixtures/seed.ts', UNFORMATTED)
      expect(node(dir, 'format-check.mjs', ['packages/x/fixtures/seed.ts']).status).toBe(0)
    }, 30_000)
  })

  describe('gitleaks', () => {
    const tools = process.env['QUALITY_TOOLS'] ?? ''
    const have = tools !== '' && existsSync(path.join(tools, 'bin', 'gitleaks'))

    it.skipIf(!have)(
      'refuses a staged token and passes a staged file with none',
      () => {
        const dir = repo()
        const token = `ghp_${Array.from({ length: 36 }, () => 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[Math.floor(Math.random() * 62)]).join('')}`
        write(dir, 'clean.ts', 'export const a = 1\n')
        git(dir, 'add', 'clean.ts')
        expect(node(dir, 'gitleaks.mjs', ['--staged'], { QUALITY_TOOLS: tools }).status).toBe(0)
        write(dir, 'leak.ts', `export const t = '${token}'\n`)
        git(dir, 'add', 'leak.ts')
        const r = node(dir, 'gitleaks.mjs', ['--staged'], { QUALITY_TOOLS: tools })
        expect(r.status).toBe(1)
        expect(r.output).toContain('a secret may be in this change')
        expect(r.output).not.toContain(token)
      },
      30_000,
    )

    it('warns and passes on a machine without gitleaks', () => {
      const dir = repo()
      const r = node(dir, 'gitleaks.mjs', ['--staged'], { PATH: '/usr/bin:/bin', QUALITY_TOOLS: '' })
      expect(r.status).toBe(0)
      expect(r.output).toContain('not installed')
    }, 30_000)
  })

  it('has nothing to do for files no check covers', () => {
    const dir = repo()
    write(dir, 'notes.md', '# notes\n')
    expect(node(dir, 'lint-files.mjs', ['notes.md', 'packages/a/src/gone.ts']).status).toBe(0)
    expect(node(dir, 'typecheck-changed.mjs', ['notes.md', 'packages/zz/src/a.ts']).status).toBe(0)
  }, 30_000)

  it('names each job of the commit hook, and the one of the message hook', () => {
    const text = readFileSync(path.join(root, 'lefthook.yml'), 'utf8')
    for (const job of [
      'eslint',
      'prettier',
      'typecheck',
      'knip',
      'depcruise',
      'jscpd',
      'dependencies',
      'style-tests',
      'readmes',
      'repo-map',
      'gitleaks',
      'ratchet',
    ])
      expect(text, job).toMatch(new RegExp(`^ {4}${job}:`, 'm'))
    expect(text).toMatch(/^commit-msg:/m)
    expect(text).toContain('check:ratchet --message-file {1}')
    expect(text).toContain('--skip-rises')
    // The dead-code job compares knip's live counts with the baseline (backlog #1258), as knip's own exit code passes a rise in a warn kind.
    expect(text).toContain('hooks/knip-check.mjs')
  })

  it('runs the push check as a script, since lefthook skips a pre-push command when the branch checked out has nothing new', () => {
    const text = readFileSync(path.join(root, 'lefthook.yml'), 'utf8')
    expect(text).toMatch(/^pre-push:\n {2}scripts:\n {4}'push-history\.sh':\n {6}runner: sh\n {6}use_stdin: true$/m)
    expect(readFileSync(path.join(root, '.lefthook/pre-push/push-history.sh'), 'utf8')).toContain('exec pnpm -s check:push-history "$@"')
  })
})
