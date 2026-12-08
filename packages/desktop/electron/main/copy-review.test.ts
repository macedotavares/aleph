// The copy review's CSV (scripts/copy-review.cjs, docs/plans/copy-rewrite.md):
// the export reads back as written, whichever way an app saves it, and the
// check stops on every cell an app changed outside the reviewer's three columns.
// Here in the main project, beside the other tests of scripts (vitest runs
// only src/ and electron/), as semantic/kernel.test.ts tests its script.

import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { present } from '@aleph/shared'

const require = createRequire(import.meta.url)

/** A review row: its columns by name, with the file line it came from. */
type Row = Record<string, string>

/** What the check returns: the damage it found and the decisions it read. */
interface Checked {
  damage: string[]
  problems: string[]
  [part: string]: unknown
}

/** The script's exports. It is CommonJS with no types, so the shape is stated here. */
interface CopyReview {
  writeCsv(records: Row[]): string
  exportRecords(audit: string, section: number, proposals: Record<string, { proposed: string; why: string }>): Row[]
  parseCsv(text: string): { rows: string[][] }
  readReview(text: string): { records: Row[]; bom: boolean; separator: string; lineEnds: string }
  check(saved: string, exported: string | null, audit: string): Checked
  report(file: string, result: Checked, against: string): string
  sectionRows(audit: string, section: number): unknown[]
}

const review = require('../../scripts/copy-review.cjs') as CopyReview
const SCRIPT = join(import.meta.dirname, '../../scripts/copy-review.cjs')

const AUDIT = `# Copy audit

## Workspace: welcome, opening, switching

| # | Where in the app | Component · state | Kind | String | Source | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Welcome screen | WorkspaceSetup · workspace not found | dialog | The workspace at {path} couldn’t be found. | [WorkspaceSetup:37](x#L37) |  |
| 2 | Welcome screen, workspace menu | workspace · not a workspace | error | This folder holds no {HOME_FILE}. Use "Create new workspace" to start one. | [workspace:141](x#L141) |  |

## First-run tips

| # | Where in the app | Component · state | Kind | String | Source | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 3 | Home (first workspace) | first-run · first-run tip | onboarding | Type ~@~ to link [[id:{{id:dune}}][Dune]] \\| &lt;here> | [first-run:28](x#L28) |  |

## App frame

| # | Where in the app | Component · state | Kind | String | Source | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 4 | Sidebar | App · edge | tooltip | Drag to resize | [App:340](x#L340) |  |
`

const PROPOSALS = {
  '1': { proposed: 'Aleph can’t find the workspace at {path}. Find its folder, or create a new workspace.', why: 'The guide’s own example.' },
  '2': { proposed: 'Every Aleph workspace holds a {HOME_FILE}, and this folder has none.', why: 'Question: say “home.org” here?' },
  '3': { proposed: 'With no name: one line.\nWith a dot: “another”, said "twice".', why: 'Two cases, a line each.' },
}

const exported = (): string => review.writeCsv(review.exportRecords(AUDIT, 1, PROPOSALS))

/** The file as an app saves it: its separator, mark, line ends and quoting. */
function resave(text: string, how: { bom?: boolean; sep?: string; eol?: string; quoteAll?: boolean } = {}): string {
  const { bom = true, sep = ',', eol = '\r\n', quoteAll = true } = how
  const { rows } = review.parseCsv(text)
  const cell = (c: string) => (quoteAll || /["\n\r]/.test(c) || c.includes(sep) ? `"${c.replace(/"/g, '""')}"` : c)
  return (bom ? '﻿' : '') + rows.map((r) => r.map(cell).join(sep)).join(eol) + eol
}

/** The exported file with row `num`'s cells changed as `change` says. */
function answer(text: string, num: string, change: Row): string {
  const records = review.readReview(text).records.map((r) => (r['#'] === num ? { ...r, ...change } : r))
  return review.writeCsv(records)
}

const recordsOf = (text: string): Row[] => review.readReview(text).records.map(({ line: _line, ...r }) => r)

describe('export', () => {
  it('takes the section’s rows from the audit, by the plan’s order, with where each shows', () => {
    const records = review.exportRecords(AUDIT, 1, PROPOSALS)
    expect(records.map((r) => r['#'])).toEqual(['1', '2', '3'])
    expect(present(records[0]).Where).toBe('Welcome screen · workspace not found')
    expect(present(records[2]).Current).toBe('Type ~@~ to link [[id:{{id:dune}}][Dune]] | <here>')
    expect(present(records[2]).Proposed).toBe(PROPOSALS['3'].proposed)
  })

  it('refuses proposals that miss a row or name one outside the section', () => {
    const { '2': _two, ...short } = PROPOSALS
    expect(() => review.exportRecords(AUDIT, 1, short)).toThrow(/no proposal for rows 2/)
    expect(() => review.exportRecords(AUDIT, 1, { ...PROPOSALS, '4': { proposed: '', why: '' } })).toThrow(/outside section 1: 4/)
  })

  it('writes the mark, every cell quoted with inner quotes doubled, and CRLF line ends', () => {
    const text = exported()
    expect(text.startsWith('﻿"#","Where","Kind","Current","Proposed","Why","Decision","Your wording","Your note"\r\n')).toBe(true)
    expect(text).toContain('"This folder holds no {HOME_FILE}. Use ""Create new workspace"" to start one."')
    // A line break inside a cell stays LF; a row ends with CRLF.
    expect(text).toContain('"With no name: one line.\nWith a dot: “another”, said ""twice""."')
    expect(text.split('\r\n')).toHaveLength(5)
  })
})

describe('reading the file back', () => {
  it('reads the export as it was written, and the check finds nothing to report', () => {
    const text = exported()
    expect(recordsOf(text)).toEqual(review.exportRecords(AUDIT, 1, PROPOSALS))
    const result = review.check(text, text, AUDIT)
    expect(result.damage).toEqual([])
    expect(result.problems).toEqual([])
  })

  it('reads a file with or without the mark alike', () => {
    const text = exported()
    const without = resave(text, { bom: false })
    expect(review.readReview(text).bom).toBe(true)
    expect(review.readReview(without).bom).toBe(false)
    expect(recordsOf(without)).toEqual(recordsOf(text))
    expect(review.check(without, text, AUDIT).damage).toEqual([])
  })

  it('reads semicolons, told from the header row, with cells quoted only where they need it', () => {
    const text = exported()
    const semis = resave(text, { sep: ';', quoteAll: false })
    expect(semis).toContain('#;Where;Kind;Current;')
    const read = review.readReview(semis)
    expect(read.separator).toBe(';')
    expect(recordsOf(semis)).toEqual(recordsOf(text))
    expect(review.check(semis, text, AUDIT).damage).toEqual([])
  })

  it('reads LF line ends, and CRLF inside a quoted cell as a line break', () => {
    const text = exported()
    const lf = resave(text, { eol: '\n' })
    expect(review.readReview(lf).lineEnds).toBe('LF')
    expect(recordsOf(lf)).toEqual(recordsOf(text))
    const crlfInside = text.replace('one line.\nWith', 'one line.\r\nWith')
    expect(recordsOf(crlfInside)).toEqual(recordsOf(text))
  })

  it('skips a blank row at the end, as some apps write one', () => {
    const text = exported()
    expect(recordsOf(text + '"","","","","","","","",""\r\n')).toEqual(recordsOf(text))
  })
})

describe('the check', () => {
  it('flags a curly quote an app turned into ?, with both texts and the character’s code point', () => {
    const text = exported()
    const plainCsv = text.replace(/’/g, '?')
    const result = review.check(plainCsv, text, AUDIT)
    expect(result.damage.some((d: string) => d.startsWith('Row #1, Current: differs from character 31 (exported U+2019 "’", saved U+003F "?")'))).toBe(true)
    expect(result.damage.some((d: string) => d.startsWith('Row #1, Proposed:'))).toBe(true)
    expect(result.damage.some((d: string) => d.startsWith('Row #1, Why:'))).toBe(true)
    expect(review.report('f.csv', result, 'the export')).toContain('exported: The workspace at {path} couldn’t be found.')
  })

  it('flags a {…} part dropped from Your wording, and one added', () => {
    const text = exported()
    const dropped = answer(text, '1', { Decision: 'edit', 'Your wording': 'Aleph can’t find the workspace.' })
    const result = review.check(dropped, text, AUDIT)
    expect(result.damage).toEqual([])
    expect(result.problems).toEqual(['Row #1: Your wording drops {path}, which Current has: the app fills it in.'])
    const added = answer(text, '3', { Decision: 'edit', 'Your wording': 'Type ~@~ to link [[id:{{id:dune}}][Dune]] and {name}' })
    expect(review.check(added, text, AUDIT).problems).toEqual(['Row #3: Your wording has {name}, which Current doesn’t: the app has nothing to fill it with.'])
  })

  it('flags a row added, a row removed and a # changed', () => {
    const text = exported()
    const records = review.readReview(text).records
    const extra = review.writeCsv([...records, { ...present(records[0]), '#': '99', Current: 'A row of my own' }])
    expect(review.check(extra, text, AUDIT).damage).toEqual(['A row was added (line 5, # "99"): "A row of my own"'])
    const fewer = review.writeCsv(records.slice(0, 2))
    expect(review.check(fewer, text, AUDIT).damage).toEqual(['Row #3 is missing.'])
    const renumbered = review.writeCsv(records.map((r) => (r['#'] === '2' ? { ...r, '#': '20' } : r)))
    expect(review.check(renumbered, text, AUDIT).damage).toEqual(['Row #2: its # changed to "20".'])
  })

  it('reads each decision however it is typed, and flags one it can’t use', () => {
    let text = exported()
    text = answer(text, '1', { Decision: ' OK ' })
    text = answer(text, '2', { Decision: 'Edit', 'Your wording': 'No {HOME_FILE} here.' })
    text = answer(text, '3', { Decision: ' ? ', 'Your note': 'Why a dot?' })
    const result = review.check(text, exported(), AUDIT)
    expect(result.counts).toEqual({ ok: 1, edit: 1, '?': 1, 'not reviewed': 0 })
    expect(result.problems).toEqual([])
    const out = review.report('f.csv', result, 'the export')
    expect(out).toContain('#2: No {HOME_FILE} here.')
    expect(out).toContain('#3: Why a dot?')

    const wrong = answer(answer(exported(), '1', { Decision: 'yes' }), '2', { Decision: 'edit' })
    expect(review.check(wrong, exported(), AUDIT).problems).toEqual([
      'Row #1: Decision "yes" isn’t ok, edit or ?.',
      'Row #2: Decision is edit, and Your wording is empty.',
    ])
  })

  it('summarises a file nobody has reviewed yet', () => {
    const text = exported()
    const result = review.check(text, text, AUDIT)
    expect(result.counts).toEqual({ ok: 0, edit: 0, '?': 0, 'not reviewed': 3 })
    const out = review.report('f.csv', result, 'the export')
    expect(out).toContain('f.csv: 3 rows, read with commas, a byte-order mark, CRLF line ends.')
    expect(out).toContain('ok 0 · edit 0 · ? 0 · not reviewed 3')
    expect(out).toContain('No problems.')
  })

  it('holds a file git doesn’t keep to the audit’s cells, and says Proposed and Why went unchecked', () => {
    const text = exported()
    const result = review.check(text.replace('couldn’t', 'couldn?t'), null, AUDIT)
    expect(result.against).toBe('audit')
    expect(result.damage).toHaveLength(1)
    expect(result.damage[0]).toMatch(/^Row #1, Current: differs from character 31/)
    expect(review.report('f.csv', result, '')).toContain('Proposed and Why went unchecked')
  })
})

describe('the command', () => {
  it('exits 0 on a clean file, 1 on a changed one, and leaves an existing export alone without --force', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-copy-review-'))
    try {
      const out = join(dir, '01.csv')
      execFileSync('node', [SCRIPT, 'export', '1', out], { encoding: 'utf8' })
      const text = readFileSync(out, 'utf8')
      const audit = readFileSync(join(import.meta.dirname, '../../../../docs/copy-audit.md'), 'utf8')
      expect(review.readReview(text).records).toHaveLength(review.sectionRows(audit, 1).length)

      const run = (...args: string[]) => {
        try {
          return { code: 0, out: execFileSync('node', [SCRIPT, ...args], { encoding: 'utf8', stdio: 'pipe' }) }
        } catch (err) {
          const e = err as { status: number; stdout: string; stderr: string }
          return { code: e.status, out: e.stdout + e.stderr }
        }
      }
      expect(run('check', out, '--against', out).code).toBe(0)
      const saved = join(dir, 'saved.csv')
      writeFileSync(saved, text.replace('Opening {name}', 'Opening {nome}'))
      const damaged = run('check', saved, '--against', out)
      expect(damaged.code).toBe(1)
      expect(damaged.out).toContain('Changed outside your columns')
      const again = run('export', '1', out)
      expect(again.code).toBe(2)
      expect(again.out).toContain('pass --force')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
