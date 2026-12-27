// The architecture gate's own test (docs/plans/code-health.md, CH1 step 3).
// `.dependency-cruiser.cjs` states CLAUDE.md's rules 1, 2 and 3 and the
// package direction as imports that may not exist; today's breaches are listed
// in `.dependency-cruiser-known-violations.json`. This test holds four facts:
// the repo passes with its known violations ignored, the known list holds no
// more of a rule than the baseline counts, a small project seeded with one
// breach of every rule fails on each (the gate has not gone quiet), and the
// same project's clean files raise nothing.

import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const bin = path.join(root, 'node_modules', '.bin', 'depcruise')
const configPath = path.join(root, '.dependency-cruiser.cjs')

interface Violation {
  rule: { name: string }
  from: string
  to: string
}

function cruise(cwd: string, extra: string[]): { status: number; stdout: string } {
  const r = spawnSync(bin, ['packages', '--config', configPath, ...extra], { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  return { status: r.status ?? -1, stdout: r.stdout }
}

/** The file each seeded breach lives in, by the rule it breaks, and what it imports. */
const SEEDS: Array<{ rule: string; from: string; to: string }> = [
  { rule: 'renderer-not-main', from: 'packages/desktop/src/lib/r1.ts', to: 'packages/desktop/electron/main/m1.ts' },
  { rule: 'main-not-renderer', from: 'packages/desktop/electron/main/m2.ts', to: 'packages/desktop/src/lib/r2.ts' },
  { rule: 'preload-stands-alone', from: 'packages/desktop/electron/preload/index.ts', to: 'packages/desktop/electron/main/m3.ts' },
  { rule: 'components-not-services', from: 'packages/desktop/src/components/C1.tsx', to: 'packages/desktop/src/services/s1.ts' },
  { rule: 'components-not-ipc', from: 'packages/desktop/src/components/C2.tsx', to: 'packages/desktop/src/lib/ipc.ts' },
  { rule: 'hooks-not-components', from: 'packages/desktop/src/hooks/h1.ts', to: 'packages/desktop/src/components/C3.tsx' },
  { rule: 'services-not-ui', from: 'packages/desktop/src/services/s2.ts', to: 'packages/desktop/src/hooks/h2.ts' },
  { rule: 'main-services-not-ipc', from: 'packages/desktop/electron/main/services/svc.ts', to: 'packages/desktop/electron/main/ipc/reg.ts' },
  { rule: 'main-folders-not-ipc-files', from: 'packages/desktop/electron/main/services/svc2.ts', to: 'packages/desktop/electron/main/update-ipc.ts' },
  { rule: 'routers-not-db', from: 'packages/api/src/routers/r.ts', to: 'packages/api/src/db/db.ts' },
  { rule: 'api-services-not-routers', from: 'packages/api/src/services/s.ts', to: 'packages/api/src/routers/r2.ts' },
  { rule: 'shared-imports-no-package', from: 'packages/shared/src/s.ts', to: 'packages/org/src/o1.ts' },
  { rule: 'org-imports-only-shared', from: 'packages/org/src/o2.ts', to: 'packages/desktop/src/lib/d1.ts' },
  { rule: 'embeddings-imports-only-shared', from: 'packages/embeddings/src/e.ts', to: 'packages/org/src/o1.ts' },
  { rule: 'identity-imports-only-shared', from: 'packages/identity/src/i.ts', to: 'packages/org/src/o1.ts' },
  { rule: 'export-imports-only-shared', from: 'packages/export/src/x.ts', to: 'packages/identity/src/i2.ts' },
  // A package made after the rules were written is covered with no change to them.
  { rule: 'shared-imports-no-package', from: 'packages/shared/src/s2.ts', to: 'packages/later/src/l.ts' },
  { rule: 'api-desktop-apart', from: 'packages/api/src/a.ts', to: 'packages/desktop/src/lib/d1.ts' },
  { rule: 'desktop-not-api', from: 'packages/desktop/src/lib/d2.ts', to: 'packages/api/src/a.ts' },
  { rule: 'look-imports-no-package', from: 'packages/look/src/k.ts', to: 'packages/shared/src/ok.ts' },
  { rule: 'only-the-renderer-and-the-pages-import-look', from: 'packages/desktop/electron/main/m4.ts', to: 'packages/look/src/k2.ts' },
  { rule: 'only-the-renderer-and-the-pages-import-look', from: 'packages/api/src/services/s3.ts', to: 'packages/look/src/k2.ts' },
  { rule: 'source-not-test', from: 'packages/desktop/src/lib/u.ts', to: 'packages/desktop/src/lib/u.test.ts' },
]
/** Two files that import each other. */
const CYCLE = ['packages/org/src/cycle-a.ts', 'packages/org/src/cycle-b.ts']
/** Imports the layering allows: a component calls a hook, a hook calls a service, shared is imported by all. */
const CLEAN: Array<[string, string[]]> = [
  ['packages/desktop/src/components/Ok.tsx', ['packages/desktop/src/hooks/ok.ts']],
  ['packages/desktop/src/hooks/ok.ts', ['packages/desktop/src/services/ok.ts']],
  ['packages/desktop/src/services/ok.ts', ['packages/shared/src/ok.ts']],
  ['packages/desktop/src/lib/ok.test.ts', ['packages/desktop/electron/main/ok.ts']],
  ['packages/desktop/electron/main/ok.ts', ['packages/org/src/ok.ts']],
  ['packages/org/src/ok.ts', ['packages/shared/src/ok.ts']],
  ['packages/identity/src/ok.ts', ['packages/shared/src/ok.ts']],
  ['packages/export/src/ok.ts', ['packages/shared/src/ok.ts']],
  ['packages/api/src/routers/ok.ts', ['packages/api/src/services/ok.ts']],
  ['packages/api/src/services/ok.ts', ['packages/api/src/db/ok.ts']],
  ['packages/shared/src/ok.ts', []],
  ['packages/api/src/db/ok.ts', []],
  ['packages/desktop/src/lib/look-ok.ts', ['packages/look/src/ok.ts']],
  ['packages/api/src/pages/ok.ts', ['packages/look/src/ok.ts']],
  ['packages/look/src/ok.ts', []],
]

function write(dir: string, file: string, imports: string[]): void {
  const abs = path.join(dir, file)
  mkdirSync(path.dirname(abs), { recursive: true })
  const lines = imports.map((to) => {
    const rel = path.relative(path.dirname(file), to).split(path.sep).join('/')
    return `import '${rel.startsWith('.') ? rel : `./${rel}`}'`
  })
  writeFileSync(abs, `${lines.join('\n')}\nexport const x = 1\n`)
}

describe('the architecture gate', () => {
  const made: string[] = []
  afterAll(() => {
    for (const dir of made) rmSync(dir, { recursive: true, force: true })
  })

  it('passes on the repo with its known violations ignored', () => {
    const r = cruise(root, ['--ignore-known', '--output-type', 'err'])
    expect(r.stdout).toContain('no dependency violations found')
    expect(r.status).toBe(0)
  }, 120_000)

  it('lists no more violations of a rule than the baseline counts', () => {
    const known = JSON.parse(readFileSync(path.join(root, '.dependency-cruiser-known-violations.json'), 'utf8')) as Array<{ rule: { name: string } }>
    const baseline = JSON.parse(readFileSync(path.join(root, 'docs/quality/baseline.json'), 'utf8')) as {
      measures: { '07-architecture': { violationsByRule: Record<string, number> } }
    }
    const counted = baseline.measures['07-architecture'].violationsByRule
    const listed: Record<string, number> = {}
    for (const k of known) listed[k.rule.name] = (listed[k.rule.name] ?? 0) + 1
    const over = Object.entries(listed)
      .filter(([rule, n]) => n > (counted[rule] ?? 0))
      .map(([rule, n]) => `${rule}: ${String(n)} listed, ${String(counted[rule] ?? 0)} in the baseline`)
    expect(over).toEqual([])
  })

  describe('on a project seeded with a breach of every rule', () => {
    let violations: Violation[] = []
    let errorsExit = 0

    it('runs', () => {
      const dir = mkdtempSync(path.join(tmpdir(), 'aleph-depcruise-seed-'))
      made.push(dir)
      mkdirSync(path.join(dir, 'packages/desktop'), { recursive: true })
      writeFileSync(
        path.join(dir, 'packages/desktop/tsconfig.node.json'),
        JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'ESNext', moduleResolution: 'bundler', allowImportingTsExtensions: true, noEmit: true } }),
      )
      for (const s of SEEDS) write(dir, s.from, [s.to])
      write(dir, CYCLE[0] as string, [CYCLE[1] as string])
      write(dir, CYCLE[1] as string, [CYCLE[0] as string])
      for (const [file, to] of CLEAN) write(dir, file, to)
      // The targets the seeds import exist, as files with nothing in them.
      for (const s of SEEDS) {
        const abs = path.join(dir, s.to)
        mkdirSync(path.dirname(abs), { recursive: true })
        try {
          readFileSync(abs)
        } catch {
          writeFileSync(abs, 'export const y = 1\n')
        }
      }
      const json = cruise(dir, ['--output-type', 'json'])
      violations = (JSON.parse(json.stdout) as { summary: { violations: Violation[] } }).summary.violations
      errorsExit = cruise(dir, ['--output-type', 'err']).status
    }, 120_000)

    it('fails the run', () => {
      expect(errorsExit).toBeGreaterThan(0)
    })

    it.each(SEEDS)('reports $from for $rule', ({ rule, from, to }) => {
      expect(violations.some((v) => v.rule.name === rule && v.from === from && v.to === to)).toBe(true)
    })

    it('reports a cycle', () => {
      expect(violations.some((v) => v.rule.name === 'no-circular' && v.from === CYCLE[0])).toBe(true)
    })

    it('reports nothing on the imports the layering allows', () => {
      const clean = new Set(CLEAN.map(([file]) => file))
      expect(violations.filter((v) => clean.has(v.from)).map((v) => `${v.rule.name} ${v.from}`)).toEqual([])
    })
  })
})
