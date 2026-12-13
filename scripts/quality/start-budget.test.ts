// The start budget's own test (docs/plans/lighter-process.md, items 6 and 11): CLAUDE.md stays at
// 200 lines or fewer, and what a session reads at its start stays within 12,000 tokens. The
// hooks' share is held here by an allowance; `pnpm check:start` runs them for the real count.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { lines, MAX_LINES, MAX_TOKENS, startFindings, tokens } from './start-budget-lib'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const claudeMd = readFileSync(path.join(root, 'CLAUDE.md'), 'utf8')
/** What the SessionStart hooks print at most, measured 2026-12-13 at about 1,000 tokens (five notes and the scoreboard). */
const HOOKS_ALLOWANCE = 3_000

describe('CLAUDE.md', () => {
  it(`stays at ${MAX_LINES} lines or fewer`, () => {
    expect(lines(claudeMd)).toBeLessThanOrEqual(MAX_LINES)
  })

  it("leaves the start hooks their share of the session's start", () => {
    expect(tokens(claudeMd)).toBeLessThanOrEqual(MAX_TOKENS - HOOKS_ALLOWANCE)
  })
})

describe('startFindings', () => {
  it('is empty within both budgets', () => {
    expect(startFindings('a\nb\n', { 'session-board.mjs': 'x'.repeat(400) })).toEqual([])
  })

  it('names a CLAUDE.md past its lines', () => {
    expect(startFindings('x\n'.repeat(MAX_LINES + 1), {})).toEqual([
      `CLAUDE.md has ${MAX_LINES + 1} lines, past ${MAX_LINES}: move what an area needs to its doc`,
    ])
  })

  it("counts the hooks' text with CLAUDE.md against the tokens", () => {
    const half = 'x'.repeat((MAX_TOKENS / 2) * 4)
    expect(startFindings(half, { 'a.mjs': half })).toEqual([])
    expect(startFindings(half, { 'a.mjs': half + 'xxxx' })).toEqual([`a session's start reads about ${MAX_TOKENS + 1} tokens, past ${MAX_TOKENS}`])
  })
})
