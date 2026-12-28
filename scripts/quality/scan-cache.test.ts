// The scan's cache (scan-cache.ts): its facts are the scanner's own, and it
// parses again only what changed, every file when the scanner changed, and every
// file when the cache can't be read.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { classify, type RepoFile } from './files'
import { scanFile, type FileFacts } from './scan'
import { scanFiles, scannerKey } from './scan-cache'

const dirs: string[] = []
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true })
})

function tree(files: Record<string, string>): { root: string; cache: string; list: RepoFile[] } {
  const root = mkdtempSync(path.join(tmpdir(), 'aleph-scan-cache-'))
  dirs.push(root)
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, p)), { recursive: true })
    writeFileSync(path.join(root, p), text)
  }
  return { root, cache: path.join(root, 'cache.json'), list: Object.keys(files).map(classify) }
}

/** A scan that counts the files it parsed. */
function counting(): { scan: (root: string, file: RepoFile) => FileFacts; parsed: string[] } {
  const parsed: string[] = []
  return {
    parsed,
    scan: (root, file) => {
      parsed.push(file.path)
      return scanFile(root, file)
    },
  }
}

const files = {
  'packages/a/src/one.ts': 'export const one = 1 as any\n',
  'packages/a/src/two.test.ts': "it.skip('later', () => {})\n",
}

describe('scanFiles', () => {
  it("gives the scanner's facts, and parses nothing again while no file changes", () => {
    const { root, cache, list } = tree(files)
    const first = counting()
    const facts = scanFiles(root, list, { cache, scanner: 'v1', scan: first.scan })
    expect(first.parsed).toEqual(['packages/a/src/one.ts', 'packages/a/src/two.test.ts'])
    expect(facts).toEqual(list.map((f) => scanFile(root, f)))
    expect(facts[0]?.counters.asAny).toHaveLength(1)

    const second = counting()
    expect(scanFiles(root, list, { cache, scanner: 'v1', scan: second.scan })).toEqual(facts)
    expect(second.parsed).toEqual([])
  })

  it('parses again a file whose text changed, and only it', () => {
    const { root, cache, list } = tree(files)
    scanFiles(root, list, { cache, scanner: 'v1' })
    writeFileSync(path.join(root, 'packages/a/src/one.ts'), 'export const one = 1\n')
    const run = counting()
    const facts = scanFiles(root, list, { cache, scanner: 'v1', scan: run.scan })
    expect(run.parsed).toEqual(['packages/a/src/one.ts'])
    expect(facts[0]?.counters.asAny).toHaveLength(0)
  })

  it('parses every file again when the scanner changed, or the cache cannot be read', () => {
    const { root, cache, list } = tree(files)
    scanFiles(root, list, { cache, scanner: 'v1' })
    const newer = counting()
    scanFiles(root, list, { cache, scanner: 'v2', scan: newer.scan })
    expect(newer.parsed).toHaveLength(2)

    writeFileSync(cache, '{ cut short')
    const broken = counting()
    scanFiles(root, list, { cache, scanner: 'v2', scan: broken.scan })
    expect(broken.parsed).toHaveLength(2)
    expect((JSON.parse(readFileSync(cache, 'utf8')) as { scanner: string }).scanner).toBe('v2')
  })

  it('keeps only the files of the last run', () => {
    const { root, cache, list } = tree(files)
    scanFiles(root, list, { cache, scanner: 'v1' })
    scanFiles(root, list.slice(0, 1), { cache, scanner: 'v1' })
    expect(Object.keys((JSON.parse(readFileSync(cache, 'utf8')) as { facts: object }).facts)).toHaveLength(1)
  })
})

describe('scannerKey', () => {
  it('names the scanner in this checkout the same way twice', () => {
    expect(scannerKey()).toMatch(/^[0-9a-f]{40}$/)
    expect(scannerKey()).toBe(scannerKey())
  })
})
