import { rmSync } from 'node:fs'
import { format } from 'node:util'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { present } from '@aleph/shared'

// The channels of docs/plans/n4-publish.md, 4.11: off, their argument checks
// and one publish at a time. No instance is reached: the `fetch` is the test's.

const registered = vi.hoisted(() => new Map<string, (event: unknown, ...args: unknown[]) => unknown>())
vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, fn: (event: unknown, ...args: unknown[]) => unknown) => registered.set(channel, fn), on: () => {} },
  BrowserWindow: { getAllWindows: () => [] },
}))

import { LIST, READING_LIST, withWorkspace } from '../../test-support/reading-list'
import { setAppPage } from './app-page'
import { DEV_NAME, RELEASE_NAME, SERVER_NAME } from './channel'
import { setUp, sharedWorld } from './identity/test-support'
import { PublishedService } from './published/service'
import { PUBLISHED_CHANGED_CHANNEL, startPublished, stopPublished, type PublishedStart } from './published-ipc'

const PAGE = 'file:///Applications/Aleph.app/Contents/Resources/app.asar/out/renderer/index.html'
const own = { senderFrame: { url: PAGE, parent: null }, sender: { id: 7 } }
const DEVICE = 'ab'.repeat(32)
const CHOICE = { changed: 'publish-mine', elsewhere: 'leave' }

/** Each channel but `published:state`, with arguments its check accepts. */
const ARGUMENTS: Record<string, unknown[]> = {
  'published:look': ['https://Pub.alephweb.org/@ana'],
  'published:claim': ['pub.alephweb.org', 'ana'],
  'published:operator-claim': ['example.org', 'ab'.repeat(16)],
  'published:operator-order': ['example.org', { do: 'list', list: 'handles', subject: DEVICE }],
  'published:plan': [LIST],
  'published:send': [LIST],
  'published:unpublish-plan': [LIST],
  'published:unpublish': [LIST],
  'published:keep': [LIST],
  'published:cancel': [],
  'published:list': [0, 20],
  'published:resign-plan': [DEVICE],
  'published:resign': [DEVICE, CHOICE, false],
}

/** Each channel with arguments its check refuses. */
const MALFORMED: Record<string, unknown[][]> = {
  'published:state': [['x']],
  'published:look': [[], [7], ['a'.repeat(3000)]],
  'published:claim': [['https://pub.alephweb.org', 'ana'], ['pub.alephweb.org', 'An'], ['pub.alephweb.org']],
  'published:operator-claim': [['example.org'], ['example.org', 'ab'], [7, 'ab'.repeat(16)]],
  'published:operator-order': [['example.org'], ['example.org', { do: 'sell' }], ['https://example.org', { do: 'read' }]],
  'published:plan': [[], ['..'], ['a b'], [7]],
  'published:send': [['.'], [null], [LIST, 'quietly']],
  'published:unpublish-plan': [['']],
  'published:unpublish': [[{}]],
  'published:keep': [[]],
  'published:cancel': [['now']],
  'published:list': [
    [-1, 20],
    [0, 0],
    [0.5, 20],
    ['0', '20'],
    [0, 100_000],
  ],
  'published:resign-plan': [['abc']],
  'published:resign': [
    ['abc', CHOICE, false],
    [DEVICE, { changed: 'keep', elsewhere: 'leave' }, false],
    [DEVICE, null, false],
    [DEVICE, CHOICE, 'yes'],
  ],
}

const roots: string[] = []

beforeEach(() => {
  setAppPage(PAGE)
  registered.clear()
})

afterEach(() => {
  stopPublished()
  vi.restoreAllMocks()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

const call = (channel: string, ...args: unknown[]): Promise<unknown> => Promise.resolve(present(registered.get(channel))(own, ...args))

function start(more: Partial<PublishedStart> = {}): void {
  startPublished({
    dataDir: '/nowhere',
    appName: SERVER_NAME,
    env: {},
    fetch: () => Promise.reject(new TypeError('no network in this test')),
    getCtx: () => null,
    identity: Promise.resolve(null),
    windows: () => [],
    ...more,
  })
}

describe('publishing off', () => {
  const OFF_RUNS: Array<[string, Record<string, string>]> = [
    [RELEASE_NAME, {}],
    [RELEASE_NAME, { ALEPH_IDENTITY: '1' }],
    [DEV_NAME, {}],
  ]

  for (const [appName, env] of OFF_RUNS) {
    it(`${appName} with ${JSON.stringify(env)}: every channel answers off, and the view says so`, async () => {
      start({ appName, env })
      expect(await call('published:state')).toMatchObject({ on: false, accounts: [], changed: [], left: 0 })
      for (const [channel, args] of Object.entries(ARGUMENTS)) expect(await call(channel, ...args)).toEqual({ ok: false, reason: 'off' })
      expect([...registered.keys()].sort()).toEqual(['published:state', ...Object.keys(ARGUMENTS)].sort())
    })
  }

  it('answers off too where identity could not start', async () => {
    start()
    expect(await call('published:send', LIST)).toEqual({ ok: false, reason: 'off' })
  })
})

describe('a malformed argument', () => {
  it('is refused on every channel before the service is called', async () => {
    const spies = (['state', 'look', 'claim', 'plan', 'send', 'unpublishPlan', 'unpublish', 'keep', 'cancel', 'list', 'resignPlan', 'resign'] as const).map(
      (method) => vi.spyOn(PublishedService.prototype, method),
    )
    start()
    for (const [channel, attempts] of Object.entries(MALFORMED)) {
      for (const args of attempts) expect(() => present(registered.get(channel))(own, ...args), `${channel} ${JSON.stringify(args)}`).toThrow(/InvalidInput/)
    }
    expect(Object.keys(MALFORMED).sort()).toEqual([...registered.keys()].sort())
    for (const spy of spies) expect(spy).not.toHaveBeenCalled()
  })
})

describe('one publish at a time', () => {
  it('a second send, unpublish or signing again answers busy, and a cancel and the view wait for nothing', async () => {
    const computer = sharedWorld(roots, Date.now).computer('ana-desk')
    await setUp(computer)
    let release: () => void = () => undefined
    const held = new Promise<void>((resolve) => (release = resolve))
    let asked = 0
    const send = vi.fn()
    await withWorkspace(READING_LIST, async (ctx) => {
      start({
        dataDir: computer.dir.replace(/\/identity$/, ''),
        getCtx: () => ctx,
        identity: Promise.resolve(computer.service),
        windows: () => [{ webContents: { id: 7, send } }],
        fetch: async () => {
          asked += 1
          await held
          throw new TypeError('fetch failed')
        },
      })
      const first = call('published:send', LIST)
      await vi.waitFor(() => {
        expect(asked).toBeGreaterThan(0)
      })
      expect(await call('published:send', LIST)).toEqual({ ok: false, reason: 'busy' })
      expect(await call('published:unpublish', LIST)).toEqual({ ok: false, reason: 'busy' })
      expect(await call('published:resign', DEVICE, CHOICE, false)).toEqual({ ok: false, reason: 'busy' })
      expect(await call('published:state')).toMatchObject({ on: true, defaultInstance: 'pub.alephweb.org' })
      expect(await call('published:cancel')).toEqual({ ok: true, value: null })
      release()
      expect(await first).toMatchObject({ ok: false, reason: 'unreachable' })
      expect(await call('published:send', LIST)).toMatchObject({ reason: 'unreachable' })
      // Each call that ends tells every window to ask for the view again, with no payload.
      expect(send).toHaveBeenCalledWith(PUBLISHED_CHANGED_CHANNEL)
      stopPublished()
    })
  })

  it('answers an unexpected failure with a reason, and logs its name alone', async () => {
    const logged: string[] = []
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => logged.push(format(...args)))
    const computer = sharedWorld(roots, Date.now).computer('ana-desk')
    start({
      identity: Promise.resolve(computer.service),
      getCtx: () => {
        throw new TypeError('the title of a private node')
      },
    })
    expect(await call('published:plan', LIST)).toEqual({ ok: false, reason: 'internal' })
    expect(logged.join('\n')).toContain('TypeError')
    expect(logged.join('\n')).not.toContain('private node')
  })
})
