// The dead-code gate's own test (docs/plans/code-health.md, CH1 step 2).
//
// `knip.json` gives each kind of issue a severity: `error` where the kind's
// count is zero, `warn` where code still holds findings (CH3 clears them, and
// each kind tightens to `error` as its count reaches zero). The counts are in
// docs/quality/baseline.json. This test holds the three facts the gate rests
// on: the severities agree with the counts, a run of knip on the repo passes
// and finds nothing the baseline lacks, and knip with these severities fails
// on a seeded error kind (every kind is one since CH3 step 2).

import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { KNIP_KINDS } from './tools'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const knipBin = path.join(root, 'node_modules', '.bin', 'knip')
const config = JSON.parse(readFileSync(path.join(root, 'knip.json'), 'utf8')) as { rules: Record<string, string> }
const baseline = JSON.parse(readFileSync(path.join(root, 'docs/quality/baseline.json'), 'utf8')) as {
  measures: { '06-dead-code': { counts: Record<string, number> } }
}
const counts = baseline.measures['06-dead-code'].counts

function knip(args: string[], cwd: string): { status: number; stdout: string; stderr: string } {
  const r = spawnSync(knipBin, ['--no-progress', ...args], { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  return { status: r.status ?? -1, stdout: r.stdout, stderr: r.stderr }
}

describe('the dead-code gate', () => {
  const made: string[] = []
  afterAll(() => {
    for (const dir of made) rmSync(dir, { recursive: true, force: true })
  })

  it('has a severity for every kind and an error exactly where the baseline counts none', () => {
    const wrong: string[] = []
    for (const kind of KNIP_KINDS) {
      const severity = config.rules[kind]
      const count = counts[kind]
      if (severity === undefined) wrong.push(`${kind}: no severity`)
      else if (count === undefined) wrong.push(`${kind}: no count in the baseline`)
      else if ((severity === 'error') !== (count === 0)) wrong.push(`${kind}: ${severity} with a baseline count of ${String(count)}`)
    }
    expect(wrong).toEqual([])
  })

  it('passes on the repo and reports no more of any kind than the baseline holds', () => {
    const r = knip(['--reporter', 'json'], root)
    expect(r.status).toBe(0)
    const report = JSON.parse(r.stdout.slice(r.stdout.indexOf('{"issues"'))) as { issues: Array<Record<string, unknown>> }
    const over: string[] = []
    for (const kind of KNIP_KINDS) {
      const found = report.issues.reduce((n, issue) => n + (Array.isArray(issue[kind]) ? issue[kind].length : 0), 0)
      if (found > (counts[kind] ?? 0)) over.push(`${kind}: ${String(found)} found, ${String(counts[kind] ?? 0)} in the baseline`)
    }
    expect(over).toEqual([])
  }, 120_000)

  /** A two-file project with the repo's severities: `index.ts` is the entry and `util.ts` has an export nothing uses. */
  function seeded(indexSource: string): string {
    const dir = mkdtempSync(path.join(tmpdir(), 'aleph-knip-seed-'))
    made.push(dir)
    mkdirSync(path.join(dir, 'src'))
    writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'seed', private: true, type: 'module', version: '0.0.0' }))
    writeFileSync(path.join(dir, 'knip.json'), JSON.stringify({ rules: config.rules, entry: ['src/index.ts'], project: ['src/**/*.ts'] }))
    writeFileSync(path.join(dir, 'src', 'util.ts'), 'export const used = 1\nexport const unusedExport = 2\n')
    writeFileSync(path.join(dir, 'src', 'index.ts'), indexSource)
    return dir
  }

  it('fails on a dependency nothing lists, an error kind', () => {
    const dir = seeded("import { used } from './util'\nimport left from 'left-pad-seed'\nconsole.error(used, left)\n")
    const r = knip([], dir)
    expect(r.stdout).toContain('left-pad-seed')
    expect(r.status).toBe(1)
  }, 60_000)

  it('fails on an export nothing uses, an error kind since the six kinds reached zero', () => {
    const dir = seeded("import { used } from './util'\nconsole.error(used)\n")
    const r = knip([], dir)
    expect(r.stdout).toContain('unusedExport')
    expect(r.status).toBe(1)
  }, 60_000)
})
