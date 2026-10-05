// An edit made to the org file outside Aleph, met by a session (P2,
// docs/plans/p2-saves-write-what-changed.md): a save asks before writing
// over it, and so does a quit; the version not kept goes aside. The launch
// cases are in open-workspace.test.ts.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { OutsideEditAnswer, OutsideEditQuestion } from './outside-edit.js'
import { readOrgFileState } from './org-file-state.js'
import { updateBlock } from './services/blocks.js'
import { createWorkspaceSession, type OutsideEditPrompts, type WorkspaceSession } from './workspace-session.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const NOTE = 'aa000000-0000-4000-a000-000000000001'
const ORG = `* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:CREATED: [2026-10-05 Mon 09:00]
:END:
** Home
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000008
:CREATED: [2026-10-05 Mon 09:00]
:END:
*** A note worth keeping
:PROPERTIES:
:ID: ${NOTE}
:CREATED: [2026-10-05 Mon 09:00]
:END:
`

interface Asked {
  later: OutsideEditQuestion[]
  now: OutsideEditQuestion[]
  reloads: number
  answer: (a: OutsideEditAnswer) => void
}

let root: string
let org: string
let session: WorkspaceSession | null = null

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-outside-edit-'))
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

/** A session over the workspace, its questions answered by the test. */
function start(syncAnswer: OutsideEditAnswer = 'load'): { s: WorkspaceSession; asked: Asked } {
  let resolve: (a: OutsideEditAnswer) => void = () => {}
  const asked: Asked = { later: [], now: [], reloads: 0, answer: a => resolve(a) }
  const prompts: OutsideEditPrompts = {
    ask: q => (asked.now.push(q), syncAnswer),
    askLater: q => {
      asked.later.push(q)
      return new Promise(r => (resolve = r))
    },
    reload: () => {
      asked.reloads += 1
    },
  }
  const s = createWorkspaceSession(join(root, 'app'), 'build-1', undefined, prompts)
  s.open({ path: org, dir: join(root, 'workspace'), status: 'ready' })
  session = s
  return { s, asked }
}

const ctxOf = (s: WorkspaceSession) => s.getCtx()!
const editOutside = () => writeFileSync(org, readFileSync(org, 'utf8').replace('A note worth keeping', 'Edited in Emacs'))
/** Past the debounce, and the answer's promise settled. */
async function afterSave(): Promise<void> {
  await vi.advanceTimersByTimeAsync(1500)
}

describe('a session and an edit made outside Aleph', () => {
  it('saves what changed, and asks nothing, when the file is as Aleph wrote it', async () => {
    vi.useFakeTimers()
    const { s, asked } = start()
    updateBlock(ctxOf(s), NOTE, 'Typed in Aleph', null)
    await afterSave()
    expect(asked.later).toHaveLength(0)
    expect(readFileSync(org, 'utf8')).toContain('Typed in Aleph')
    expect(readOrgFileState(ctxOf(s).db)?.dirty).toBe(false)
  })

  it('asks at a save, writes nothing until the answer, and keeps Aleph’s version on Keep', async () => {
    vi.useFakeTimers()
    const { s, asked } = start()
    editOutside()
    updateBlock(ctxOf(s), NOTE, 'Typed in Aleph', null)
    await afterSave()
    expect(asked.later).toHaveLength(1)
    expect(asked.later[0]).toMatchObject({ orgPath: org, unsaved: true })
    expect(readFileSync(org, 'utf8')).toContain('Edited in Emacs')
    // Edits keep landing while the question is open; no second question.
    updateBlock(ctxOf(s), NOTE, 'Typed again in Aleph', null)
    await afterSave()
    expect(asked.later).toHaveLength(1)

    asked.answer('keep')
    await afterSave()
    expect(readFileSync(org, 'utf8')).toContain('Typed again in Aleph')
    expect(readFileSync(asked.later[0]!.keptAs.file, 'utf8')).toContain('Edited in Emacs')
  })

  it('asks at a save and, on Load, keeps Aleph’s version aside and reopens from the file', async () => {
    vi.useFakeTimers()
    const { s, asked } = start()
    editOutside()
    updateBlock(ctxOf(s), NOTE, 'Typed in Aleph', null)
    await afterSave()
    asked.answer('load')
    await afterSave()
    expect(asked.reloads).toBe(1)
    expect(readFileSync(org, 'utf8')).toContain('Edited in Emacs')
    expect(readFileSync(asked.later[0]!.keptAs.aleph, 'utf8')).toContain('Typed in Aleph')
    // Nothing more is written from the session the file replaces.
    updateBlock(ctxOf(s), NOTE, 'Typed after the answer', null)
    s.close()
    session = null
    expect(readFileSync(org, 'utf8')).toContain('Edited in Emacs')
  })

  it('asks at quit; on Load the next open reads the file without asking again', () => {
    const { s, asked } = start('load')
    editOutside()
    updateBlock(ctxOf(s), NOTE, 'Typed a second before quitting', null)
    s.close()
    session = null
    expect(asked.now).toHaveLength(1)
    expect(readFileSync(org, 'utf8')).toContain('Edited in Emacs')
    expect(existsSync(asked.now[0]!.keptAs.aleph)).toBe(true)

    const again = start()
    expect(again.asked.now).toHaveLength(0)
    const content = ctxOf(again.s).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(NOTE)
    expect(content).toBe('Edited in Emacs')
  })

  it('asks at quit; on Keep writes Aleph’s version', () => {
    const { s, asked } = start('keep')
    editOutside()
    updateBlock(ctxOf(s), NOTE, 'Typed a second before quitting', null)
    s.close()
    session = null
    expect(asked.now).toHaveLength(1)
    expect(readFileSync(org, 'utf8')).toContain('Typed a second before quitting')
    expect(readFileSync(asked.now[0]!.keptAs.file, 'utf8')).toContain('Edited in Emacs')
  })

  it('leaves a file changed outside Aleph alone at a quit with nothing pending; the next open asks', () => {
    const { s, asked } = start()
    editOutside()
    s.close()
    session = null
    expect(asked.now).toHaveLength(0)
    expect(readFileSync(org, 'utf8')).toContain('Edited in Emacs')
    const again = start('keep')
    expect(again.asked.now).toHaveLength(1)
  })
})
