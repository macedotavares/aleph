// The duplication gate's own test (docs/plans/code-health.md, CH1 step 4).
// `.jscpd.json` holds today's duplication as the threshold (0.72% of source
// lines, 50 tokens at least) and ignores tests and generated files;
// `.jscpd-baseline.json` lists the fingerprints of today's clones, so a new
// clone fails even while the percentage stays under the threshold. This test
// holds that the repo passes, that a file copied whole fails both the
// threshold and the baseline, that the same copy among tests and generated
// files raises nothing, and that the fingerprint list matches what the
// baseline measured.

import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const bin = path.join(root, 'node_modules', '.bin', 'jscpd')
const config = path.join(root, '.jscpd.json')

/** jscpd resolves the config's `path` from the config's own folder, so a seeded project holds a copy of it. */
function jscpd(cwd: string, extra: string[]): { status: number; output: string } {
  const r = spawnSync(bin, ['--config', path.join(cwd, '.jscpd.json'), ...extra], { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  return { status: r.status ?? -1, output: r.stdout + r.stderr }
}

/** A project of one file, `packages/a/src/<name>`, and its copy beside it. Real code, so its tokens are the repo's. */
function project(files: string[], copy: (from: string) => string): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'aleph-jscpd-seed-'))
  const source = path.join(root, 'packages/org/src/serialize.ts')
  for (const file of files) {
    const abs = path.join(dir, 'packages/a/src', file)
    mkdirSync(path.dirname(abs), { recursive: true })
    copyFileSync(source, abs)
    const twin = path.join(dir, 'packages/a/src', copy(file))
    mkdirSync(path.dirname(twin), { recursive: true })
    copyFileSync(source, twin)
  }
  writeFileSync(path.join(dir, 'empty-baseline.json'), JSON.stringify({ version: 1, fingerprints: {} }))
  copyFileSync(config, path.join(dir, '.jscpd.json'))
  return dir
}

describe('the duplication gate', () => {
  const made: string[] = []
  afterAll(() => {
    for (const dir of made) rmSync(dir, { recursive: true, force: true })
  })

  it('passes on the repo: no clone beyond the baseline, under the threshold', () => {
    const r = jscpd(root, ['--baseline', path.join(root, '.jscpd-baseline.json'), '--fail-on-new-clones'])
    expect(r.output).not.toContain('ERROR')
    expect(r.status).toBe(0)
  }, 60_000)

  it('lists as many fingerprints as the baseline counts source clones', () => {
    const fingerprints = (JSON.parse(readFileSync(path.join(root, '.jscpd-baseline.json'), 'utf8')) as { fingerprints: Record<string, number> }).fingerprints
    const listed = Object.values(fingerprints).reduce((n, c) => n + c, 0)
    const baseline = JSON.parse(readFileSync(path.join(root, 'docs/quality/baseline.json'), 'utf8')) as {
      measures: { '05-duplication': { source: { clones: number } } }
    }
    expect(listed).toBe(baseline.measures['05-duplication'].source.clones)
  })

  it('fails on a file copied whole, by the baseline and by the threshold', () => {
    const dir = project(['copied.ts'], () => 'copy.ts')
    made.push(dir)
    const r = jscpd(dir, ['--baseline', path.join(dir, 'empty-baseline.json'), '--fail-on-new-clones'])
    expect(r.output).toContain('new clones')
    expect(r.output).toContain('over threshold')
    expect(r.status).toBe(1)
  }, 60_000)

  it('raises nothing on the same copy in tests, in generated files and in a fixtures folder', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'aleph-jscpd-seed-'))
    made.push(dir)
    const source = path.join(root, 'packages/org/src/serialize.ts')
    for (const file of ['one.test.ts', 'two.test.ts', 'e2e/one.ts', 'e2e/two.ts', 'fixtures/one.ts', 'fixtures/two.ts', 'a/fluent-icons.ts', 'b/fluent-icons.ts']) {
      const abs = path.join(dir, 'packages/a/src', file)
      mkdirSync(path.dirname(abs), { recursive: true })
      copyFileSync(source, abs)
    }
    writeFileSync(path.join(dir, 'packages/a/src/real.ts'), 'export const only = 1\n')
    writeFileSync(path.join(dir, 'empty-baseline.json'), JSON.stringify({ version: 1, fingerprints: {} }))
    copyFileSync(config, path.join(dir, '.jscpd.json'))
    const r = jscpd(dir, ['--baseline', path.join(dir, 'empty-baseline.json'), '--fail-on-new-clones'])
    expect(r.output).not.toContain('ERROR')
    expect(r.status).toBe(0)
  }, 60_000)
})
