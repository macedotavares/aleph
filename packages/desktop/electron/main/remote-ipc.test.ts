import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { present, type WorkspaceSettings } from '@aleph/shared'

// The channels of other people's published nodes (docs/plans/n5-remote-nodes.md,
// step 7): off, their argument checks, and the yes list kept in the workspace's
// settings. No instance is reached: the `fetch` is the test's.

const registered = vi.hoisted(() => new Map<string, (event: unknown, ...args: unknown[]) => unknown>())
vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, fn: (event: unknown, ...args: unknown[]) => unknown) => registered.set(channel, fn), on: () => {} },
  BrowserWindow: { getAllWindows: () => [] },
}))

import { LIST, READING_LIST, withWorkspace } from '../../test-support/reading-list'
import { setAppPage } from './app-page'
import { DEV_NAME, RELEASE_NAME, SERVER_NAME } from './channel'
import { startRemote, stopRemote, type RemoteStart } from './remote-ipc'
import { workspaceSettings } from './workspace-settings'

const PAGE = 'file:///Applications/Aleph.app/Contents/Resources/app.asar/out/renderer/index.html'
const own = { senderFrame: { url: PAGE, parent: null }, sender: { id: 7 } }
const REFERENCE = { domain: 'pub.alephweb.org', author: 'ab'.repeat(32), id: LIST }

/** Each channel with arguments its check refuses. */
const MALFORMED: Record<string, unknown[][]> = {
  'remote:state': [['x']],
  'remote:resolve': [[], [7], ['a'.repeat(3000)]],
  'remote:head': [[{ ...REFERENCE, author: 'ana' }], [null]],
  'remote:check': [[{ ...REFERENCE, author: 'ana' }], [null]],
  'remote:under': [
    [REFERENCE, 'a b', 0],
    [REFERENCE, LIST, -1],
    [{ ...REFERENCE, domain: 'https://pub.alephweb.org' }, LIST, 0],
  ],
  'remote:allow': [['https://pub.alephweb.org', true], ['pub.alephweb.org', 'yes'], []],
}

const roots: string[] = []

beforeEach(() => {
  setAppPage(PAGE)
  registered.clear()
})

afterEach(async () => {
  await stopRemote()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

const call = (channel: string, ...args: unknown[]): Promise<unknown> => Promise.resolve(present(registered.get(channel))(own, ...args))

function start(more: Partial<RemoteStart> = {}): void {
  startRemote({
    dataDir: '/nowhere',
    appName: SERVER_NAME,
    env: {},
    fetch: () => Promise.reject(new TypeError('no network in this test')),
    getCtx: () => null,
    workspaceFolder: () => null,
    windows: () => [],
    ...more,
  })
}

describe('reading off', () => {
  const OFF_RUNS: Array<[string, Record<string, string>]> = [
    [RELEASE_NAME, {}],
    [RELEASE_NAME, { ALEPH_IDENTITY: '1' }],
    [DEV_NAME, {}],
  ]

  for (const [appName, env] of OFF_RUNS) {
    it(`${appName} with ${JSON.stringify(env)}: only the state's channel is there, and it says reading is off`, async () => {
      start({ appName, env })
      expect([...registered.keys()]).toEqual(['remote:state'])
      expect(await call('remote:state')).toEqual({ on: false, instances: {} })
    })
  }

  it('is on in the dev channel with identity turned on', () => {
    start({ appName: DEV_NAME, env: { ALEPH_IDENTITY: '1' } })
    expect([...registered.keys()].sort()).toEqual(Object.keys(MALFORMED).sort())
  })
})

describe('a malformed argument', () => {
  it('is refused on every channel before the workspace is asked for', () => {
    const getCtx = vi.fn(() => null)
    start({ getCtx })
    for (const [channel, attempts] of Object.entries(MALFORMED)) {
      for (const args of attempts) expect(() => present(registered.get(channel))(own, ...args), `${channel} ${JSON.stringify(args)}`).toThrow(/InvalidInput/)
    }
    expect(Object.keys(MALFORMED).sort()).toEqual([...registered.keys()].sort())
    expect(getCtx).not.toHaveBeenCalled()
  })
})

describe('with no workspace open', () => {
  it('answers that nothing can be read, and asks nothing', async () => {
    const fetch = vi.fn(() => Promise.reject(new TypeError('no network in this test')))
    start({ fetch })
    expect(await call('remote:state')).toEqual({ on: true, instances: {} })
    expect(await call('remote:head', REFERENCE)).toMatchObject({ reference: REFERENCE, state: 'unreachable', row: null })
    expect(await call('remote:check', REFERENCE)).toMatchObject({ outcome: 'failed', head: { reference: REFERENCE, state: 'unreachable' } })
    expect(await call('remote:under', REFERENCE, LIST, 0)).toEqual({ fields: [], rows: [], total: 0, over: 'none' })
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('the yes list', () => {
  it('keeps an instance’s answer in the workspace’s settings, tells every window, and asks nothing of an instance switched off', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'aleph-remote-ipc-'))
    roots.push(folder)
    const send = vi.fn<(channel: string, ...args: unknown[]) => void>()
    const fetch = vi.fn(() => Promise.reject(new TypeError('no network in this test')))
    await withWorkspace(READING_LIST, async (ctx) => {
      start({ getCtx: () => ctx, workspaceFolder: () => folder, windows: () => [{ webContents: { send } }], fetch })

      expect(await call('remote:allow', 'pub.alephweb.org', false)).toEqual({ on: true, instances: { 'pub.alephweb.org': false } })
      expect(workspaceSettings(folder).previews.instances).toEqual({ 'pub.alephweb.org': false })
      const told = send.mock.calls.find(([channel]) => channel === 'aleph:workspace-settings-changed')?.[1] as WorkspaceSettings | undefined
      expect(told?.previews.instances).toEqual({ 'pub.alephweb.org': false })
      expect(await call('remote:state')).toEqual({ on: true, instances: { 'pub.alephweb.org': false } })
      expect(await call('remote:head', REFERENCE)).toMatchObject({ state: 'not-allowed' })
      expect(await call('remote:check', REFERENCE)).toMatchObject({ outcome: 'failed', head: { state: 'not-allowed' } })
      expect(fetch).not.toHaveBeenCalled()
      await stopRemote()
    })
  })
})
