// A version opened for reading (H2, docs/plans/history.md): a scratch index
// of the file as it was, the rows that version removed put back under ghost
// ids, and its marks.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { GHOST_PREFIX, hostTimeZone } from '@aleph/shared'
import { splitText } from '@aleph/org'
import { loadWorkspace } from '../org-sync/load.js'
import { getChildren } from '../services/placements.js'
import { VersionIndexes } from './version-indexes.js'
import { WorkspaceHistory } from './workspace-history.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const GIT = fileURLToPath(new URL('../../../node_modules/dugite/git/bin/git', import.meta.url))
const STAMP = '[2026-10-08 Thu 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`
const PAGE = 'v0000000-0000-4000-a000-000000000001'
const KEPT = 'v0000000-0000-4000-a000-000000000002'
const GONE = 'v0000000-0000-4000-a000-000000000003'
const BEFORE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Page
${drawer(PAGE)}**** Kept
${drawer(KEPT)}**** Gone
${drawer(GONE)}`
const AFTER = BEFORE.replace(`**** Gone\n${drawer(GONE)}`, '').replace('**** Kept\n', '**** Kept, edited\n')

let root: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-version-indexes-'))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('a version opened for reading', () => {
  it('reads the page as it was, with the removed row back as a ghost, and marks', async () => {
    const history = WorkspaceHistory.open({ gitPath: GIT, dir: root, build: 'b' })!
    history.record(splitText(BEFORE, hostTimeZone()), 'aleph')
    history.record(splitText(AFTER, hostTimeZone()), 'aleph')
    await history.settled()
    const [newest] = await history.versionsOf(PAGE)
    const versions = new VersionIndexes(history, (db, text) => loadWorkspace(db, text), 'w')
    const opened = await versions.openVersion(newest!.commit, PAGE)
    expect(opened.exists).toBe(true)
    expect(opened.marks.changed).toContain(KEPT)
    expect(opened.marks.removed).toEqual([`${PAGE}>${GHOST_PREFIX}${GONE}`])
    const rows = getChildren(versions.ctx(opened.scope), PAGE).map(r => [r.block.id, r.block.content])
    expect(rows).toEqual([
      [KEPT, 'Kept, edited'],
      [`${GHOST_PREFIX}${GONE}`, 'Gone'],
    ])
    // Restore reads the version without its ghosts.
    const clean = versions.cleanDb(opened.scope)
    expect(clean.prepare('SELECT COUNT(*) FROM blocks WHERE id LIKE ?').pluck().get(`${GHOST_PREFIX}%`)).toBe(0)
    clean.close()
    versions.closeAll()
    expect(() => versions.ctx(opened.scope)).toThrow(/That version is no longer open/)
  })

  it('hands git a full commit id alone: an option, or any other text, is refused', async () => {
    const history = WorkspaceHistory.open({ gitPath: GIT, dir: root, build: 'b' })
    if (history === null) throw new Error('The history did not open')
    history.record(splitText(BEFORE, hostTimeZone()), 'aleph')
    await history.settled()
    const versions = new VersionIndexes(history, (db, text) => {
      loadWorkspace(db, text)
    }, 'w')
    const probe = join(root, 'probe')
    for (const bad of [`--output=${probe}`, '-r', 'HEAD', 'main', 'abc123']) {
      await expect(versions.openVersion(bad, PAGE)).rejects.toThrow(/full commit id/)
    }
    // Under the check, git itself reads a leading dash as an id, never an option.
    await expect(history.filesAt(`--output=${probe}`)).rejects.toThrow(/./)
    await expect(history.parentOf(`--output=${probe}`)).rejects.toThrow(/./)
    expect(existsSync(probe)).toBe(false)
  })

  it('keeps the three newest versions open and closes the one opened longest ago', async () => {
    const history = WorkspaceHistory.open({ gitPath: GIT, dir: root, build: 'b' })
    if (history === null) throw new Error('The history did not open')
    // Four versions of the page, each its own commit.
    history.record(splitText(BEFORE, hostTimeZone()), 'aleph')
    for (let n = 1; n <= 3; n++) history.record(splitText(AFTER.replace('Kept, edited', `Kept, edit ${String(n)}`), hostTimeZone()), 'aleph')
    await history.settled()
    const commits = (await history.versionsOf(PAGE)).map(v => v.commit)
    expect(commits.length).toBeGreaterThanOrEqual(4)
    const versions = new VersionIndexes(
      history,
      (db, text) => {
        loadWorkspace(db, text)
      },
      'w',
    )
    const scopes: string[] = []
    for (const commit of commits.slice(0, 4)) scopes.push((await versions.openVersion(commit, PAGE)).scope)
    // The first scope opened is gone, and the three after it stand.
    expect(() => versions.ctx(scopes[0] ?? '')).toThrow(/That version is no longer open/)
    for (const scope of scopes.slice(1)) expect(() => versions.ctx(scope)).not.toThrow()
    versions.closeAll()
  })
})
