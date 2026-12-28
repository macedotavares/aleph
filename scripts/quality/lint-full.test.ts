// The full lint's report (backlog #2138): what it calls a stale frozen count, a
// violation over a count, and how it writes each for GitHub. The run itself was
// checked by hand on 2026-12-28 with a seeded copy of the list (the commit says how).

import { describe, expect, it } from 'vitest'
import { annotation, entryLine, findings, staleCounts, violations, type Suppressions } from './lint-full-lib'

const list: Suppressions = {
  'packages/a/src/x.ts': { 'max-params': { count: 2 }, complexity: { count: 1 } },
  'packages/b/src/y.ts': { 'no-console': { count: 1 } },
}
const text = `${JSON.stringify(list, null, 2)}\n`

describe('staleCounts', () => {
  it('names each count the pruned list lowered or dropped, and no other', () => {
    const pruned: Suppressions = { 'packages/a/src/x.ts': { 'max-params': { count: 1 }, complexity: { count: 1 } } }
    expect(staleCounts(list, pruned)).toEqual([
      { file: 'packages/a/src/x.ts', rule: 'max-params', frozen: 2, found: 1 },
      { file: 'packages/b/src/y.ts', rule: 'no-console', frozen: 1, found: 0 },
    ])
    expect(staleCounts(list, list)).toEqual([])
  })
})

describe('violations', () => {
  it('keeps the errors, with paths from the root, and leaves the warnings', () => {
    const found = violations(
      [
        {
          filePath: '/repo/packages/a/src/x.ts',
          messages: [
            { ruleId: 'max-params', severity: 2, message: 'Too many parameters\nmore', line: 7 },
            { ruleId: 'no-console', severity: 1, message: 'a warning', line: 9 },
          ],
        },
        { filePath: '/repo/packages/c/src/z.ts', messages: [{ ruleId: null, severity: 2, message: 'Parsing error' }] },
      ],
      '/repo',
    )
    expect(found).toEqual([
      { file: 'packages/a/src/x.ts', line: 7, rule: 'max-params', message: 'Too many parameters' },
      { file: 'packages/c/src/z.ts', line: 1, rule: 'parse', message: 'Parsing error' },
    ])
  })
})

describe('entryLine', () => {
  it("finds the rule's line under its file, and falls back to the file's line, then to 1", () => {
    const lines = text.split('\n')
    expect(lines[entryLine(text, 'packages/a/src/x.ts', 'complexity') - 1]).toContain('"complexity"')
    expect(lines[entryLine(text, 'packages/b/src/y.ts', 'no-console') - 1]).toContain('"no-console"')
    // a rule the file has no entry for stops at the next file
    expect(lines[entryLine(text, 'packages/a/src/x.ts', 'no-console') - 1]).toContain('"packages/a/src/x.ts"')
    expect(entryLine(text, 'packages/missing.ts', 'complexity')).toBe(1)
  })
})

describe('findings and annotation', () => {
  it("points a stale count at the list's entry and a violation at its line, and says who lowers a count", () => {
    const all = findings(
      [{ file: 'packages/b/src/y.ts', rule: 'no-console', frozen: 1, found: 0 }],
      [{ file: 'packages/a/src/x.ts', line: 7, rule: 'max-params', message: 'Too many parameters' }],
      text,
      'eslint-suppressions.json',
    )
    expect(all).toEqual([
      {
        path: 'eslint-suppressions.json',
        line: entryLine(text, 'packages/b/src/y.ts', 'no-console'),
        title: 'A frozen count went stale',
        message: 'packages/b/src/y.ts › no-console: frozen 1, found 0. The Gates session lowers it with pnpm lint:prune.',
      },
      { path: 'packages/a/src/x.ts', line: 7, title: 'ESLint: max-params', message: 'max-params: Too many parameters' },
    ])
  })

  it("escapes what GitHub's workflow command reads as its own", () => {
    expect(annotation({ path: 'a,b:c.ts', line: 3, title: 'ESLint: x', message: '100% sure\nnext' })).toBe(
      '::error file=a%2Cb%3Ac.ts,line=3,title=ESLint%3A x::100%25 sure%0Anext',
    )
  })
})
