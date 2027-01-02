// The window's two ways to call the registry, and the copy of rows, with another
// person's node among the arguments (`node-calls.ts`): each is answered outside
// the workspace's turn or refused before any handler runs, and a call about the
// reader's own rows goes as it always did.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { present } from '@aleph/shared'
import { WALKS_ROWS, at, indexOf } from '../../../test-support/remote-node.js'
import type { Ctx, WriteLinePort } from '../services/context.js'
import type { NodeReads } from './node-calls.js'

const registered = vi.hoisted(() => new Map<string, (event: unknown, ...args: unknown[]) => unknown>())
vi.mock('electron', () => {
  const ipcMain = {
    handle: (channel: string, fn: () => unknown) => registered.set(channel, fn),
    on: (channel: string, fn: () => unknown) => registered.set(channel, fn),
  }
  return {
    ipcMain,
    BrowserWindow: { getAllWindows: () => [] },
    app: { getPath: () => '', on: () => {} },
    nativeTheme: { on: () => {} },
    dialog: {},
    net: {},
    shell: {},
    systemPreferences: {},
    protocol: {},
    session: {},
    screen: {},
    globalShortcut: {},
    clipboard: {},
    nativeImage: {},
    Menu: {},
    powerMonitor: {},
  }
})

import { setAppPage } from '../app-page.js'
import { openMemoryDatabase } from '../db/index.js'
import { registerIpc, type IpcDeps } from './index.js'

const PAGE = 'file:///Applications/Aleph.app/Contents/Resources/app.asar/out/renderer/index.html'
const event = { senderFrame: { url: PAGE, parent: null }, sender: { id: 7 }, returnValue: undefined as unknown }
const call = (channel: string, ...args: unknown[]): unknown => present(registered.get(channel))(event, ...args)

let theirs: Ctx
let mine: Ctx
/** The calls that took the workspace's turn. */
let turns: number

beforeEach(async () => {
  registered.clear()
  setAppPage(PAGE)
  theirs = await indexOf(WALKS_ROWS)
  turns = 0
  const line: WriteLinePort = {
    busy: false,
    turn: (go) => ((turns += 1), go()),
    long: () => Promise.reject(new Error('no large write here')),
    cancel: () => false,
    finish: () => {},
  }
  mine = { db: openMemoryDatabase(), requestOrgSync: () => {}, line }
  const nodes: NodeReads = { answer: async (_id, _ask, read) => read(theirs), answerNow: (_id, read) => read(theirs), together: (ids) => [[...ids]] }
  const deps: Partial<IpcDeps> = { getCtx: () => mine, remoteNodes: () => nodes }
  registerIpc(deps as IpcDeps)
})

const blocks = (): unknown => mine.db.prepare('SELECT COUNT(*) FROM blocks').pluck().get()

describe('a call from a window', () => {
  it('about another person’s node is answered outside the workspace’s turn, and one about the reader’s takes it', async () => {
    expect(await call('aleph:invoke', 'get_block', { id: at('tide') })).toMatchObject({ value: { content: 'Check the tide' } })
    expect(turns).toBe(0)
    expect(await call('aleph:invoke', 'get_placement_count', { id: 'mine' })).toMatchObject({ value: 0 })
    expect(turns).toBe(1)
  })

  it('that would write one is refused, alone and among others, and nothing is written', async () => {
    const before = blocks()
    const args = { content: `See [[id:${at('coast')}][the coast]]`, blockType: null, parentId: null, position: 'a0' }
    expect(() => call('aleph:invoke', 'create_block', args)).toThrow('read-only')
    const { answers } = (await call('aleph:invoke_many', [
      ['create_block', args],
      ['get_block', { id: at('tide') }],
      ['get_placement_count', { id: 'mine' }],
    ])) as { answers: Array<{ ok: boolean; value?: unknown; error?: string }> }
    expect(answers).toMatchObject([
      { ok: false, error: expect.stringContaining('read-only') as unknown },
      { ok: true, value: { content: 'Check the tide' } },
      { ok: true, value: 0 },
    ])
    expect(() => call('aleph:export_document', at('tide'), 'pdf')).toThrow('read-only')
    expect(blocks()).toBe(before)
  })

  it('that copies rows of theirs gets their words alone', () => {
    call('aleph:copy-rows-sync', { rows: [{ placementId: null, blockId: at('hill'), listed: true }], mode: 'copy' })
    expect(event.returnValue).toMatchObject({ ok: true, value: { payload: null, count: 1 } })
    expect(JSON.stringify(event.returnValue)).not.toContain('remote:')
  })
})
