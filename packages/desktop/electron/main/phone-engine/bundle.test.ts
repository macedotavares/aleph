// The phone's engine bundle (M6, docs/plans/m6-phone-peer.md, step 4),
// built in memory as `pnpm phone:engine` builds it. It holds the boundary:
// no Electron, no file of the Mac's windows, IPC or session, and no Node
// built-in without a port in `ports/`. And it runs where JavaScriptCore runs
// it, in a context with none of Node's globals, against the host's three
// globals as the reference host (`test-support/phone-host.ts`) gives them,
// its values made in that context: it answers `state`, and opens an index
// through the ports that Node's own libraries read as the one they open
// themselves.

import Database from 'better-sqlite3'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import vm from 'node:vm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PORTS_DIR, buildPhoneEngine, leftOutside, type PhoneEngine } from '../../../scripts/phone-engine.js'
import { buildConformance, compare } from '../../../scripts/phone-host-test.js'
import { phoneHost, type PhoneHost, type Realm } from '../../../test-support/phone-host.js'
import { openDatabase } from '../db/index.js'
import { conformance, conformanceImport, type Case, type Run } from './conformance.js'
import * as asyncHooks from './ports/node-async-hooks.js'
import * as buffer from './ports/node-buffer.js'
import * as childProcess from './ports/node-child-process.js'
import * as crypto from './ports/node-crypto.js'
import * as fs from './ports/node-fs.js'
import * as fsPromises from './ports/node-fs-promises.js'
import * as inspector from './ports/node-inspector.js'
import * as nodeModule from './ports/node-module.js'
import * as os from './ports/node-os.js'
import * as path from './ports/node-path.js'
import * as perfHooks from './ports/node-perf-hooks.js'
import * as url from './ports/node-url.js'

/** The Node built-ins the engine may reach: one port each, `ports/node-<name>.ts`, with a `/` or `_` of the name as `-`. */
const PORTED = readdirSync(PORTS_DIR)
  .filter((f) => /^node-.+\.ts$/.test(f) && !f.endsWith('.test.ts'))
  .map((f) => f.slice('node-'.length, -'.ts'.length))
  .sort()

/** Each port's module, by its file's name: a port is added here and as a file. */
const PORTS: Record<string, Record<string, unknown>> = {
  'async-hooks': asyncHooks,
  buffer,
  'child-process': childProcess,
  crypto,
  fs,
  'fs-promises': fsPromises,
  inspector,
  module: nodeModule,
  os,
  path,
  'perf-hooks': perfHooks,
  url,
}

/** The ports whose every call throws, for modules a phone can't run. One is added here by hand, as a decision. */
const THROWING = ['child-process', 'inspector']

/** Folders of the main process whose files never reach the phone: its windows, their IPC and the Mac's session. */
const MAC_ONLY = ['electron/main/ipc/', 'electron/main/session/', 'electron/main/windows/']

let engine: PhoneEngine
let tmp: string

beforeAll(async () => {
  engine = await buildPhoneEngine()
  tmp = mkdtempSync(join(tmpdir(), 'aleph-phone-engine-'))
})

afterAll(() => {
  rmSync(tmp, { recursive: true, force: true })
})

describe('the boundary', () => {
  it('holds no Electron', () => {
    const inputs = Object.entries(engine.metafile.inputs)
    expect(inputs.map(([path]) => path).filter((path) => /(^|\/)node_modules\/(\.pnpm\/[^/]+\/node_modules\/)?electron\//.test(path))).toEqual([])
    const asked = inputs.flatMap(([path, input]) => input.imports.filter((i) => (i.original ?? i.path) === 'electron').map(() => path))
    expect(asked).toEqual([])
  })

  it("holds no file of the Mac's windows, IPC or session", () => {
    expect(Object.keys(engine.metafile.inputs).filter((path) => MAC_ONLY.some((folder) => path.startsWith(folder)))).toEqual([])
  })

  it('leaves no Node built-in outside it: each it reaches is a port', () => {
    expect(leftOutside(engine.metafile)).toEqual([])
  })

  it('reaches every port there is', () => {
    const inputs = new Set(Object.keys(engine.metafile.inputs))
    expect(PORTED.filter((name) => !inputs.has(`electron/main/phone-engine/ports/node-${name}.ts`))).toEqual([])
  })

  it('names, as a decision, the ports whose every call throws', () => {
    expect(Object.keys(PORTS).sort()).toEqual(PORTED)
    const throwing = Object.entries(PORTS).flatMap(([name, port]) => {
      const outcomes = callablesOf(port).map((call) => throwsOffPhone(call))
      return outcomes.length > 0 && outcomes.every((o) => o) ? [name] : []
    })
    expect(throwing.sort()).toEqual(THROWING)
  })
})

describe('in a context with none of Node’s globals', () => {
  let host: PhoneHost
  let ctx: vm.Context

  beforeAll(() => {
    ctx = vm.createContext({})
    host = phoneHost({ folder: join(tmp, 'folder'), data: join(tmp, 'data') }, vm.runInContext('globalThis', ctx) as Realm)
    Object.assign(ctx, { __sqlite: host.__sqlite, __fs: host.__fs, __host: host.__host, __loro: host.__loro })
    // Bare as JavaScriptCore's: the language's own objects and nothing of Node.
    expect(vm.runInContext('[typeof Buffer, typeof process, typeof TextEncoder, typeof setImmediate, typeof require, typeof performance]', ctx)).toEqual(
      Array(6).fill('undefined'),
    )
    vm.runInContext(engine.code, ctx, { filename: 'engine.js' })
  })

  it('answers state: no base, before a folder is opened', () => {
    expect(JSON.parse(vm.runInContext("alephEngine.call('state', '')", ctx) as string)).toEqual({
      version: 1,
      phase: 'no-base',
      blocks: 0,
      heardAt: null,
      more: false,
    })
  })

  it('throws for a call it does not have', () => {
    expect(() => vm.runInContext("alephEngine.call('page', '{}')", ctx) as unknown).toThrow('the engine has no call "page"')
  })

  it('runs work put off to a later turn once a call ends, and logs through the host', () => {
    vm.runInContext("setImmediate(() => { globalThis.turned = true; console.error('turned', process.platform) })", ctx)
    expect(vm.runInContext('globalThis.turned', ctx)).toBeUndefined()
    vm.runInContext("alephEngine.call('state', '')", ctx)
    expect(vm.runInContext('globalThis.turned', ctx)).toBe(true)
    expect(host.logged).toContain('error: turned ios')
  })

  it('opens the index through the ports as Node’s libraries open it', () => {
    ctx['dir'] = join(tmp, 'data', 'index')
    vm.runInContext('__reachable.openDatabase(dir).close()', ctx)
    const mac = openDatabase(join(tmp, 'mac'))
    const phone = new Database(join(tmp, 'data', 'index', 'index.db'), { readonly: true })
    try {
      expect(described(phone)).toEqual(described(mac))
      expect(phone.pragma('journal_mode', { simple: true })).toBe('wal')
    } finally {
      phone.close()
      mac.close()
    }
    expect(host.logged.filter((l) => l.startsWith('error:') && !l.includes('turned'))).toEqual([])
  })
})

// The Loro port (`ports/loro.ts`) on the reference host's `__loro`, which is loro-crdt: the
// conformance gives the answers loro-crdt gives in Node. `pnpm phone:host-test` runs it on the phone's host.
describe('the Loro port, on loro-crdt', () => {
  it('answers each call of the conformance as loro-crdt does, and reads the bytes Node exports', async () => {
    const ctx = vm.createContext({})
    const host = phoneHost({ folder: join(tmp, 'loro-folder'), data: join(tmp, 'loro-data') }, vm.runInContext('globalThis', ctx) as Realm)
    Object.assign(ctx, { __sqlite: host.__sqlite, __fs: host.__fs, __host: host.__host, __loro: host.__loro })
    vm.runInContext(await buildConformance(tmp), ctx, { filename: 'conformance.js' })
    const call = (name: string, json: string): unknown =>
      JSON.parse(vm.runInContext(`alephEngine.call(${JSON.stringify(name)}, ${JSON.stringify(json)})`, ctx) as string)
    const node: Run = conformance()
    const phone = call('conformance', '') as Run
    expect(compare(node.cases, phone.cases).first).toBeNull()
    expect(compare(conformanceImport(phone.blobs), call('import', JSON.stringify(node.blobs)) as Case[]).first).toBeNull()
    expect(phone.cases.length).toBeGreaterThan(100)
  })
})

/** Every function a port exports, its objects' methods among them, as a call with no arguments: a class is constructed. */
function callablesOf(port: Record<string, unknown>): Array<() => unknown> {
  const out: Array<() => unknown> = []
  for (const value of Object.values(port)) {
    if (typeof value === 'function') {
      const fn = value as (...a: unknown[]) => unknown
      out.push(/^class\b/.test(Function.prototype.toString.call(fn)) ? () => Reflect.construct(fn, []) as unknown : () => fn())
    } else if (typeof value === 'object' && value !== null)
      for (const member of Object.values(value)) if (typeof member === 'function') out.push(() => (member as () => unknown).call(value))
  }
  return out
}

/** Whether a call throws the port's error for a call the phone can't make. */
function throwsOffPhone(call: () => unknown): boolean {
  try {
    const out = call()
    // A promised call that fails rejects: it counts as working here, and its rejection is let go.
    if (out instanceof Promise) out.catch(() => undefined)
    return false
  } catch (err) {
    return err instanceof Error && err.message.startsWith('not on the phone: ')
  }
}

/** What an index holds, as two can be compared: its schema, its version, and each table's rows counted. */
function described(db: Database.Database): unknown {
  const schema = db.prepare("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").all() as Array<{
    type: string
    name: string
  }>
  const counts = Object.fromEntries(schema.filter((s) => s.type === 'table').map((s) => [s.name, db.prepare(`SELECT count(*) FROM "${s.name}"`).pluck().get()]))
  return { schema, counts, version: db.pragma('user_version', { simple: true }) }
}
