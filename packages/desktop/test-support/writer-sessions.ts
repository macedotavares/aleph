// Two computers over one synced folder, each a session with app data of its own (EA13b,
// docs/plans/ea13-devices-in-sync.md, §6): the harness `writer-role.test.ts` and
// `writer-role-behind.test.ts` share. Each file mocks `electron` itself, and calls
// `setUpSessions` in its `beforeEach` and `tearDownSessions` in its `afterEach`, which
// closes every session still open and removes the temporary folder.

import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { present } from '@aleph/shared'
import { splitWrittenMark } from '@aleph/org'
import { asWindow } from '../electron/main/ipc/graph-changed.js'
import { writeFolderText } from '../electron/main/org-sync/test-support.js'
import { updateBlock } from '../electron/main/services/block-edits.js'
import { createWorkspaceSession, type WorkspaceSession } from '../electron/main/workspace-session.js'
import { waitUntil, watchArmed } from './session-waits.js'

export const NOTE = 'aa000000-0000-4000-a000-000000000001'
export const OTHER = 'aa000000-0000-4000-a000-000000000002'
export const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-05 Mon 09:00]\n:END:\n`
export const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A note worth keeping
${drawer(NOTE)}*** Another note
${drawer(OTHER)}`

/** The test's temporary folder, holding the workspace and each computer's app data; set anew by `setUpSessions`. */
export let root: string
/** The workspace folder the computers share. */
export let folder: string
/** Its `home.org`. */
export let org: string
/** The sessions still open, closed by `tearDownSessions`. */
export const open: WorkspaceSession[] = []

/** A temporary folder with a workspace holding `ORG`, for one test. */
export function setUpSessions(): void {
  root = mkdtempSync(join(tmpdir(), 'aleph-writer-role-'))
  folder = join(root, 'workspace')
  mkdirSync(folder, { recursive: true })
  writeFolderText(folder, ORG)
  org = join(folder, 'home.org')
}

/** Every session still open closed, and the temporary folder removed. */
export function tearDownSessions(): void {
  for (const s of open.splice(0)) s.close()
  rmSync(root, { recursive: true, force: true })
}

/** A computer: a session with app data of its own, over the shared folder. */
export async function computer(name: string): Promise<WorkspaceSession> {
  const s = createWorkspaceSession(join(root, `app-${name}`), 'build-1')
  s.open({ path: org, dir: folder, status: 'ready' })
  open.push(s)
  // The watch starts: macOS can drop an event that close to it.
  await watchArmed(folder)
  return s
}

export const ctxOf = (s: WorkspaceSession) => present(s.getCtx())
export const contentOf = (s: WorkspaceSession, id: string) =>
  ctxOf(s).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string | undefined
export const idsOf = (s: WorkspaceSession, content: string) => ctxOf(s).db.prepare('SELECT id FROM blocks WHERE content = ?').pluck().all(content) as string[]
export const file = () => splitWrittenMark(readFileSync(org, 'utf8')).body
/** A write from a window: your gesture on that computer. */
export const typeOn = (s: WorkspaceSession, id: string, text: string) => asWindow(1, () => updateBlock(ctxOf(s), id, text, null))
export const until = (check: () => boolean, ms = 15000) => waitUntil(check, ms, 50)

/** Two computers, the first of them writing the files, used last. */
export async function two(): Promise<[writer: WorkspaceSession, other: WorkspaceSession]> {
  const a = await computer('a')
  const b = await computer('b')
  typeOn(a, NOTE, 'Typed on the first')
  await until(() => a.writesFiles() && !b.writesFiles())
  await until(() => file().includes('Typed on the first'))
  return [a, b]
}
