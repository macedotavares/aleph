// The snapshot's and a capture's formats (docs/formats/snapshot-and-captures.md),
// which a port to another phone reads and writes by: the snapshot the desktop
// builds from the load version's corpus, every kind of heading it holds,
// stands to `snapshotProblems`, and the capture the phone writes to
// `captureProblems`.

import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { Database } from 'better-sqlite3'
import { captureProblems, hostTimeZone, present, snapshotProblems, SNAPSHOT_VERSION } from '@aleph/shared'
import { openWorkspaceIndex } from '../open-workspace.js'
import { loadWorkspace } from './load.js'
import { buildSnapshot } from './snapshot.js'
import { loadSerializeData } from './serialize-data.js'
import { corpusText, writeFolderText } from './test-support.js'

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

describe('the formats a port reads and writes', () => {
  it('the snapshot built from the corpus is the format the document names', () => {
    const root = mkdtempSync(join(tmpdir(), 'aleph-snapshot-format-'))
    dirs.push(root)
    const folder = join(root, 'w')
    writeFolderText(folder, corpusText())
    const opened = openWorkspaceIndex(join(root, 'index'), folder, {
      load: (db: Database, content: string, trash: string) => {
        loadWorkspace(db, content, { trash })
      },
      loadVersion: 'b',
      zone: hostTimeZone(),
    })
    if (!opened.ok) throw opened.error
    try {
      const snapshot = buildSnapshot({ db: opened.db, requestOrgSync: () => {} }, loadSerializeData(opened.db))
      expect(snapshot).not.toBeNull()
      expect(present(snapshot).version).toBe(SNAPSHOT_VERSION)
      expect(Object.keys(present(snapshot).nodes).length).toBeGreaterThan(20)
      expect(snapshotProblems(JSON.parse(JSON.stringify(snapshot)))).toEqual([])
      expect(snapshotProblems({ ...snapshot, version: 2 })).toEqual(['version is 2, not 1'])
    } finally {
      opened.db.close()
    }
  })

  it('the fixture the phones read holds no problem, formula rows included', () => {
    const fixture = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../../shared/fixtures/snapshot.json'), 'utf8')) as {
      nodes: Record<string, { kind?: string; formula?: unknown }>
    }
    expect(snapshotProblems(fixture)).toEqual([])
    const formulas = Object.values(fixture.nodes).filter((n) => n.kind === 'formula')
    expect(formulas.length).toBeGreaterThanOrEqual(7)
    expect(formulas.every((n) => n.formula !== undefined)).toBe(true)
  })

  it('a formula field of the wrong shape is named', () => {
    const base = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../../shared/fixtures/snapshot.json'), 'utf8')) as {
      nodes: Record<string, unknown>
    }
    const id = Object.keys(base.nodes).find((k) => (base.nodes[k] as { kind?: string }).kind === 'formula') ?? ''
    const problems = (formula: unknown): string[] => snapshotProblems({ ...base, nodes: { ...base.nodes, [id]: { ...(base.nodes[id] as object), formula } } })
    const at = `nodes.${id}.formula`
    expect(problems('965')).toEqual([`${at} is not an object`])
    expect(problems({ value: 965 })).toEqual([`${at}.value is not a string`])
    expect(problems({ name: 3, value: '1' })).toEqual([`${at}.name is not a string`])
    expect(problems({ error: { token: '#REF!' } })).toEqual([`${at}.error has no token and words`])
    expect(problems({ value: '1', error: { token: '#REF!', words: 'x' } })).toEqual([`${at} has both a value and an error`])
    expect(problems({ name: 'Rent' })).toEqual([`${at} has neither a value nor an error`])
    expect(problems({ name: 'Rent', value: '800' })).toEqual([])
  })

  it('a capture the phone writes is the format the document names, its example among them', () => {
    const doc = readFileSync(resolve(import.meta.dirname, '../../../../../docs/formats/snapshot-and-captures.md'), 'utf8')
    const example = /```json capture\n([\s\S]*?)```/.exec(doc)?.[1]
    expect(example).toBeDefined()
    expect(captureProblems(JSON.parse(present(example)))).toEqual([])
    expect(captureProblems({ version: 1, day: '2026-02-30', draft: {} })).not.toEqual([])
  })
})
