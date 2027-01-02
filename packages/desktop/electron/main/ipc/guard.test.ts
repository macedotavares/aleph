// Every channel answers Aleph's page alone (S1, ./guard.ts).

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const registered = vi.hoisted(() => ({
  invoke: new Map<string, (event: unknown, ...args: unknown[]) => unknown>(),
  message: new Map<string, (event: unknown, ...args: unknown[]) => void>(),
}))
vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, fn: (event: unknown, ...args: unknown[]) => unknown) => registered.invoke.set(channel, fn),
    on: (channel: string, fn: (event: unknown, ...args: unknown[]) => void) => registered.message.set(channel, fn),
  },
}))

import { setAppPage } from '../app-page.js'
import { handleFromApp, onFromApp } from './guard.js'
import { present } from '@aleph/shared'

const PAGE = 'file:///Applications/Aleph.app/Contents/Resources/app.asar/out/renderer/index.html'
const own = { senderFrame: { url: `${PAGE}#capture`, parent: null } }
const web = { senderFrame: { url: 'https://example.com/', parent: null } }
const inner = { senderFrame: { url: PAGE, parent: {} } }
const gone = { senderFrame: null }

beforeEach(() => {
  setAppPage(PAGE)
  registered.invoke.clear()
  registered.message.clear()
})

describe('handleFromApp', () => {
  it("runs the handler for Aleph's page, and refuses any other frame before it runs", () => {
    const ran: unknown[] = []
    handleFromApp('aleph:test', (_event, x) => {
      ran.push(x)
      return 'answer'
    })
    const call = present(registered.invoke.get('aleph:test'))
    expect(call(own, 1)).toBe('answer')
    for (const event of [web, inner, gone]) expect(() => call(event, 2)).toThrow(/aleph:test answers Aleph's own page alone/)
    expect(ran).toEqual([1])
  })
})

function refuseMissing(): never {
  throw new Error('The channel was not registered')
}

describe('handleFromApp and a channel that takes a folder, a path or an address', () => {
  it('refuses a bad argument before the handler runs, and passes a good one', () => {
    const ran: unknown[] = []
    handleFromApp('aleph:open_workspace_dir', (_event, dir) => ran.push(dir))
    const call = registered.invoke.get('aleph:open_workspace_dir') ?? refuseMissing()
    expect(() => call(own, 'relative/notes')).toThrow(/InvalidInput: .*full path/)
    expect(() => call(own, '/notes\0')).toThrow(/InvalidInput/)
    expect(ran).toEqual([])
    call(own, '/Users/ana/notes')
    expect(ran).toEqual(['/Users/ana/notes'])
  })
})

describe('onFromApp', () => {
  it('answers a refused synchronous call with null, and runs nothing', () => {
    const ran: unknown[] = []
    onFromApp('aleph:test-sync', (event, x) => {
      ran.push(x)
      ;(event as { returnValue: unknown }).returnValue = 'answer'
    })
    const call = present(registered.message.get('aleph:test-sync'))
    const ok = { ...own, returnValue: undefined as unknown }
    call(ok, 1)
    expect(ok.returnValue).toBe('answer')
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const refused = { ...web, returnValue: undefined as unknown }
    call(refused, 2)
    expect(refused.returnValue).toBeNull()
    expect(ran).toEqual([1])
    error.mockRestore()
  })
})

describe('a call that names another person’s node (docs/plans/network-2-links.md, section 8)', () => {
  const theirs = `remote:pub.example/${'a'.repeat(64)}/walks`

  it('is refused by every channel but the four that decide for themselves, one added later included', () => {
    const ran: string[] = []
    for (const channel of ['aleph:export_document', 'aleph:added_later', 'aleph:invoke', 'aleph:invoke_many', 'aleph:change_miss'])
      handleFromApp(channel, () => ran.push(channel))
    const call = (channel: string, ...args: unknown[]) => present(registered.invoke.get(channel))(own, ...args)
    expect(() => call('aleph:export_document', theirs, 'pdf')).toThrow(/read-only/)
    expect(() => call('aleph:added_later', { deep: [{ under: [theirs] }] })).toThrow(/read-only/)
    expect(ran).toEqual([])
    call('aleph:invoke', 'get_block', { id: theirs })
    call('aleph:invoke_many', [['get_block', { id: theirs }]])
    call('aleph:change_miss', theirs)
    call('aleph:export_document', 'mine', 'pdf')
    expect(ran).toEqual(['aleph:invoke', 'aleph:invoke_many', 'aleph:change_miss', 'aleph:export_document'])
  })

  it('is answered with null when it is synchronous', () => {
    const ran: unknown[] = []
    onFromApp('aleph:added_later', () => ran.push(1))
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const event = { ...own, returnValue: undefined as unknown }
    present(registered.message.get('aleph:added_later'))(event, { id: theirs })
    expect(event.returnValue).toBeNull()
    expect(ran).toEqual([])
    error.mockRestore()
  })
})

describe('the registrations', () => {
  it('go through the guard alone: no file in the main process calls ipcMain.handle or ipcMain.on past it', () => {
    const root = fileURLToPath(new URL('..', import.meta.url))
    // The guard itself, and the audit, which counts the calls by wrapping
    // ipcMain's two methods.
    const allowed = new Set([join(root, 'ipc', 'guard.ts'), join(root, 'audit.ts')])
    const found: string[] = []
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const file = join(dir, name)
        if (statSync(file).isDirectory()) walk(file)
        else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !allowed.has(file)) {
          if (/ipcMain\s*\.\s*(handle|handleOnce|on|once|addListener)\s*\(/.test(readFileSync(file, 'utf8'))) found.push(file.slice(root.length))
        }
      }
    }
    walk(root)
    expect(found).toEqual([])
  })
})
