// find-similar's own test (docs/plans/code-health.md, CH2). The seeded case is
// the one the tool exists for: a helper written again in another package under
// other names. Its locals, its parameter and its own name all differ, so a
// token-for-token duplicate finder reports nothing; the body hash reports it.
import { describe, expect, it } from 'vitest'
import { duplicateGroups, indexSource, normaliseSignature, searchByBody, searchByName, searchBySignature, words, type FunctionEntry } from './find-similar-lib'

const ORIGINAL = `
export function groupBy<T>(items: T[], keyOf: (item: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>()
  for (const item of items) {
    const key = keyOf(item)
    const bucket = out.get(key)
    if (bucket === undefined) out.set(key, [item])
    else bucket.push(item)
  }
  return out
}
`

const RENAMED_COPY = `
export const bucketRows = <R>(rows: R[], pick: (row: R) => string): Map<string, R[]> => {
  const result = new Map<string, R[]>()
  for (const row of rows) {
    const k = pick(row)
    const list = result.get(k)
    if (list === undefined) result.set(k, [row])
    else list.push(row)
  }
  return result
}
`

const NEAR_COPY = `
function groupById(rows: Row[], pick: (row: Row) => string): Map<string, Row[]> {
  const out = new Map<string, Row[]>()
  for (const row of rows) {
    const key = pick(row)
    const bucket = out.get(key)
    if (bucket === undefined) out.set(key, [row])
    else bucket.unshift(row)
  }
  return out
}
`

const UNRELATED = `
export function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), high)
}
function shout(text: string): string {
  return text.toUpperCase() + '!'
}
export { shout }
`

function indexOf(): FunctionEntry[] {
  return [
    ...indexSource('packages/shared/src/group.ts', ORIGINAL),
    ...indexSource('packages/desktop/src/lib/rows.ts', RENAMED_COPY),
    ...indexSource('packages/desktop/src/lib/near.tsx', NEAR_COPY),
    ...indexSource('packages/shared/src/math.ts', UNRELATED),
  ]
}

function entry(index: FunctionEntry[], name: string): FunctionEntry {
  const found = index.find((e) => e.name === name)
  if (found === undefined) throw new Error(`no ${name} in the index`)
  return found
}

describe('the index', () => {
  it('reads function declarations and arrow functions assigned at the top level, with their lines', () => {
    const index = indexOf()
    expect(index.map((e) => e.name).sort()).toEqual(['bucketRows', 'clamp', 'groupBy', 'groupById', 'shout'])
    expect(entry(index, 'groupBy').line).toBe(2)
    expect(entry(index, 'bucketRows').line).toBe(2)
  })

  it('marks what a file exports, by modifier and by an export list', () => {
    const index = indexOf()
    expect(entry(index, 'groupBy').exported).toBe(true)
    expect(entry(index, 'groupById').exported).toBe(false)
    expect(entry(index, 'shout').exported).toBe(true)
  })

  it('writes a signature of types alone, so a renamed parameter does not change it', () => {
    const index = indexOf()
    expect(entry(index, 'clamp').signature).toBe('(number, number, number) => number')
    expect(entry(index, 'groupBy').signature).toBe('(T[], (item: T) => string) => Map<string, T[]>')
  })
})

describe('a renamed copy, which a token-for-token finder misses', () => {
  it('has the same body hash under another name, another parameter and other locals', () => {
    const index = indexOf()
    expect(entry(index, 'bucketRows').bodyHash).toBe(entry(index, 'groupBy').bodyHash)
  })

  it('is reported by --like with the reason, and the near copy comes after it', () => {
    const index = indexOf()
    const found = searchByBody(index, entry(index, 'groupBy'), 10)
    expect(found.map((m) => [m.entry.name, m.why])).toEqual([
      ['bucketRows', 'same body, names may differ'],
      ['groupById', 'same structure, other names or values'],
    ])
  })

  it('leaves out a function that only looks alike: a changed operator is another body', () => {
    const index = indexOf()
    const changed = indexSource('x.ts', ORIGINAL.replace('=== undefined', '!== undefined'))
    expect(searchByBody(index, entry(changed, 'groupBy'), 10)).toEqual([])
  })

  it('does not call a small function a copy', () => {
    const index = indexOf()
    expect(searchByBody(index, entry(index, 'clamp'), 40)).toEqual([])
  })

  it('lists the body that stands in two places', () => {
    const groups = duplicateGroups(indexOf(), 10)
    expect(groups).toHaveLength(1)
    expect(groups[0]?.map((e) => e.name).sort()).toEqual(['bucketRows', 'groupBy'])
  })
})

describe('the searches by name and by signature', () => {
  it('finds a function by the words of its name, whatever the case', () => {
    const index = indexOf()
    expect(searchByName(index, 'group by').map((m) => m.entry.name)).toEqual(['groupBy', 'groupById'])
    expect(searchByName(index, 'bucket').map((m) => m.entry.name)).toEqual(['bucketRows'])
    expect(searchByName(index, 'nothing here')).toEqual([])
  })

  it('splits camelCase, snake_case and acronyms into words', () => {
    expect(words('parseHTMLRow')).toEqual(['parse', 'html', 'row'])
    expect(words('read_file-sync')).toEqual(['read', 'file', 'sync'])
  })

  it('reads a typed signature in either style into the index form', () => {
    expect(normaliseSignature('(path: string, n?: number): boolean')).toBe('(string, number?) => boolean')
    expect(normaliseSignature('(string, number?) => boolean')).toBe('(string, number?) => boolean')
    expect(normaliseSignature('(m: Map<string, number>, ...rest: string[]) => void')).toBe('(Map<string, number>, ...string[]) => void')
  })

  it('finds a function by its signature, and by its parameters alone', () => {
    const index = indexOf()
    const exact = searchBySignature(index, '(a: number, b: number, c: number): number')
    expect(exact.map((m) => [m.entry.name, m.why])).toEqual([['clamp', 'same signature']])
    const params = searchBySignature(index, '(x: number, y: number, z: number)')
    expect(params.map((m) => m.entry.name)).toEqual(['clamp'])
  })
})
