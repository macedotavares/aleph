// A workspace's history (H1, docs/plans/history.md): version creation and
// pruning are on CLAUDE.md's list of critical paths. These run the git the
// app ships, from dugite's download.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createGit } from './git.js'
import { adoptMovedHistory, blobId, HISTORY_REPO, WorkspaceHistory, type HistoryOptions } from './workspace-history.js'
import { pruneWorkspaceIndexes, workspaceKey } from '../workspace-index.js'

const GIT = fileURLToPath(new URL('../../../node_modules/dugite/git/bin/git', import.meta.url))

const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:END:\n`
const V1 = `* Root\n${drawer('root')}** Home\n${drawer('home')}*** Ana\n${drawer('ana')}*** Rui\n${drawer('rui')}`
const V2 = V1.replace('*** Ana\n', '*** Ana Silva\n')

let root: string
let clock: number
const opts = (dir: string): HistoryOptions => ({ gitPath: GIT, dir, fileName: 'Notes.org', build: 'b1', now: () => clock })
const log = (dir: string) => createGit(GIT, join(dir, HISTORY_REPO)).runSync(['log', '--format=%s|%b%x1e', 'main'])
const commits = (dir: string) => log(dir).split('\x1e').map(s => s.trim()).filter(s => s !== '')

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-history-'))
  clock = Date.UTC(2026, 9, 8, 9, 0, 0)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('a workspace’s history', () => {
  it('starts with the file as it is, then names what each version changed', async () => {
    const h = WorkspaceHistory.open(opts(root))!
    h.record(V1, 'aleph')
    clock += 60_000
    h.saved(V2)
    h.commitPending()
    await h.settled()
    const [second, first] = commits(root)
    expect(first).toMatch(/^History starts\|Writer: aleph\nBuild: b1$/)
    expect(second).toContain('1 block changed|Writer: aleph')
    expect(second).toContain('Blocks: ana')
    expect(second).toMatch(/Pages: (home root|root home)/)
  })

  it('makes no version for a text HEAD already holds', async () => {
    const h = WorkspaceHistory.open(opts(root))!
    h.record(V1, 'aleph')
    h.record(V1, 'aleph')
    await h.settled()
    h.recordSync(V1, 'aleph')
    expect(commits(root)).toHaveLength(1)
  })

  it('keeps the order commits were asked for, and names an outside edit', async () => {
    const h = WorkspaceHistory.open(opts(root))!
    h.record(V1, 'aleph')
    h.record(V2, 'outside')
    h.record(V1, 'aleph')
    await h.settled()
    const subjects = commits(root).map(c => c.split('|')[0])
    expect(subjects).toEqual(['1 block changed', 'An edit outside Aleph: 1 block', 'History starts'])
  })

  it('commits at close while the process waits, after the background ones', async () => {
    const h = WorkspaceHistory.open(opts(root))!
    h.record(V1, 'aleph')
    await h.settled()
    h.saved(V2)
    h.close()
    expect(commits(root)[0]).toContain('Blocks: ana')
    // Closed, it takes no more.
    h.record(V1, 'aleph')
    await h.settled()
    expect(commits(root)).toHaveLength(2)
  })

  it('reads a node’s versions back, newest first, with the first version', async () => {
    const h = WorkspaceHistory.open(opts(root))!
    h.record(V1, 'aleph')
    clock += 60_000
    h.record(V2, 'aleph')
    clock += 60_000
    h.record(V2.replace('*** Rui\n', '*** Rui Costa\n'), 'aleph')
    await h.settled()
    const ana = await h.versionsOf('ana')
    expect(ana.map(v => v.blocks)).toEqual([['ana'], null])
    expect(ana[0]!.at).toBe(clock - 60_000)
    // Home's page changed in both, below it.
    const home = await h.versionsOf('home')
    expect(home).toHaveLength(3)
    expect(home[0]!.pages).toContain('home')
    expect(await h.textAt(ana[0]!.commit)).toBe(V2)
    // Many at once, each as its own read gives it, and an unknown id the
    // first version alone.
    const many = await h.versionsOfMany(['ana', 'home', 'nobody'])
    expect(many.get('ana')).toEqual(ana)
    expect(many.get('home')).toEqual(home)
    expect(many.get('nobody')!.map(v => v.blocks)).toEqual([null])
  })

  it('remembers the pending text, and how long it has waited', () => {
    const h = WorkspaceHistory.open(opts(root))!
    expect(h.pendingFor()).toBe(0)
    h.saved(V1)
    clock += 5_000
    h.saved(V2)
    expect(h.pendingFor()).toBe(5_000)
  })

  it('packs the repo once loose versions pile up', async () => {
    const h = WorkspaceHistory.open(opts(root))!
    let text = V1
    for (let i = 0; i < 22; i++) {
      text = text.replace('*** Rui', `*** Rui ${i}`)
      h.record(text, 'aleph')
    }
    await h.settled()
    const counts = createGit(GIT, join(root, HISTORY_REPO)).runSync(['count-objects', '-v'])
    expect(Number(/^count: (\d+)/m.exec(counts)![1])).toBeLessThan(60)
    expect(Number(/^in-pack: (\d+)/m.exec(counts)![1])).toBeGreaterThan(0)
  })
})

describe('surviving the recents and a move', () => {
  it('the prune forgets the index and keeps the history', async () => {
    const data = join(root, 'data')
    const dir = join(data, 'workspaces', workspaceKey(join(root, 'Gone')))
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'index.db'), '')
    writeFileSync(join(dir, 'workspace.json'), '{}')
    const h = WorkspaceHistory.open(opts(dir))!
    h.recordSync(V1, 'aleph')
    const bare = join(data, 'workspaces', workspaceKey(join(root, 'NoHistory')))
    mkdirSync(bare, { recursive: true })
    pruneWorkspaceIndexes(data, [])
    expect(existsSync(join(dir, 'index.db'))).toBe(false)
    expect(existsSync(join(dir, HISTORY_REPO, 'HEAD'))).toBe(true)
    expect(existsSync(join(dir, 'workspace.json'))).toBe(true)
    expect(existsSync(bare)).toBe(false)
  })

  it('a moved folder finds its history by the file’s last version', () => {
    const workspaces = join(root, 'workspaces')
    const old = join(workspaces, 'old')
    mkdirSync(old, { recursive: true })
    writeFileSync(join(old, 'workspace.json'), JSON.stringify({ dir: join(root, 'was-here') }))
    WorkspaceHistory.open(opts(old))!.recordSync(V1, 'aleph')
    const moved = join(workspaces, 'new')
    mkdirSync(moved)
    // An edited file is another workspace's.
    expect(adoptMovedHistory(workspaces, moved, () => V2, GIT)).toBe(false)
    expect(adoptMovedHistory(workspaces, moved, () => V1, GIT)).toBe(true)
    expect(existsSync(join(moved, HISTORY_REPO, 'HEAD'))).toBe(true)
    expect(existsSync(join(old, HISTORY_REPO))).toBe(false)
  })

  it('a history whose folder still exists stays where it is', () => {
    const workspaces = join(root, 'workspaces')
    const other = join(workspaces, 'other')
    mkdirSync(other, { recursive: true })
    writeFileSync(join(other, 'workspace.json'), JSON.stringify({ dir: root }))
    WorkspaceHistory.open(opts(other))!.recordSync(V1, 'aleph')
    const copy = join(workspaces, 'copy')
    mkdirSync(copy)
    expect(adoptMovedHistory(workspaces, copy, () => V1, GIT)).toBe(false)
  })

  it('computes git’s own blob id', () => {
    const id = createGit(GIT, join(root, 'x.git')).runSync(['hash-object', '--stdin'], V1).trim()
    expect(blobId(V1)).toBe(id)
  })
})
