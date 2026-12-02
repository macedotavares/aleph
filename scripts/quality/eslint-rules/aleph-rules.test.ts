// The gate's own test (docs/plans/code-health.md, CH1 step 1): every rule the
// root config (eslint.config.mjs) turns on has a seeded violation in
// ./fixtures, and a run of the real config over the fixtures reports each one
// on the line it was seeded. A rule that stops reporting, or is switched off,
// fails here. This is how the gate is held against rotting.
//
// A fixture seeds a violation with a line `// seed: <rule>[, <rule>]` above
// the line that must be reported (`seed@2` when it lands two lines
// below, `seed@0` on the seed's own line: a group of comments reports at its
// first line, and a seed beside it would join the group). `generated/` holds the two fixtures too
// long to commit as text (a file over the line limit, a function over its
// limit); this test writes them and removes them.

import { ESLint } from 'eslint'
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../../..')
const fixtures = path.join(here, 'fixtures')
const generated = path.join(fixtures, 'generated')

/** Every rule the gate relies on, as the config names it, by where it applies. */
const APP_RULES = [
  // Core limits and bans
  'max-lines',
  'max-lines-per-function',
  'complexity',
  'max-depth',
  'max-params',
  'no-console',
  'no-empty',
  'no-eval',
  'no-new-func',
  // typescript-eslint, strict and stylistic type-checked
  '@typescript-eslint/no-floating-promises',
  '@typescript-eslint/no-misused-promises',
  '@typescript-eslint/no-explicit-any',
  '@typescript-eslint/no-unsafe-assignment',
  '@typescript-eslint/no-unsafe-member-access',
  '@typescript-eslint/no-non-null-assertion',
  '@typescript-eslint/ban-ts-comment',
  '@typescript-eslint/no-unnecessary-condition',
  '@typescript-eslint/no-unnecessary-type-assertion',
  '@typescript-eslint/restrict-template-expressions',
  '@typescript-eslint/only-throw-error',
  '@typescript-eslint/prefer-nullish-coalescing',
  '@typescript-eslint/no-deprecated',
  '@typescript-eslint/require-await',
  '@typescript-eslint/use-unknown-in-catch-callback-variable',
  '@typescript-eslint/no-unused-vars',
  '@typescript-eslint/no-confusing-void-expression',
  '@typescript-eslint/consistent-type-definitions',
  '@typescript-eslint/await-thenable',
  '@typescript-eslint/no-implied-eval',
  // sonarjs
  'sonarjs/cognitive-complexity',
  'sonarjs/no-identical-functions',
  'sonarjs/no-duplicate-string',
  'sonarjs/no-identical-expressions',
  'sonarjs/no-identical-conditions',
  'sonarjs/no-duplicated-branches',
  'sonarjs/no-all-duplicated-branches',
  'sonarjs/no-collapsible-if',
  'sonarjs/no-redundant-boolean',
  'sonarjs/no-commented-code',
  // unicorn
  'unicorn/prefer-node-protocol',
  'unicorn/no-new-buffer',
  'unicorn/prefer-structured-clone',
  'unicorn/throw-new-error',
  'unicorn/error-message',
  'unicorn/expiring-todo-comments',
  // react-hooks, no-unsanitized, eslint-comments
  'react-hooks/rules-of-hooks',
  'react-hooks/exhaustive-deps',
  'no-unsanitized/property',
  'no-unsanitized/method',
  '@eslint-community/eslint-comments/require-description',
  '@eslint-community/eslint-comments/no-unlimited-disable',
  '@eslint-community/eslint-comments/disable-enable-pair',
  // Aleph's own (./index.mjs)
  'aleph/no-sql-interpolation',
  'aleph/no-open-external',
  'aleph/no-dangerously-set-inner-html',
  'aleph/catch-explains',
  'aleph/no-prepare-in-loop',
]
const TEST_RULES = [
  '@vitest/expect-expect',
  '@vitest/no-focused-tests',
  '@vitest/no-disabled-tests',
  '@vitest/valid-expect',
  '@vitest/no-conditional-expect',
  '@vitest/require-to-throw-message',
  '@vitest/no-identical-title',
]
const SPEC_RULES = ['no-restricted-syntax']

interface Seed {
  rules: string[]
  /** The 1-based line the report must be on. */
  line: number
}

function seedsOf(file: string): Seed[] {
  const seeds: Seed[] = []
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((text, i) => {
      const m = /^\s*\/\/ seed(?:@(\d+))?: (.+)$/.exec(text)
      if (m !== null) seeds.push({ rules: (m[2] as string).split(',').map((r) => r.trim()), line: i + 1 + Number(m[1] ?? 1) })
    })
  return seeds
}

const eslint = new ESLint({ cwd: root, overrideConfigFile: path.join(root, 'eslint.config.mjs') })

async function lint(files: string[]): Promise<Map<string, Array<{ rule: string | null; line: number; severity: number }>>> {
  const results = await eslint.lintFiles(files)
  const by = new Map<string, Array<{ rule: string | null; line: number; severity: number }>>()
  for (const r of results) by.set(r.filePath, r.messages.map((m) => ({ rule: m.ruleId, line: m.line, severity: m.severity })))
  return by
}

describe('the lint gate', () => {
  const seeded = readdirSync(fixtures)
    .filter((f) => /\.(ts|tsx)$/.test(f) && f !== 'clean.ts')
    .sort()
    .map((f) => path.join(fixtures, f))
  let reports: Map<string, Array<{ rule: string | null; line: number; severity: number }>>

  beforeAll(async () => {
    mkdirSync(generated, { recursive: true })
    // A file of 1,001 lines, one over the limit.
    writeFileSync(path.join(generated, 'long-file.ts'), Array.from({ length: 1001 }, (_, i) => `export const n${String(i)} = ${String(i)}`).join('\n') + '\n')
    // A function of 102 lines, two over the limit.
    const body = Array.from({ length: 100 }, (_, i) => `  total += ${String(i)}`).join('\n')
    writeFileSync(path.join(generated, 'long-function.ts'), `export function long(): number {\n  let total = 0\n${body}\n  return total\n}\n`)
    reports = await lint([...seeded, path.join(fixtures, 'clean.ts'), path.join(generated, 'long-file.ts'), path.join(generated, 'long-function.ts')])
  }, 240_000)

  afterAll(() => {
    rmSync(generated, { recursive: true, force: true })
  })

  it('reports every seeded violation on its line', () => {
    const missing: string[] = []
    for (const file of seeded) {
      const found = reports.get(file) ?? []
      for (const seed of seeded.length > 0 ? seedsOf(file) : []) {
        for (const rule of seed.rules) {
          if (!found.some((m) => m.rule === rule && m.line === seed.line)) {
            missing.push(`${path.relative(here, file)}:${String(seed.line)} ${rule} (reported there: ${found.filter((m) => m.line === seed.line).map((m) => String(m.rule)).join(', ') || 'nothing'})`)
          }
        }
      }
    }
    expect(missing).toEqual([])
  })

  it('has a seed for every rule the config relies on', () => {
    const seededRules = new Set<string>()
    for (const file of seeded) for (const s of seedsOf(file)) for (const r of s.rules) seededRules.add(r)
    // The two limits too long to seed in text are generated.
    seededRules.add('max-lines')
    seededRules.add('max-lines-per-function')
    const uncovered = [...APP_RULES, ...TEST_RULES, ...SPEC_RULES].filter((r) => !seededRules.has(r))
    expect(uncovered).toEqual([])
  })

  it('reports a file over the line limit and a function over its limit', () => {
    expect((reports.get(path.join(generated, 'long-file.ts')) ?? []).map((m) => m.rule)).toContain('max-lines')
    expect((reports.get(path.join(generated, 'long-function.ts')) ?? []).map((m) => m.rule)).toContain('max-lines-per-function')
  })

  it('reports nothing on code in the shapes the rules allow', () => {
    expect(reports.get(path.join(fixtures, 'clean.ts'))).toEqual([])
  })

  it('has each rule on as an error, so a violation fails the run and the suppressions can freeze it', async () => {
    const off: string[] = []
    const app = await eslint.calculateConfigForFile(path.join(root, 'packages/desktop/electron/main/services/example.ts'))
    for (const rule of APP_RULES) {
      const setting = (app as { rules?: Record<string, unknown> }).rules?.[rule]
      const level = Array.isArray(setting) ? setting[0] : setting
      if (level !== 2 && level !== 'error') off.push(rule)
    }
    const spec = await eslint.calculateConfigForFile(path.join(root, 'packages/desktop/electron/main/services/example.test.ts'))
    for (const rule of TEST_RULES) {
      const setting = (spec as { rules?: Record<string, unknown> }).rules?.[rule]
      const level = Array.isArray(setting) ? setting[0] : setting
      if (level !== 2 && level !== 'error') off.push(rule)
    }
    const playwright = await eslint.calculateConfigForFile(path.join(root, 'packages/desktop/e2e/example.spec.ts'))
    for (const rule of SPEC_RULES) {
      const setting = (playwright as { rules?: Record<string, unknown> }).rules?.[rule]
      const level = Array.isArray(setting) ? setting[0] : setting
      if (level !== 2 && level !== 'error') off.push(rule)
    }
    expect(off).toEqual([])
  })

  it('lets one file call shell.openExternal: the checked helper', async () => {
    const level = async (file: string): Promise<unknown> => {
      const c = (await eslint.calculateConfigForFile(path.join(root, file))) as { rules?: Record<string, unknown> }
      const s = c.rules?.['aleph/no-open-external']
      return Array.isArray(s) ? s[0] : s
    }
    expect([0, 'off']).toContain(await level('packages/desktop/electron/main/workspace.ts'))
    expect([2, 'error']).toContain(await level('packages/desktop/electron/main/window-guard.ts'))
  })
})
