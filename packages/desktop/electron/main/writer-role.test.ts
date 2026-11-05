// Which computer writes the files (EA13b, docs/plans/ea13-devices-in-sync.md,
// §6), with two sessions over one folder, each with its own app data, as two
// computers sharing a synced folder are. The one you use writes the files,
// and the other's edits reach them through its log; the role follows your
// gesture; an edit made outside Aleph is read once, by the writer, and
// reaches the other as operations; a computer that closes leaves the role to
// the one still open.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { asWindow } from './ipc/graph-changed.js'
import { writeFolderText } from './org-sync/test-support.js'
import { updateBlock } from './services/blocks.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const NOTE = 'aa000000-0000-4000-a000-000000000001'
const OTHER = 'aa000000-0000-4000-a000-000000000002'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-05 Mon 09:00]\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A note worth keeping
${drawer(NOTE)}*** Another note
${drawer(OTHER)}`

let root: string
let folder: string
let org: string
const open: WorkspaceSession[] = []

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-writer-role-'))
  folder = join(root, 'workspace')
  mkdirSync(folder, { recursive: true })
  writeFolderText(folder, ORG)
  org = join(folder, 'home.org')
})

afterEach(() => {
  for (const s of open.splice(0)) s.close()
  rmSync(root, { recursive: true, force: true })
})

/** A computer: a session with app data of its own, over the shared folder. */
async function computer(name: string): Promise<WorkspaceSession> {
  const s = createWorkspaceSession(join(root, `app-${name}`), 'build-1')
  s.open({ path: org, dir: folder, status: 'ready' })
  open.push(s)
  // The watch starts: macOS can drop an event that close to it.
  await sleep(250)
  return s
}

const ctxOf = (s: WorkspaceSession) => s.getCtx()!
const contentOf = (s: WorkspaceSession, id: string) =>
  ctxOf(s).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string | undefined
const idsOf = (s: WorkspaceSession, content: string) =>
  ctxOf(s).db.prepare('SELECT id FROM blocks WHERE content = ?').pluck().all(content) as string[]
const file = () => readFileSync(org, 'utf8')
/** A write from a window: your gesture on that computer. */
const typeOn = (s: WorkspaceSession, id: string, text: string) => asWindow(1, () => updateBlock(ctxOf(s), id, text, null))
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
async function until(check: () => boolean, ms = 15_000): Promise<void> {
  const end = Date.now() + ms
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out')
    await sleep(50)
  }
}

/** Two computers, the first of them writing the files, used last. */
async function two(): Promise<[writer: WorkspaceSession, other: WorkspaceSession]> {
  const a = await computer('a')
  const b = await computer('b')
  typeOn(a, NOTE, 'Typed on the first')
  await until(() => a.writesFiles() && !b.writesFiles())
  await until(() => file().includes('Typed on the first'))
  return [a, b]
}

describe('which computer writes the files', () => {
  it('is the one you use; the other’s edits reach the files through its log', async () => {
    const [a, b] = await two()
    // An edit on the other computer, with no gesture: held back there, written here.
    updateBlock(ctxOf(b), OTHER, 'Written by the other, saved through the first', null)
    await until(() => file().includes('Written by the other, saved through the first'))
    expect(a.writesFiles()).toBe(true)
    expect(b.writesFiles()).toBe(false)
    // You turn to the other computer: the role follows.
    typeOn(b, NOTE, 'Now typed on the second')
    await until(() => b.writesFiles() && !a.writesFiles())
    await until(() => file().includes('Now typed on the second'))
    await until(() => contentOf(a, NOTE) === 'Now typed on the second')
    // And back.
    typeOn(a, OTHER, 'Back on the first')
    await until(() => a.writesFiles() && !b.writesFiles())
    await until(() => file().includes('Back on the first'))
    await until(() => contentOf(b, OTHER) === 'Back on the first')
  }, 60_000)

  it('reads an edit made outside Aleph once, on the writer, and the other takes it as operations', async () => {
    const [a, b] = await two()
    // A heading typed in Emacs, with no id: only the writer gives it one.
    appendFileSync(org, '* Added in Emacs\n')
    await until(() => idsOf(b, 'Added in Emacs').length > 0)
    expect(idsOf(a, 'Added in Emacs')).toEqual(idsOf(b, 'Added in Emacs'))
    expect(idsOf(b, 'Added in Emacs')).toHaveLength(1)
    // The writer wrote its id back, and the other took that file as written.
    await until(() => file().includes(`:ID: ${idsOf(a, 'Added in Emacs')[0]}`))
    await sleep(1500)
    expect(idsOf(a, 'Added in Emacs')).toHaveLength(1)
    expect(idsOf(b, 'Added in Emacs')).toHaveLength(1)
  }, 60_000)

  it('keeps an edit the files lack through a rebuild on the computer that made it, and writes nothing there', async () => {
    const [a, b] = await two()
    updateBlock(ctxOf(b), OTHER, 'Held back on the second', null)
    // Its log takes it, and it closes before the writer has read that log.
    b.flush()
    open.splice(open.indexOf(b), 1)
    b.close()
    const before = file()
    const again = createWorkspaceSession(join(root, 'app-b'), 'build-1')
    again.open({ path: org, dir: folder, status: 'ready' }, { rebuild: true })
    open.push(again)
    expect(file()).toBe(before)
    expect(contentOf(again, OTHER)).toBe('Held back on the second')
    // It reaches the files through the writer, and nothing takes it back.
    await until(() => file().includes('Held back on the second'))
    await sleep(1500)
    expect(contentOf(a, OTHER)).toBe('Held back on the second')
    expect(contentOf(again, OTHER)).toBe('Held back on the second')
    expect(again.writesFiles()).toBe(false)
  }, 60_000)

  it('passes to the computer left open when the writer closes', async () => {
    const [a, b] = await two()
    open.splice(open.indexOf(a), 1)
    a.close()
    await until(() => b.writesFiles())
    updateBlock(ctxOf(b), OTHER, 'Written once the first closed', null)
    await until(() => file().includes('Written once the first closed'))
  }, 60_000)
})
