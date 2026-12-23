// A code block's language in the phone's snapshot (backlog #1781,
// `snapshot-code.ts`): the id of the bundled language its header names, and
// nothing for a header that names one the app doesn't colour. A header that
// names none gives the language the Mac guesses (backlog #1791).

import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CODE_LANGUAGES, hostTimeZone, present, snapshotProblems, type GraphSnapshot } from '@aleph/shared'
import { openWorkspaceIndex } from '../open-workspace.js'
import { loadWorkspace } from './load.js'
import { loadSerializeData } from './serialize-data.js'
import { buildSnapshot } from './snapshot.js'
import { detectLanguage } from '@aleph/shared/code-detect'
import { forgetGuesses, snapshotCode } from './snapshot-code.js'
import { writeFolderText } from './test-support.js'

// The guess is the real one, counted.
vi.mock('@aleph/shared/code-detect', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@aleph/shared/code-detect')>()
  return { ...actual, detectLanguage: vi.fn(actual.detectLanguage) }
})

const STAMP = '[2026-09-30 Wed 12:00]'
const id = (n: number) => `c1000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`

const h = (lvl: number, title: string, at: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${at}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n${extra}:END:\n`
const code = (title: string, at: string, header: string, body: string) =>
  h(3, title, at, ':KIND: code\n') + `#+begin_src${header === '' ? '' : ` ${header}`}\n${body}\n#+end_src\n`

const PYTHON = 'def greet(name):\n    return f"hello, {name}"\n\nprint(greet("x"))'

// Python with a switch, an alias of TypeScript, a language the app lacks, no language, and a plain row.
const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  code('py', id(1), 'python :results output', 'print(1)') +
  code('ts', id(2), 'tsx', 'let a = 1') +
  code('haskell', id(3), 'haskell', 'main = pure ()') +
  code('bare', id(4), '', 'plain words') +
  code('guess', id(6), '', PYTHON) +
  h(3, 'Not code', id(5)) +
  h(2, 'Calendar', '00000000-0000-0000-0000-000000000003')

let dir: string | null = null
afterEach(() => {
  forgetGuesses()
  vi.restoreAllMocks()
  if (dir !== null) rmSync(dir, { recursive: true, force: true })
  dir = null
})

function snapshot(): GraphSnapshot {
  dir = mkdtempSync(join(tmpdir(), 'aleph-snapshot-code-'))
  const folder = join(dir, 'w')
  writeFolderText(folder, SOURCE)
  const load = (db: Parameters<typeof loadWorkspace>[0], content: string, trash: string) => {
    loadWorkspace(db, content, { trash })
  }
  const opened = openWorkspaceIndex(join(dir, 'index'), folder, { load, loadVersion: 'b', zone: hostTimeZone() })
  if (!opened.ok) throw opened.error
  const ctx = { db: opened.db, requestOrgSync: () => {} }
  return present(buildSnapshot(ctx, loadSerializeData(ctx.db)))
}

describe('a code block carries its language (backlog #1781)', () => {
  it('names the bundled language the header names, and none otherwise', () => {
    const s = snapshot()
    const n = s.nodes
    expect(present(n[id(1)]).codeLanguage).toBe('python')
    expect(present(n[id(2)]).codeLanguage).toBe('typescript')
    expect(present(n[id(3)])).not.toHaveProperty('codeLanguage')
    expect(present(n[id(4)])).not.toHaveProperty('codeLanguage')
    expect(present(n[id(5)])).not.toHaveProperty('codeLanguage')
    expect(present(n[id(6)]).codeLanguage).toBe('python')
    expect(snapshotProblems(s)).toEqual([])
  })

  it('reads every Org name of every bundled language', () => {
    for (const lang of CODE_LANGUAGES) {
      for (const name of [lang.org, ...lang.names]) expect(snapshotCode('code', name, 'a', PYTHON)).toEqual({ codeLanguage: lang.id })
    }
    expect(snapshotCode('code', 'C++ -n', 'a', PYTHON)).toEqual({ codeLanguage: 'cpp' })
    expect(snapshotCode('quote', 'python', 'a', PYTHON)).toEqual({})
    expect(snapshotCode('code', undefined, 'a', '')).toEqual({})
  })
})

describe("a block with no language named carries the Mac's guess (backlog #1791)", () => {
  const SQL = 'SELECT id, name FROM users WHERE id = 1 ORDER BY name;'

  it('guesses from the code, as the renderer does', () => {
    expect(snapshotCode('code', undefined, 'g1', PYTHON)).toEqual({ codeLanguage: 'python' })
    expect(snapshotCode('code', '', 'g2', SQL)).toEqual({ codeLanguage: 'sql' })
  })

  it('keeps a guess while the text stays, and guesses again when it changes', () => {
    const guess = vi.mocked(detectLanguage)
    guess.mockClear()
    expect(snapshotCode('code', undefined, 'k', PYTHON)).toEqual({ codeLanguage: 'python' })
    expect(snapshotCode('code', undefined, 'k', PYTHON)).toEqual({ codeLanguage: 'python' })
    expect(guess).toHaveBeenCalledTimes(1)
    expect(snapshotCode('code', undefined, 'k', SQL)).toEqual({ codeLanguage: 'sql' })
    expect(snapshotCode('code', undefined, 'k', SQL)).toEqual({ codeLanguage: 'sql' })
    expect(guess).toHaveBeenCalledTimes(2)
  })

  it('keeps a weak guess too, and a named header never guesses', () => {
    const guess = vi.mocked(detectLanguage)
    guess.mockClear()
    snapshotCode('code', undefined, 'w', 'just some words here')
    snapshotCode('code', undefined, 'w', 'just some words here')
    snapshotCode('code', 'python', 'n', SQL)
    expect(guess).toHaveBeenCalledTimes(1)
  })

  it('writes none for a guess too weak to count, and for a language the Mac lacks', () => {
    expect(snapshotCode('code', undefined, 'w', 'this is just some text that is not code at all')).toEqual({})
    expect(snapshotCode('code', undefined, 'w2', 'hi')).toEqual({})
    expect(snapshotCode('code', 'haskell', 'w3', PYTHON)).toEqual({})
  })
})
