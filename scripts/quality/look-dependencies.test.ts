// Knip reads no CSS, so it can't see the faces the look package names by
// `@import` in its CSS, and `knip.json` tells it to ignore them. This test does
// knip's two checks for what it can't see: each dependency knip ignores for the
// look is imported by a CSS file of the package, and each package a CSS file
// imports is one of the look's dependencies (docs/quality/gates.md, Dead code).

import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const look = path.join(root, 'packages/look')

const cssFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const abs = path.join(dir, e.name)
    if (e.isDirectory()) return cssFiles(abs)
    return e.name.endsWith('.css') ? [abs] : []
  })

/** The package a specifier names: `@scope/name` or `name`, without the path inside it. */
const packageOf = (spec: string): string =>
  spec
    .split('/')
    .slice(0, spec.startsWith('@') ? 2 : 1)
    .join('/')

/** The packages the look's CSS imports by name. A relative or absolute `@import`, or a URL, names no package. */
function importedPackages(): Set<string> {
  const names = new Set<string>()
  for (const file of cssFiles(path.join(look, 'src'))) {
    const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const m of text.matchAll(/@import\s+(?:url\(\s*)?['"]([^'"]+)['"]/g)) {
      const spec = m[1] as string
      if (!spec.startsWith('.') && !spec.startsWith('/') && !/^[a-z]+:/i.test(spec)) names.add(packageOf(spec))
    }
  }
  return names
}

describe("the look's dependencies that only its CSS names", () => {
  const manifest = JSON.parse(readFileSync(path.join(look, 'package.json'), 'utf8')) as { dependencies?: Record<string, string> }
  const knip = JSON.parse(readFileSync(path.join(root, 'knip.json'), 'utf8')) as {
    workspaces: Record<string, { ignoreDependencies?: string[] }>
  }
  const listed = new Set(Object.keys(manifest.dependencies ?? {}))
  const ignored = knip.workspaces['packages/look']?.ignoreDependencies ?? []
  const imported = importedPackages()

  it('each one knip ignores is a dependency of the look, and a CSS file of the look imports it', () => {
    expect(ignored.filter((d) => !listed.has(d))).toEqual([])
    expect(ignored.filter((d) => !imported.has(d))).toEqual([])
  })

  it('each package a CSS file imports is a dependency of the look', () => {
    expect([...imported].filter((d) => !listed.has(d))).toEqual([])
  })

  it('reads the imports it checks', () => {
    expect(imported.size).toBeGreaterThan(0)
  })
})
