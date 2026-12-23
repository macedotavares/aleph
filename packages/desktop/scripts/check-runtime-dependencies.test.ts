import { describe, expect, it } from 'vitest'
import { names, runtimeProblems } from './check-runtime-dependencies.js'

const code = [
  'import Database from "better-sqlite3";',
  'const loro = require$1("loro-crdt");',
  "const source = createRequire(import.meta.url).resolve('@mozilla/readability/Readability.js');",
  'import { app } from "electron";',
].join('\n')

describe('check-runtime-dependencies', () => {
  it('finds a package by its quoted name or a path inside it, not by a longer name', () => {
    expect(names(code, 'loro-crdt')).toBe(true)
    expect(names(code, '@mozilla/readability')).toBe(true)
    expect(names(code, 'better-sqlite')).toBe(false)
  })

  it('passes when the dependencies are exactly what the code loads', () => {
    expect(runtimeProblems(code, ['better-sqlite3', 'loro-crdt', '@mozilla/readability'], ['electron', 'react'])).toEqual([])
  })

  it('names a loaded devDependency, which the package would lack', () => {
    expect(runtimeProblems(code, ['better-sqlite3', '@mozilla/readability'], ['loro-crdt'])).toEqual([
      'loro-crdt: loaded by the main process or preload, so it must be a dependency',
    ])
  })

  it('names a dependency nothing loads, which only makes the package bigger', () => {
    expect(runtimeProblems(code, ['better-sqlite3', 'loro-crdt', '@mozilla/readability', 'react'], [])).toEqual([
      'react: a dependency the main process and preload never load; a devDependency keeps it out of the package',
    ])
  })
})
