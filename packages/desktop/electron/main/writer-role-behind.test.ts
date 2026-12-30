// A rename's catch-up with two computers (backlog #65,
// docs/plans/behind-list-follows-the-writer.md): on the computer that doesn't
// write the files, a renamed node leaves its list on the writer's word, and
// the rebuild behind the window that waited for the list starts. Two sessions
// over one folder, as in `writer-role.test.ts`.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { join } from 'node:path'
import Sqlite from 'better-sqlite3'
import { PROPERTIES_BLOCK_ID } from '@aleph/org'
import { writeFolderText } from './org-sync/test-support.js'
import { updateBlock } from './services/block-edits.js'
import { workspaceKey } from './workspace-index.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import { type RebuildBehind, type RebuildJob } from './rebuild-behind.js'
import { holderLabels } from '../../test-support/org-text.js'
import {
  ORG,
  contentOf,
  ctxOf,
  drawer,
  file,
  folder,
  open,
  org,
  root,
  setUpSessions,
  tearDownSessions,
  two,
  typeOn,
  until,
} from '../../test-support/writer-sessions.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

beforeEach(setUpSessions)
afterEach(tearDownSessions)

describe("a rename's catch-up with two computers (#65)", () => {
  const NODE = 'aa000000-0000-4000-a000-000000000003'
  const FIELD = 'aa000000-0000-4000-a000-000000000004'
  const HOLDER = 'aa000000-0000-4000-a000-000000000005'
  /** A node, Phase 1, and a task whose field names it: the task's heading is its holder. */
  const WITH_HOLDER =
    ORG +
    `*** Phase 1\n${drawer(NODE)}*** A task naming it\n${drawer(HOLDER).replace(':END:', `:fase: [[id:${NODE}][Phase 1]]\n:END:`)}` +
    `** Properties\n${drawer(PROPERTIES_BLOCK_ID)}*** fase\n${drawer(FIELD).replace(':END:', ':TYPE: free\n:END:')}`
  const behind = (s: WorkspaceSession) => ctxOf(s).db.prepare('SELECT id FROM labels_behind').pluck().all() as string[]
  /** The label the files give Phase 1 on the task's line: a drawer's before the first save, a Properties outline's after. */
  const labelInFile = () => holderLabels(file(), 'fase', NODE)[0]
  /** The writer's word reaches the folder at its next write of its file, 30 s apart at most, and the other's poll follows. */
  const WORD_MS = 60_000

  it("a node renamed on the computer that doesn't write the files leaves its list once the writer has written its holders", async () => {
    writeFolderText(folder, WITH_HOLDER)
    const [a, b] = await two()
    // Renamed on the second with no gesture, so the role stays put.
    updateBlock(ctxOf(b), NODE, 'Phase 1, renamed on the second', null)
    expect(behind(b)).toEqual([NODE])
    // The writer takes the rename by the second's log, and its catch-up writes the holder.
    await until(() => labelInFile() === 'Phase 1, renamed on the second')
    await until(() => behind(a).length === 0)
    expect(a.writesFiles()).toBe(true)
    expect(b.writesFiles()).toBe(false)
    // The second, which wrote none of it, lists the node no longer.
    await until(() => behind(b).length === 0, WORD_MS)
    expect(ctxOf(b).db.prepare('SELECT COUNT(*) FROM labels_behind_names').pluck().get()).toBe(0)
  }, 120_000)

  it("a node renamed on the writer leaves the other computer's list once its holders are written", async () => {
    writeFolderText(folder, WITH_HOLDER)
    const [a, b] = await two()
    typeOn(a, NODE, 'Phase 1, renamed on the first')
    await until(() => contentOf(b, NODE) === 'Phase 1, renamed on the first')
    await until(() => labelInFile() === 'Phase 1, renamed on the first')
    await until(() => behind(a).length === 0)
    expect(b.writesFiles()).toBe(false)
    await until(() => behind(b).length === 0, WORD_MS)
  }, 120_000)

  it("the rebuild behind the window, on a computer that doesn't write the files, starts once the writer has written the holders", async () => {
    writeFolderText(folder, WITH_HOLDER)
    const [a, b] = await two()
    // Renamed on the second with no gesture; the writer hears it, and the second closes with the node listed.
    updateBlock(ctxOf(b), NODE, 'Phase 1, renamed on the second', null)
    expect(behind(b)).toEqual([NODE])
    await until(() => contentOf(a, NODE) === 'Phase 1, renamed on the second')
    b.flush()
    open.splice(open.indexOf(b), 1)
    b.close()
    // The writer writes the holder meanwhile.
    await until(() => labelInFile() === 'Phase 1, renamed on the second')
    await until(() => behind(a).length === 0)
    // The second's index, as another version of the load built it.
    const index = new Sqlite(join(root, 'app-b', 'workspaces', workspaceKey(folder), 'index.db'))
    expect(index.prepare("UPDATE org_file_state SET build = 'load:0'").run().changes).toBe(1)
    index.close()
    // A build behind the window that only says it began, and with which list.
    const began: RebuildJob[] = []
    const start = (job: RebuildJob): RebuildBehind => {
      began.push(job)
      return { done: new Promise(() => {}), stop: () => {} }
    }
    const again = createWorkspaceSession(join(root, 'app-b'), 'build-1', undefined, undefined, undefined, undefined, undefined, start)
    again.open({ path: org, dir: folder, status: 'ready' })
    open.push(again)
    // Its kept index still lists the node as it opens, so the build waits.
    expect(behind(again)).toEqual([NODE])
    expect(began).toEqual([])
    // The writer's word clears the node, and the build that waited begins, with no node behind.
    await until(() => began.length === 1, WORD_MS)
    expect(behind(again)).toEqual([])
    expect(began[0]?.behind).toEqual([])
    expect(again.writesFiles()).toBe(false)
  }, 120_000)
})
