// The repo map's own test (docs/plans/ch2-readmes-and-repo-map.md, step 1). The
// resolver, the declaration reader and the ranking are functions of source text,
// held here with small made-up files. The command is run in a throwaway git
// repository: the cap, the cut line, byte-identical regeneration, the index
// mode and `--check`.

import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { declaredSymbols, packageExports, rank, renderMap, resolveImport, type SourceFile } from './repo-map-lib'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const f = (p: string, text: string): SourceFile => ({ path: p, text })

describe('resolveImport', () => {
  const files = new Set([
    'packages/org/src/a.ts',
    'packages/org/src/b.tsx',
    'packages/org/src/dir/index.ts',
    'packages/shared/src/index.ts',
    'packages/org/src/sub/c.ts',
  ])

  it('resolves a relative specifier, with or without the .js a source file writes', () => {
    expect(resolveImport('packages/org/src/x.ts', './a.js', files)).toBe('packages/org/src/a.ts')
    expect(resolveImport('packages/org/src/x.ts', './a', files)).toBe('packages/org/src/a.ts')
    expect(resolveImport('packages/org/src/x.ts', './b.js', files)).toBe('packages/org/src/b.tsx')
    expect(resolveImport('packages/org/src/sub/y.ts', '../a.js', files)).toBe('packages/org/src/a.ts')
  })

  it('resolves a folder to its index', () => {
    expect(resolveImport('packages/org/src/x.ts', './dir', files)).toBe('packages/org/src/dir/index.ts')
  })

  it('resolves a workspace package to its entry', () => {
    expect(resolveImport('packages/org/src/x.ts', '@aleph/shared', files)).toBe('packages/shared/src/index.ts')
  })

  it("resolves a package's sub-path to the file its manifest exports, and one it doesn't export to nothing", () => {
    const exported = new Map([
      ['@aleph/shared/sub', 'packages/org/src/sub/c.ts'],
      ['@aleph/shared/gone', 'packages/shared/src/gone.ts'],
    ])
    expect(resolveImport('packages/org/src/x.ts', '@aleph/shared/sub', files, exported)).toBe('packages/org/src/sub/c.ts')
    expect(resolveImport('packages/org/src/x.ts', '@aleph/shared/gone', files, exported)).toBeNull()
    expect(resolveImport('packages/org/src/x.ts', '@aleph/shared/deep', files, exported)).toBeNull()
    expect(resolveImport('packages/org/src/x.ts', '@aleph/shared', files, exported)).toBe('packages/shared/src/index.ts')
  })

  it('leaves a bare module and a missing file unresolved', () => {
    expect(resolveImport('packages/org/src/x.ts', 'react', files)).toBeNull()
    expect(resolveImport('packages/org/src/x.ts', '@scope/pkg', files)).toBeNull()
    expect(resolveImport('packages/org/src/x.ts', './missing.js', files)).toBeNull()
    expect(resolveImport('packages/org/src/x.ts', './style.css', files)).toBeNull()
  })
})

describe('packageExports', () => {
  it("maps each code file a package's manifest exports to its specifier", () => {
    const manifest = (dir: string, json: unknown): SourceFile => f(`packages/${dir}/package.json`, JSON.stringify(json))
    const exported = packageExports([
      manifest('shared', { name: '@aleph/shared', exports: { '.': './src/index.ts', './clock': './src/clock.ts' } }),
      manifest('look', { name: '@aleph/look', exports: { './tokens.css': './src/tokens.css', './glyphs': './src/glyphs.ts' } }),
      manifest('one', { name: '@aleph/one', exports: './src/main.ts' }),
      manifest('app', { name: 'aleph', exports: { '.': './src/index.ts' } }),
      manifest('none', { name: '@aleph/none', main: './out/index.js' }),
      f('packages/broken/package.json', '{ not json'),
    ])
    expect([...exported].sort()).toEqual([
      ['@aleph/look/glyphs', 'packages/look/src/glyphs.ts'],
      ['@aleph/one', 'packages/one/src/main.ts'],
      ['@aleph/shared', 'packages/shared/src/index.ts'],
      ['@aleph/shared/clock', 'packages/shared/src/clock.ts'],
    ])
  })
})

describe('declaredSymbols', () => {
  it('reads each kind of top-level export', () => {
    const { symbols } = declaredSymbols(
      [
        'export function fn() {}',
        'export const value = 1, other = 2',
        'export class Thing {}',
        'export type Alias = string',
        'export interface Shape {}',
        'export enum Colour { Red }',
        'function hidden() {}',
      ].join('\n'),
      'a.ts',
    )
    expect(symbols).toEqual([
      { name: 'fn', kind: 'function' },
      { name: 'value', kind: 'const' },
      { name: 'other', kind: 'const' },
      { name: 'Thing', kind: 'class' },
      { name: 'Alias', kind: 'type' },
      { name: 'Shape', kind: 'interface' },
      { name: 'Colour', kind: 'enum' },
    ])
  })

  it('reads a local export list under its outer name, with the kind of the local', () => {
    const { symbols } = declaredSymbols('function inner() {}\nexport { inner as outer }', 'a.ts')
    expect(symbols).toEqual([{ name: 'outer', kind: 'function' }])
  })

  it('treats a re-export as a link and never as a symbol', () => {
    const r = declaredSymbols("export * from './a.js'\nexport { x, y as z } from './b.js'", 'a.ts')
    expect(r.symbols).toEqual([])
    expect(r.stars).toEqual(['./a.js'])
    expect(r.named).toEqual([
      { name: 'x', from: './b.js', orig: 'x' },
      { name: 'z', from: './b.js', orig: 'y' },
    ])
  })
})

describe('rank', () => {
  const lib = f(
    'packages/shared/src/a.ts',
    'export function alpha() {}\nexport const beta = 1\nexport type Gamma = string\nexport function unused() {}\nexport function onlyTest() {}',
  )
  const barrel = f('packages/shared/src/index.ts', "export * from './a.js'")

  it('counts the distinct non-test files that import a symbol, through a barrel', () => {
    const ranked = rank([
      barrel,
      lib,
      f('packages/org/src/u1.ts', "import { alpha } from '@aleph/shared'\nalpha()"),
      f('packages/org/src/u2.ts', "import { alpha, beta } from '@aleph/shared'\nalpha()\nalpha()"),
      f('packages/org/src/u2.test.ts', "import { beta, onlyTest } from '@aleph/shared'"),
    ])
    expect(ranked.map((r) => [r.name, r.refs])).toEqual([
      ['alpha', 2],
      ['beta', 1],
    ])
    expect(ranked[0]).toMatchObject({ kind: 'function', file: 'packages/shared/src/a.ts' })
  })

  it('leaves out a symbol only a test imports, and one nobody imports', () => {
    const ranked = rank([lib, f('packages/org/src/t.test.ts', "import { onlyTest } from '../../shared/src/a.js'"), f('packages/org/src/u.ts', 'export {}')])
    expect(ranked).toEqual([])
  })

  it('counts an import type', () => {
    const ranked = rank([lib, f('packages/org/src/u.ts', "import type { Gamma } from '../../shared/src/a.js'\nlet g: Gamma")])
    expect(ranked.map((r) => [r.name, r.refs])).toEqual([['Gamma', 1]])
  })

  it('counts a namespace import once per file, for a value and for a type', () => {
    const ranked = rank([lib, f('packages/org/src/u.ts', "import * as sh from '../../shared/src/a.js'\nsh.alpha()\nsh.alpha()\nlet g: sh.Gamma")])
    expect(ranked.map((r) => [r.name, r.refs]).sort()).toEqual([
      ['Gamma', 1],
      ['alpha', 1],
    ])
  })

  it('follows a named re-export under its outer name and survives a cycle', () => {
    const ranked = rank([
      f('packages/org/src/a.ts', "export * from './b.js'\nexport function real() {}"),
      f('packages/org/src/b.ts', "export * from './a.js'\nexport { real as shown } from './a.js'"),
      f('packages/org/src/u.ts', "import { shown } from './b.js'\nshown()"),
    ])
    expect(ranked.map((r) => [r.name, r.refs])).toEqual([['real', 1]])
  })

  it('does not count an import inside the declaring file', () => {
    const ranked = rank([f('packages/org/src/a.ts', "import { x } from './a.js'\nexport const x = 1")])
    expect(ranked).toEqual([])
  })

  it('sorts by refs descending, then name, then path', () => {
    const a = f('packages/org/src/a.ts', 'export const zed = 1\nexport const abe = 1')
    const b = f('packages/org/src/b.ts', 'export const abe = 1')
    const u = f('packages/org/src/u.ts', "import { zed, abe } from './a.js'\nimport { abe as abe2 } from './b.js'")
    const ranked = rank([a, b, u])
    expect(ranked.map((r) => `${r.name}@${r.file}:${String(r.refs)}`)).toEqual([
      'abe@packages/org/src/a.ts:1',
      'abe@packages/org/src/b.ts:1',
      'zed@packages/org/src/a.ts:1',
    ])
  })
})

describe('renderMap', () => {
  const many = Array.from({ length: 5 }, (_, i) => ({ name: `sym${String(i)}`, kind: 'function' as const, file: 'packages/shared/src/a.ts', refs: 5 - i }))

  it('shows the top of each area and says how many there are', () => {
    const text = renderMap(many, 2)
    expect(text.split('\n').filter((l) => l.startsWith('- '))).toEqual([
      '- `sym0` (function) packages/shared/src/a.ts, 5 files',
      '- `sym1` (function) packages/shared/src/a.ts, 4 files',
    ])
    expect(text).toContain('Showing 2 of 5')
  })

  it('cuts a line at 140 characters', () => {
    const long = { name: 'n'.repeat(200), kind: 'const' as const, file: 'packages/org/src/a.ts', refs: 1 }
    const line = renderMap([long])
      .split('\n')
      .find((l) => l.startsWith('- '))
    expect(line).toHaveLength(140)
  })
})

describe('the command', () => {
  const dirs: string[] = []
  afterAll(() => {
    for (const d of dirs) rmSync(d, { recursive: true, force: true })
  })

  function repo(files: Record<string, string>): string {
    const dir = mkdtempSync(path.join(tmpdir(), 'aleph-repo-map-'))
    dirs.push(dir)
    execFileSync('git', ['init', '-q'], { cwd: dir })
    write(dir, files)
    execFileSync('git', ['add', '-A'], { cwd: dir })
    return dir
  }
  function write(dir: string, files: Record<string, string>): void {
    for (const [p, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(dir, p)), { recursive: true })
      writeFileSync(path.join(dir, p), text)
    }
  }
  function run(dir: string, ...args: string[]): { status: number; stdout: string; stderr: string } {
    const r = spawnSync(path.join(root, 'node_modules/.bin/tsx'), [path.join(root, 'scripts/quality/repo-map.ts'), ...args], { cwd: dir, encoding: 'utf8' })
    return { status: r.status ?? -1, stdout: r.stdout, stderr: r.stderr }
  }
  const map = (dir: string): string => readFileSync(path.join(dir, 'docs/repo-map.md'), 'utf8')

  const base: Record<string, string> = {
    'packages/shared/src/index.ts': "export * from './a.js'",
    'packages/shared/src/a.ts': 'export function alpha() {}\nexport function beta() {}\nexport function gamma() {}',
    'packages/org/src/u1.ts': "import { alpha, beta, gamma } from '@aleph/shared'",
    'packages/org/src/u2.ts': "import { alpha, beta } from '@aleph/shared'",
    'packages/org/src/u3.ts': "import { alpha } from '@aleph/shared'",
  }

  it('writes the map, caps each area with --top and says it wrote it', () => {
    const dir = repo(base)
    const r = run(dir, '--top', '2')
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/docs\/repo-map\.md written \(\d+ lines, \d+ bytes\)/)
    const text = map(dir)
    expect(text).toContain('Showing 2 of 3')
    expect(text).toContain('`alpha` (function) packages/shared/src/a.ts, 3 files')
    expect(text).not.toContain('`gamma`')
  })

  it('gives the same bytes on a second run, and after every file is touched', () => {
    const dir = repo(base)
    run(dir)
    const first = map(dir)
    expect(run(dir).stdout).toContain('unchanged')
    const later = new Date(Date.now() + 60_000)
    for (const p of Object.keys(base)) utimesSync(path.join(dir, p), later, later)
    run(dir)
    expect(map(dir)).toBe(first)
  })

  it('shows a new exported symbol and changes the file', () => {
    const dir = repo(base)
    run(dir)
    const before = map(dir)
    write(dir, {
      'packages/shared/src/b.ts': 'export function freshSymbol() {}',
      'packages/org/src/u4.ts': "import { freshSymbol } from '../../shared/src/b.js'",
    })
    execFileSync('git', ['add', '-A'], { cwd: dir })
    run(dir)
    expect(map(dir)).toContain('`freshSymbol`')
    expect(map(dir)).not.toBe(before)
  })

  it('reads the index with --staged, not the working tree', () => {
    const dir = repo(base)
    run(dir, '--staged')
    const staged = map(dir)
    write(dir, {
      'packages/shared/src/b.ts': 'export function freshSymbol() {}',
      'packages/org/src/u4.ts': "import { freshSymbol } from '../../shared/src/b.js'",
    })
    run(dir, '--staged')
    expect(map(dir)).toBe(staged)
    expect(run(dir).status).toBe(0)
    expect(map(dir)).toContain('`freshSymbol`')
  })

  it("counts an import of a package's sub-path through the manifest, from the index with --staged", () => {
    const dir = repo({
      ...base,
      'packages/shared/package.json': JSON.stringify({ name: '@aleph/shared', exports: { '.': './src/index.ts', './side': './src/side.ts' } }),
      'packages/shared/src/side.ts': 'export function sideSymbol() {}',
      'packages/org/src/u4.ts': "import { sideSymbol } from '@aleph/shared/side'",
    })
    run(dir, '--staged')
    expect(map(dir)).toContain('`sideSymbol`')
    write(dir, { 'packages/shared/package.json': JSON.stringify({ name: '@aleph/shared', exports: { '.': './src/index.ts' } }) })
    run(dir, '--staged')
    expect(map(dir)).toContain('`sideSymbol`')
    run(dir)
    expect(map(dir)).not.toContain('`sideSymbol`')
  })

  it('--check exits 0 when fresh and 1 when stale, and writes nothing', () => {
    const dir = repo(base)
    run(dir)
    expect(run(dir, '--check').status).toBe(0)
    write(dir, { 'packages/org/src/u4.ts': "import { gamma } from '@aleph/shared'" })
    execFileSync('git', ['add', '-A'], { cwd: dir })
    const before = map(dir)
    const r = run(dir, '--check')
    expect(r.status).toBe(1)
    expect(map(dir)).toBe(before)
  })
})
