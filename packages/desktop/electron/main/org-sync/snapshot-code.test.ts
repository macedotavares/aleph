// A code block's language in the phone's snapshot (backlog #1781,
// `snapshot-code.ts`): the id of the bundled language its header names, and
// nothing for a header that names none or one the app doesn't colour.

import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CODE_LANGUAGES, hostTimeZone, present, snapshotProblems, type GraphSnapshot } from '@aleph/shared'
import { openWorkspaceIndex } from '../open-workspace.js'
import { loadWorkspace } from './load.js'
import { loadSerializeData } from './serialize-data.js'
import { buildSnapshot } from './snapshot.js'
import { snapshotCode } from './snapshot-code.js'
import { writeFolderText } from './test-support.js'

const STAMP = '[2026-09-30 Wed 12:00]'
const id = (n: number) => `c1000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`

const h = (lvl: number, title: string, at: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${at}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n${extra}:END:\n`
const code = (title: string, at: string, header: string, body: string) =>
  h(3, title, at, ':KIND: code\n') + `#+begin_src${header === '' ? '' : ` ${header}`}\n${body}\n#+end_src\n`

// Python with a switch, an alias of TypeScript, a language the app lacks, no language, and a plain row.
const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  code('py', id(1), 'python :results output', 'print(1)') +
  code('ts', id(2), 'tsx', 'let a = 1') +
  code('haskell', id(3), 'haskell', 'main = pure ()') +
  code('bare', id(4), '', 'plain words') +
  h(3, 'Not code', id(5)) +
  h(2, 'Calendar', '00000000-0000-0000-0000-000000000003')

let dir: string | null = null
afterEach(() => {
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
    expect(snapshotProblems(s)).toEqual([])
  })

  it('reads every Org name of every bundled language', () => {
    for (const lang of CODE_LANGUAGES) {
      for (const name of [lang.org, ...lang.names]) expect(snapshotCode('code', name)).toEqual({ codeLanguage: lang.id })
    }
    expect(snapshotCode('code', 'C++ -n')).toEqual({ codeLanguage: 'cpp' })
    expect(snapshotCode('quote', 'python')).toEqual({})
    expect(snapshotCode('code', undefined)).toEqual({})
  })
})
