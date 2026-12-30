// The supply-chain checks' own test (docs/plans/code-health.md, CH1 step 8): the
// known-advisories lists, the lockfile's hosts and hashes, and the notes on
// dependencies. The rules are functions of data, held here with small made-up
// input; `check-dependencies.ts` runs in a throwaway repository, where a
// dependency with no line is refused and one with a line passes.

import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import {
  addedDependencies,
  addedIds,
  clearedAdvisories,
  declaredDependencies,
  electronProblems,
  initialKnown,
  installedElectron,
  lockfileProblems,
  newAdvisories,
  noteProblems,
  parseElectronView,
  parseOsv,
  parsePnpmAudit,
  readNotes,
  readResolutions,
  tightenKnown,
} from './supply-chain-lib'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

const NOTES = `| Package | Version | Where | Reason | Install script |
| --- | --- | --- | --- | --- |
| \`left-pad\` | 1.3.0 | root, dev | Pads a string on the left for the report's columns. | none |
| \`fast-thing\` | ^2.0.0 (2.1.4 locked) | desktop | Parses a thing quickly in the main process. | postinstall: fetches a binary |
`

describe('the known advisories', () => {
  it('reads what pnpm audit and osv-scanner print', () => {
    const pnpm = JSON.stringify({ advisories: { a: { id: 11, module_name: 'tar', severity: 'high', title: 'a symlink escape' } } })
    expect(parsePnpmAudit(pnpm)).toEqual({ '11': 'tar (high): a symlink escape' })
    expect(() => parsePnpmAudit('ERR_PNPM_AUDIT_BAD_RESPONSE')).toThrow(/printed no report/)
    const osv = JSON.stringify({
      results: [
        {
          packages: [
            { package: { name: 'tar', version: '6.0.0' }, vulnerabilities: [{ id: 'GHSA-1', summary: 'escape' }] },
            { package: { name: 'tar', version: '7.0.0' }, vulnerabilities: [{ id: 'GHSA-1' }] },
          ],
        },
      ],
    })
    expect(parseOsv(osv)).toEqual({ 'GHSA-1': 'tar@6.0.0: escape; tar@7.0.0' })
    expect(parseOsv('{}')).toEqual({})
  })

  it('names a new advisory, a cleared one, and lowers the list without raising it', () => {
    const known = { '1': 'a', '2': 'b' }
    const live = { '2': 'b', '3': 'c' }
    expect(newAdvisories(known, live)).toEqual({ '3': 'c' })
    expect(clearedAdvisories(known, live)).toEqual(['1'])
    expect(tightenKnown(known, live)).toEqual({ '2': 'b' })
    expect(newAdvisories(known, known)).toEqual({})
    expect(addedIds(known, live)).toEqual(['3'])
  })
})

describe('the lockfile', () => {
  const lock = (resolutions: string[], specifiers: string[] = []): string =>
    [
      "lockfileVersion: '9.0'",
      '',
      'importers:',
      '',
      '  .:',
      '    devDependencies:',
      ...specifiers.flatMap((s, i) => [`      dep${i}:`, `        specifier: ${s}`, '        version: 1.0.0']),
      '',
      'packages:',
      '',
      ...resolutions.flatMap((r, i) => [`  pkg${i}@1.0.0:`, `    resolution: {${r}}`, '']),
      'snapshots:',
      '',
    ].join('\n')
  const SHA = 'integrity: sha512-AAAA=='

  it('passes packages from the registry with a sha512 hash, and reads the entries', () => {
    const text = lock([SHA, `${SHA}, tarball: https://registry.npmjs.org/x/-/x-1.0.0.tgz`], ['^1.2.0', 'workspace:*'].slice(0, 1))
    expect(lockfileProblems(text)).toEqual([])
    expect(readResolutions(text).map((r) => r.key)).toEqual(['pkg0@1.0.0', 'pkg1@1.0.0'])
  })

  it.each([
    [`${SHA}, tarball: https://evil.example.com/x.tgz`, 'a tarball from evil.example.com'],
    [`${SHA}, tarball: http://registry.npmjs.org/x.tgz`, 'a tarball over http'],
    ['integrity: sha1-AAAA', 'not sha512'],
    ['tarball: https://registry.npmjs.org/x.tgz', 'no integrity hash'],
    ['type: git, repo: https://github.com/a/b, commit: 0123456789012345678901234567890123456789', 'fetched from git'],
    ['directory: ../x, type: directory', 'a folder on a disk'],
  ])('refuses %s', (resolution, finding) => {
    const problems = lockfileProblems(lock([resolution]))
    expect(problems.join('\n')).toContain(finding)
  })

  it('refuses a direct dependency that names a git address or a folder', () => {
    expect(lockfileProblems(lock([SHA], ['github:someone/thing'])).join('\n')).toContain('specifier points outside the registry: github:someone/thing')
    expect(lockfileProblems(lock([SHA], ['file:../x'])).join('\n')).toContain('file:../x')
  })

  it("passes the repo's own lockfile", () => {
    expect(lockfileProblems(readFileSync(path.join(root, 'pnpm-lock.yaml'), 'utf8'))).toEqual([])
  })
})

describe('the notes on dependencies', () => {
  const declared = [
    { file: 'package.json', name: 'left-pad', specifier: '1.3.0' },
    { file: 'packages/desktop/package.json', name: 'fast-thing', specifier: '^2.0.0' },
    { file: 'package.json', name: 'old-thing', specifier: '^1.0.0' },
  ]
  const rows = readNotes(NOTES)
  const known = { 'package.json': ['old-thing'] }
  const noScript = (): boolean | null => null

  it('reads the table and the declared dependencies, leaving workspace links out', () => {
    expect(rows.map((r) => r.name)).toEqual(['left-pad', 'fast-thing'])
    expect(rows[1]?.installScript).toBe('postinstall: fetches a binary')
    expect(
      declaredDependencies('package.json', { dependencies: { a: '1.0.0', '@aleph/shared': 'workspace:*' }, devDependencies: { b: '^2.0.0' } }).map(
        (d) => d.name,
      ),
    ).toEqual(['a', 'b'])
  })

  it('passes when every dependency has a line or is on the frozen list', () => {
    expect(noteProblems(declared, rows, known, noScript)).toEqual([])
  })

  it('refuses a dependency with no line, and a line for a dependency nothing declares', () => {
    const more = [...declared, { file: 'packages/api/package.json', name: 'shiny-new', specifier: '^3.0.0' }]
    expect(noteProblems(more, rows, known, noScript).join('\n')).toContain('declares shiny-new (^3.0.0) with no line in docs/dependencies.md')
    expect(noteProblems(declared.slice(1), rows, known, noScript).join('\n')).toContain('a line for left-pad, which no package.json declares any more')
  })

  it('refuses a line with no reason, no word on the install script, or another version', () => {
    const thin = readNotes(
      '| `left-pad` | 1.3.0 | root, dev | pads | none |\n| `fast-thing` | ^2.0.0 | desktop | Parses a thing quickly in the main process. |  |\n',
    )
    const problems = noteProblems(declared, thin, known, noScript).join('\n')
    expect(problems).toContain('the line for left-pad gives no reason')
    const stale = readNotes(NOTES.replace('1.3.0', '0.9.0'))
    expect(noteProblems(declared, stale, known, noScript).join('\n')).toContain('the line for left-pad says 0.9.0, and the package.json says 1.3.0')
    expect(
      noteProblems(
        declared,
        readNotes(
          NOTES.replace(
            "| 1.3.0 | root, dev | Pads a string on the left for the report's columns. | none |",
            "| 1.3.0 | root, dev | Pads a string on the left for the report's columns. |  |",
          ),
        ),
        known,
        noScript,
      ).join('\n'),
    ).toContain('says nothing on an install script')
  })

  it('refuses a line that says none for a package whose installed copy runs a script', () => {
    const problems = noteProblems(declared, rows, known, (name) => name === 'left-pad')
    expect(problems.join('\n')).toContain('the line for left-pad says it has no install script, and the installed package runs one')
    expect(problems.join('\n')).not.toContain('fast-thing says it has no')
  })

  it("freezes the first run's undocumented dependencies, and sees a name added to the list", () => {
    expect(initialKnown(declared, rows)).toEqual({ 'package.json': ['old-thing'] })
    expect(addedDependencies({ 'package.json': ['a'] }, { 'package.json': ['a', 'b'], 'packages/x/package.json': ['c'] })).toEqual([
      'package.json: b',
      'packages/x/package.json: c',
    ])
  })
})

describe("Electron's line", () => {
  // Made-up registry answers: 45 is the newest stable major, so 45, 44 and 43 are supported.
  const view = (tags: Record<string, string>): string =>
    JSON.stringify({
      'dist-tags': { latest: '45.2.0', beta: '46.0.0-beta.3', '45-x-y': '45.2.0', '44-x-y': '44.7.1', '43-x-y': '43.9.0', ...tags },
      time: { '45.2.0': '2026-11-20T10:00:00.000Z', '44.7.1': '2026-11-18T10:00:00.000Z' },
    })
  const registry = parseElectronView(view({}))
  if (registry === null) throw new Error('the made-up answer should parse')

  it('passes the newest release of a supported line', () => {
    expect(electronProblems('44.7.1', registry)).toEqual([])
    expect(electronProblems('43.9.0', registry)).toEqual([])
  })

  it("fails a version behind its line's newest release, naming both and the date", () => {
    expect(electronProblems('44.6.9', registry)).toEqual(["Electron 44.6.9 is behind its line's newest release, 44.7.1 (2026-11-18)."])
    expect(electronProblems('44.7.0', registry)).toHaveLength(1)
  })

  it('fails a major older than the three supported', () => {
    expect(electronProblems('42.11.0', registry)).toEqual([
      'Electron 42.11.0 is out of support: Electron supports 45, 44, 43, and its newest release is 45.2.0 (2026-11-20).',
    ])
  })

  it('ignores pre-releases: a beta tag moves neither the newest major nor a line', () => {
    const beta = parseElectronView(view({ latest: '45.2.0', '45-x-y': '45.3.0-beta.1' }))
    expect(beta).not.toBeNull()
    expect(electronProblems('45.2.0', beta as NonNullable<typeof beta>)).toEqual([])
    expect(parseElectronView(view({ latest: '46.0.0-beta.3' }))).toBeNull()
  })

  it("gives no pass when the registry couldn't be reached", () => {
    expect(parseElectronView('')).toBeNull()
    expect(parseElectronView(JSON.stringify({ error: { code: 'ENOTFOUND', summary: 'request to https://registry.npmjs.org/electron failed' } }))).toBeNull()
  })

  it('reads the pin against the lockfile', () => {
    const lock = (version: string): string =>
      `lockfileVersion: '9.0'\n\npackages:\n\n  electron-winstaller@5.4.0:\n    resolution: {integrity: sha512-AAAA==}\n\n  electron@${version}:\n    resolution: {integrity: sha512-BBBB==}\n\nsnapshots:\n`
    expect(installedElectron('44.7.1', lock('44.7.1'))).toEqual({ version: '44.7.1' })
    expect(installedElectron('44.7.1', lock('44.6.9'))).toEqual({
      problem: 'packages/desktop/package.json pins electron 44.7.1, and the lockfile resolves 44.6.9: run pnpm install.',
    })
    expect(installedElectron('^44.7.1', lock('44.7.1'))).toHaveProperty('problem')
    expect(installedElectron(undefined, lock('44.7.1'))).toHaveProperty('problem')
  })
})

describe('check-dependencies, in a repository of its own', () => {
  const made: string[] = []
  afterAll(() => {
    for (const dir of made) rmSync(dir, { recursive: true, force: true })
  })
  const write = (dir: string, file: string, text: string): void => {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    writeFileSync(path.join(dir, file), text)
  }
  const run = (cwd: string, ...args: string[]): { status: number; output: string } => {
    const r = spawnSync(path.join(root, 'node_modules/.bin/tsx'), [path.join(root, 'scripts/quality/check-dependencies.ts'), ...args], {
      cwd,
      encoding: 'utf8',
    })
    return { status: r.status ?? -1, output: r.stdout + r.stderr }
  }
  const LOCK = "lockfileVersion: '9.0'\n\nimporters:\n\n  .: {}\n\npackages:\n\n  left-pad@1.3.0:\n    resolution: {integrity: sha512-AAAA==}\n\nsnapshots:\n"

  function repo(): string {
    const dir = mkdtempSync(path.join(tmpdir(), 'aleph-deps-seed-'))
    made.push(dir)
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir })
    write(dir, 'package.json', JSON.stringify({ devDependencies: { 'left-pad': '1.3.0' } }))
    write(dir, 'packages/a/package.json', JSON.stringify({ dependencies: { express: '^4.0.0' } }))
    write(dir, 'docs/dependencies.md', NOTES.replace(/\| `fast-thing`.*\n/, ''))
    write(dir, 'pnpm-lock.yaml', LOCK)
    expect(run(dir, '--init').status).toBe(0)
    return dir
  }

  it('passes a repository whose dependencies have lines or are on the frozen list', () => {
    const dir = repo()
    const r = run(dir)
    expect(r.output).toContain('pass')
    expect(r.status).toBe(0)
  }, 30_000)

  it('refuses a dependency a package.json gains with no line, and takes it once the line is written', () => {
    const dir = repo()
    write(dir, 'packages/a/package.json', JSON.stringify({ dependencies: { express: '^4.0.0', 'fast-thing': '^2.0.0' } }))
    const refused = run(dir)
    expect(refused.status).toBe(1)
    expect(refused.output).toContain('declares fast-thing (^2.0.0) with no line in docs/dependencies.md')
    write(dir, 'docs/dependencies.md', NOTES)
    expect(run(dir).status).toBe(0)
  }, 30_000)

  it('refuses a lockfile with a package from another host', () => {
    const dir = repo()
    write(dir, 'pnpm-lock.yaml', LOCK.replace('sha512-AAAA==}', 'sha512-AAAA==, tarball: https://elsewhere.example.org/x.tgz}'))
    const r = run(dir)
    expect(r.status).toBe(1)
    expect(r.output).toContain('a tarball from elsewhere.example.org')
  }, 30_000)

  it('passes the repository it lives in', () => {
    // The status and the output are held together, so a failure prints the lines the checker refused. Two full runs
    // in a scratch worktree failed here naming no cause (H1, docs/test-audit.md); the worktree's node_modules are
    // links into the main checkout's, which the check of install scripts reads.
    expect(run(root)).toEqual({ status: 0, output: expect.stringContaining('dependencies: pass') })
  }, 30_000)
})
