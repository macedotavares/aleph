// When a session commits (H1, docs/plans/history.md, "When it commits"):
// the file as found at every open, what the saves wrote when a row is left,
// after a quiet stretch or ten minutes of unbroken editing, the last of it at
// close, and an outside edit's two versions in the order the answer leaves
// them.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { OutsideEditAnswer } from '../outside-edit.js'
import { updateBlock } from '../services/blocks.js'
import { createWorkspaceSession, type OutsideEditPrompts, type WorkspaceSession } from '../workspace-session.js'
import { createGit } from './git.js'
import { HISTORY_REPO } from './workspace-history.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const GIT = fileURLToPath(new URL('../../../node_modules/dugite/git/bin/git', import.meta.url))
const NOTE = 'hh000000-0000-4000-a000-000000000001'
const ORG = `* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:CREATED: [2026-10-08 Thu 09:00]
:END:
** Home
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000008
:CREATED: [2026-10-08 Thu 09:00]
:END:
*** A note worth keeping
:PROPERTIES:
:ID: ${NOTE}
:CREATED: [2026-10-08 Thu 09:00]
:END:
`

let root: string
let org: string
let session: WorkspaceSession | null = null

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-session-history-'))
  mkdirSync(join(root, 'workspace'), { recursive: true })
  org = join(root, 'workspace', 'notes.org')
  writeFileSync(org, ORG)
})

afterEach(() => {
  session?.close()
  session = null
  vi.useRealTimers()
  rmSync(root, { recursive: true, force: true })
})

function start(answer: OutsideEditAnswer = 'load'): WorkspaceSession {
  const prompts: OutsideEditPrompts = {
    ask: () => answer,
    askLater: () => Promise.resolve(answer),
    reload: () => {},
  }
  const s = createWorkspaceSession(join(root, 'app'), 'build-1', undefined, prompts, undefined, GIT)
  s.open({ path: org, dir: join(root, 'workspace'), status: 'ready' })
  session = s
  return s
}

/** The repo in the workspace's index folder. */
function repo(): string {
  const workspaces = join(root, 'app', 'workspaces')
  return join(workspaces, readdirSync(workspaces)[0]!, HISTORY_REPO)
}
/** Each version's subject, newest first. */
function subjects(): string[] {
  const out = createGit(GIT, repo()).runSync(['log', '--format=%s', 'main'])
  return out.split('\n').filter(s => s !== '')
}
const headText = () => createGit(GIT, repo()).runSync(['cat-file', 'blob', 'main:notes.org'])
const settled = (s: WorkspaceSession) => s.getCtx()!.history!.settled()

describe('a session’s history', () => {
  it('starts with the file as found, then what the open wrote, and a reopen adds nothing', async () => {
    const s = start()
    await settled(s)
    // A file Aleph didn't write is rewritten at its first open (times, anchors).
    expect(subjects()).toHaveLength(2)
    expect(subjects()[1]).toBe('History starts')
    expect(createGit(GIT, repo()).runSync(['cat-file', 'blob', 'main~1:notes.org'])).toBe(ORG)
    expect(headText()).toBe(readFileSync(org, 'utf8'))
    s.close()
    const again = start()
    await settled(again)
    expect(subjects()).toHaveLength(2)
  })

  it('commits what the saves wrote after a quiet stretch', async () => {
    vi.useFakeTimers()
    const s = start()
    await settled(s)
    const before = subjects().length
    updateBlock(s.getCtx()!, NOTE, 'Typed in Aleph', null)
    await vi.advanceTimersByTimeAsync(1_500)
    await settled(s)
    expect(subjects()).toHaveLength(before)
    await vi.advanceTimersByTimeAsync(30_000)
    await settled(s)
    expect(subjects()[0]).toBe('1 block changed')
    expect(headText()).toContain('Typed in Aleph')
  })

  it('a row left cuts a version at the save its edit waits for', async () => {
    vi.useFakeTimers()
    const s = start()
    await settled(s)
    const before = subjects().length
    updateBlock(s.getCtx()!, NOTE, 'Typed, then the row left', null)
    s.getCtx()!.cutVersion!()
    await vi.advanceTimersByTimeAsync(1_500)
    await settled(s)
    expect(subjects()).toHaveLength(before + 1)
    expect(headText()).toContain('Typed, then the row left')
    // Left again with nothing new: no version.
    s.getCtx()!.cutVersion!()
    await settled(s)
    expect(subjects()).toHaveLength(before + 1)
  })

  it('a row left after its save cuts the version at once', async () => {
    vi.useFakeTimers()
    const s = start()
    await settled(s)
    const before = subjects().length
    updateBlock(s.getCtx()!, NOTE, 'Saved before the row was left', null)
    await vi.advanceTimersByTimeAsync(1_500)
    await settled(s)
    expect(subjects()).toHaveLength(before)
    s.getCtx()!.cutVersion!()
    await settled(s)
    expect(subjects()).toHaveLength(before + 1)
    expect(headText()).toContain('Saved before the row was left')
  })

  it('opening History saves what waits and commits it first', async () => {
    vi.useFakeTimers()
    const s = start()
    await settled(s)
    const before = subjects().length
    updateBlock(s.getCtx()!, NOTE, 'Typed just before History opened', null)
    // No second passes: the save is still waiting when History asks.
    await s.getCtx()!.settleVersion!()
    expect(subjects()).toHaveLength(before + 1)
    expect(headText()).toContain('Typed just before History opened')
  })

  it('commits every ten minutes of unbroken editing', async () => {
    vi.useFakeTimers()
    const s = start()
    await settled(s)
    const before = subjects().length
    // A save every 20 s: the idle check never gets its 30 quiet seconds.
    for (let i = 0; i < 32; i++) {
      updateBlock(s.getCtx()!, NOTE, `Typed ${i}`, null)
      await vi.advanceTimersByTimeAsync(20_000)
    }
    await settled(s)
    expect(subjects().length).toBe(before + 1)
  })

  it('commits the last save at close, while the process waits', () => {
    const s = start()
    updateBlock(s.getCtx()!, NOTE, 'Typed a second before quitting', null)
    s.close()
    session = null
    expect(headText()).toContain('Typed a second before quitting')
  })

  it('an outside edit at launch, loaded: Aleph’s version, then the file’s', async () => {
    const s = start()
    updateBlock(s.getCtx()!, NOTE, 'Typed in Aleph', null)
    s.close()
    session = null
    writeFileSync(org, readFileSync(org, 'utf8').replace('Typed in Aleph', 'Edited in Emacs'))
    // Typed, then quit: its version was committed at close.
    expect(subjects()[0]).toBe('1 block changed')
    const again = start('load')
    await settled(again)
    expect(subjects().slice(0, 2)).toEqual(['An edit outside Aleph: 1 block', '1 block changed'])
    expect(headText()).toContain('Edited in Emacs')
  })

  it('an outside edit at a save, kept: the file’s version, then Aleph’s written over it', async () => {
    vi.useFakeTimers()
    const s = start('keep')
    await settled(s)
    writeFileSync(org, readFileSync(org, 'utf8').replace('A note worth keeping', 'Edited in Emacs'))
    updateBlock(s.getCtx()!, NOTE, 'Typed in Aleph', null)
    await vi.advanceTimersByTimeAsync(1_500)
    await settled(s)
    s.close()
    session = null
    expect(subjects().slice(0, 2)).toEqual(['1 block changed', 'An edit outside Aleph: 1 block'])
    expect(headText()).toContain('Typed in Aleph')
  })

  it('keeps no history without git, and the session runs as before', () => {
    const s = createWorkspaceSession(join(root, 'app'), 'build-1', undefined, undefined, undefined, null)
    s.open({ path: org, dir: join(root, 'workspace'), status: 'ready' })
    session = s
    expect(s.getCtx()!.history).toBeUndefined()
    updateBlock(s.getCtx()!, NOTE, 'Typed without history', null)
    s.close()
    session = null
    expect(readFileSync(org, 'utf8')).toContain('Typed without history')
  })
})
