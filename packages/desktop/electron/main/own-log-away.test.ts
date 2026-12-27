// This computer's own log of the day, kept online only by a sync service that leaves a placeholder where it was
// (backlog #2099): two computers, two copies of the folder, a stand-in sync between them and a stand-in for the
// client. Aleph makes no log beside the placeholder, so the client has no file to rename to a conflict copy, and every
// row typed meanwhile reaches the other computer, stays through a restart of each, and is in both copies of the files.
// The same at the document's level: `document/devices-away.test.ts`.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { present } from '@aleph/shared'
import { asWindow } from './ipc/graph-changed.js'
import { writeFolderText } from './org-sync/test-support.js'
import { createBlock, updateBlock } from './services/block-edits.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import { FolderSync } from '../../test-support/folder-sync.js'
import { download, evict } from '../../test-support/icloud-placeholders.js'
import { sleep, waitUntil, watchArmed } from '../../test-support/session-waits.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const NOTE = 'aa000000-0000-4000-a000-000000000001'
const OTHER = 'aa000000-0000-4000-a000-000000000002'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-05 Mon 09:00]\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A note worth keeping
${drawer(NOTE)}*** Another note
${drawer(OTHER)}`
const ONE = 'Buy oat milk'
const TWO = 'Call the plumber'
const THREE = 'Return the library books'

let root: string
let dirs: readonly [string, string]
let sync: FolderSync
const open: WorkspaceSession[] = []

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-own-log-away-'))
  dirs = [join(root, 'copy-a'), join(root, 'copy-b')]
  for (const d of dirs) mkdirSync(d, { recursive: true })
  writeFolderText(dirs[0], ORG)
  sync = new FolderSync(dirs, 0, root)
})

afterEach(() => {
  sync.stop()
  for (const s of open.splice(0)) s.close()
  rmSync(root, { recursive: true, force: true })
})

const ctxOf = (s: WorkspaceSession) => present(s.getCtx())
/** How many rows of `content` the index holds out of the Trash. */
const count = (s: WorkspaceSession, content: string) =>
  ctxOf(s).db.prepare('SELECT count(*) FROM blocks WHERE content = ? AND id NOT IN (SELECT block_id FROM trash)').pluck().get(content) as number
const has = (s: WorkspaceSession, content: string) => count(s, content) > 0
/** What a row of `content` stands under in the index. */
const placed = (s: WorkspaceSession, content: string) =>
  ctxOf(s).db.prepare('SELECT p.parent_id FROM placements p JOIN blocks b ON b.id = p.block_id WHERE b.content = ?').pluck().all(content) as string[]
/** A write from a window: your gesture on that computer. */
const typeOn = (s: WorkspaceSession, id: string, text: string) => asWindow(1, () => updateBlock(ctxOf(s), id, text, null))
const addOn = (s: WorkspaceSession, text: string, position: string) => asWindow(1, () => createBlock(ctxOf(s), text, null, NOTE, position))
const until = (check: () => boolean, ms = 20_000) => waitUntil(check, ms, 50)
/** `until`, answering false where it would throw: a case names each stage that broke. */
const tryUntil = (check: () => boolean, ms: number) =>
  until(check, ms).then(
    () => true,
    () => false,
  )
const homeIn = (i: 0 | 1) => readFileSync(join(dirs[i], 'home.org'), 'utf8')

async function at(name: string, dir: string): Promise<WorkspaceSession> {
  const s = createWorkspaceSession(join(root, `app-${name}`), 'build-1')
  s.open({ path: join(dir, 'home.org'), dir, status: 'ready' })
  open.push(s)
  await watchArmed(dir)
  return s
}

/** `s` quits. */
async function closed(s: WorkspaceSession): Promise<void> {
  open.splice(open.indexOf(s), 1)
  s.close()
  await sleep(500)
}

/** Both computers open and in step, the first having typed; with `aWrites` false the second typed last, so it writes the files. The first's log of the day, in its own copy. */
async function twoComputers(aWrites: boolean): Promise<{ a: WorkspaceSession; b: WorkspaceSession; log: string }> {
  sync.step()
  const a = await at('a', dirs[0])
  const devices = join(dirs[0], '.aleph', 'devices')
  const first = present(readdirSync(devices)[0])
  sync.step()
  sync.start()
  const b = await at('b', dirs[1])
  typeOn(a, NOTE, 'Typed on the first')
  await until(() => a.writesFiles() && !b.writesFiles())
  await until(() => homeIn(1).includes('Typed on the first') && has(b, 'Typed on the first'))
  if (!aWrites) {
    typeOn(b, OTHER, 'Typed on the second')
    await until(() => b.writesFiles() && !a.writesFiles())
    await until(() => homeIn(0).includes('Typed on the second') && has(a, 'Typed on the second'))
  }
  const logs = join(devices, first, 'log')
  const month = present(readdirSync(logs)[0])
  const day = present(readdirSync(join(logs, month)).find((f) => /^\d{2}\.loro$/u.test(f)))
  return { a, b, log: join(logs, month, day) }
}

/** The client, as the contributor's did: a file made where its placeholder stands becomes a conflict copy, and the server's file comes back. */
function clientSyncs(log: string): void {
  if (!existsSync(log)) return
  renameSync(log, join(dirname(log), `${basename(log, '.loro')} (conflicted copy 2026-12-26 221500).loro`))
  download(log)
  sync.held = () => false
}

describe.each([
  ['the other computer writes the files', false],
  ['this computer writes the files', true],
])("this computer's log of the day kept online only, while %s (#2099)", (_name, aWrites) => {
  it('every row reaches the other computer and stays through a restart of each, and no copy of a log is made', async () => {
    const { a, b, log } = await twoComputers(aWrites)
    const failures: string[] = []
    // The service carries neither the placeholder nor the log's removal to the other computer.
    const own = dirname(log).slice(dirs[0].length + 1)
    sync.held = (path) => path.startsWith(`${dirname(own)}/`) && (path.endsWith(`/${basename(log)}`) || path.endsWith('.nextcloud'))
    evict(log, 'Nextcloud')

    addOn(a, ONE, 'a1')
    // One save, and the write of its log.
    await sleep(2500)
    clientSyncs(log)
    addOn(a, TWO, 'a2')
    const arrived = () => [ONE, TWO].every((text) => placed(b, text).length > 0 && homeIn(1).includes(text))
    if (!(await tryUntil(arrived, 30_000))) failures.push('a row did not reach the other computer')
    if (JSON.stringify([placed(b, ONE), placed(b, TWO)]) !== JSON.stringify([[NOTE], [NOTE]]))
      failures.push('a row is not under its note on the other computer')
    if (existsSync(log)) failures.push('a log made where the placeholder stands')

    // The other computer quits and opens again, and saves as its window's upkeep asks.
    await closed(b)
    const b2 = await at('b', dirs[1])
    ctxOf(b2).requestOrgSync()
    await sleep(12_000)
    if ([a, b2].some((s) => count(s, ONE) !== 1 || count(s, TWO) !== 1)) failures.push('a row is missing after the other computer opened again')

    // This computer quits and opens again, and a third row is typed.
    await closed(a)
    const a2 = await at('a', dirs[0])
    asWindow(1, () => createBlock(ctxOf(a2), THREE, null, NOTE, 'a3'))
    if (!(await tryUntil(() => placed(b2, THREE).length > 0, 30_000))) failures.push('the third row did not reach the other computer')

    // The log comes back.
    if (!existsSync(log)) download(log)
    sync.held = () => false
    await sleep(8000)
    for (const text of [ONE, TWO, THREE]) {
      if (count(a2, text) !== 1 || count(b2, text) !== 1) failures.push(`at the end, not once in each index: ${text}`)
      if (!homeIn(0).includes(text) || !homeIn(1).includes(text)) failures.push(`at the end, not in each copy of the file: ${text}`)
    }
    const copies = readdirSync(dirname(log)).filter((f) => !/^\d{2}\.loro$/u.test(f))
    if (copies.length > 0) failures.push(`a copy of a log: ${copies.join(', ')}`)
    expect(failures).toEqual([])
  }, 400_000)
})
