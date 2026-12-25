// The phone's ports against the libraries they stand in for (M6,
// docs/plans/m6-phone-peer.md, step 4): each one, given the same input as
// Node's own module or better-sqlite3, gives the same answer. The ports that
// call the host run against the reference host, `test-support/phone-host.ts`,
// which answers as the Swift host does (`ports/host-interface.ts`).

import Sqlite from 'better-sqlite3'
import * as nodeCrypto from 'node:crypto'
import * as nodeFs from 'node:fs'
import { tmpdir } from 'node:os'
import * as nodePath from 'node:path'
import * as nodeUrl from 'node:url'
import { isUtf8 as nodeIsUtf8 } from 'node:buffer'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { HostGlobals } from './ports/host-interface.js'
import { phoneHost } from '../../../test-support/phone-host.js'
import PhoneDatabase from './ports/sqlite.js'
import { AsyncLocalStorage } from './ports/node-async-hooks.js'
import { Buffer as PhoneBuffer, isUtf8 } from './ports/node-buffer.js'
import { createHash, randomUUID, webcrypto } from './ports/node-crypto.js'
import * as fs from './ports/node-fs.js'
import * as fsPromises from './ports/node-fs-promises.js'
import { basename, dirname, join } from './ports/node-path.js'
import { fileURLToPath } from './ports/node-url.js'
import { decodeUtf8, encodeUtf8 } from './ports/utf8.js'

/** A value with each run of bytes as an array of numbers, so a Node Buffer and the port's compare by their bytes. */
function plain(value: unknown): unknown {
  if (value instanceof Uint8Array) return [...value]
  if (Array.isArray(value)) return value.map(plain)
  if (typeof value === 'object' && value !== null) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]))
  return value
}

/** Bytes made up from a seed, the same each run. */
function madeBytes(seed: number, n: number): Uint8Array {
  const out = new Uint8Array(n)
  let x = seed
  for (let i = 0; i < n; i++) {
    x = (x * 1103515245 + 12345) & 0x7fffffff
    out[i] = x & 0xff
  }
  return out
}

const root = nodeFs.mkdtempSync(nodePath.join(tmpdir(), 'aleph-phone-ports-'))
const folder = nodePath.join(root, 'folder')
const data = nodePath.join(root, 'data')
const g = globalThis as Partial<HostGlobals>

beforeAll(() => {
  const host = phoneHost({ folder, data })
  g.__sqlite = host.__sqlite
  g.__fs = host.__fs
  g.__host = host.__host
})

afterAll(() => {
  delete g.__sqlite
  delete g.__fs
  delete g.__host
  nodeFs.rmSync(root, { recursive: true, force: true })
})

const TEXTS = ['', 'plain', 'café au lait', 'ünïcödé ✓ 漢字', 'a 🦊 fox and 👩‍👩‍👧', 'lone \ud800 high', 'lone \udc00 low', 'x'.repeat(10_000) + '🌱']

describe('text', () => {
  it('encodes and decodes UTF-8 as Node does', () => {
    for (const text of TEXTS) {
      expect(encodeUtf8(text)).toEqual(new TextEncoder().encode(text))
      expect(decodeUtf8(encodeUtf8(text))).toBe(new TextDecoder().decode(new TextEncoder().encode(text)))
    }
  })

  it('reads bytes that are not UTF-8 as Node does, and tells them apart', () => {
    for (let seed = 1; seed < 200; seed++) {
      const bytes = madeBytes(seed, seed % 40)
      expect(decodeUtf8(bytes)).toBe(new TextDecoder().decode(bytes))
      expect(isUtf8(bytes)).toBe(nodeIsUtf8(bytes))
      const fatal = (() => {
        try {
          return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
        } catch {
          // why: the answer compared is that it throws.
          return 'threw'
        }
      })()
      const mine = (() => {
        try {
          return decodeUtf8(bytes, true)
        } catch {
          // why: the answer compared is that it throws.
          return 'threw'
        }
      })()
      expect(mine).toBe(fatal)
    }
  })
})

describe('Buffer', () => {
  it('reads and writes text in each encoding as Node does', () => {
    for (const encoding of ['utf8', 'hex', 'base64', 'base64url', 'latin1', 'ascii'] as const) {
      for (let seed = 1; seed < 30; seed++) {
        const bytes = madeBytes(seed, seed)
        const text = Buffer.from(bytes).toString(encoding)
        expect(PhoneBuffer.from(bytes).toString(encoding)).toBe(text)
        expect([...PhoneBuffer.from(text, encoding)]).toEqual([...Buffer.from(text, encoding)])
      }
    }
    expect([...PhoneBuffer.from('a1e9d3c4b5f6zz', 'hex')]).toEqual([...Buffer.from('a1e9d3c4b5f6zz', 'hex')])
    expect(PhoneBuffer.byteLength('café', 'utf8')).toBe(Buffer.byteLength('café', 'utf8'))
  })

  it('joins, compares, slices as views, and reads and writes integers as Node does', () => {
    const a = PhoneBuffer.from('ALG2', 'ascii')
    const joined = PhoneBuffer.concat([a, PhoneBuffer.alloc(12)])
    expect(joined.length).toBe(16)
    expect(joined.writeUInt32LE(0xdeadbeef, 4)).toBe(8)
    expect(joined.writeBigUInt64LE(123456789012345678n, 8)).toBe(16)
    const node = Buffer.from(joined)
    expect(joined.readUInt32LE(4)).toBe(node.readUInt32LE(4))
    expect(joined.readBigUInt64LE(8)).toBe(node.readBigUInt64LE(8))
    expect(joined.readBigUInt64BE(8)).toBe(node.readBigUInt64BE(8))
    expect(joined.subarray(0, 4).equals(a)).toBe(true)
    expect(joined.subarray(0, 4).toString('ascii')).toBe('ALG2')
    const view = joined.slice(0, 1)
    view[0] = 0x5a
    expect(joined[0]).toBe(0x5a)
    expect(PhoneBuffer.isBuffer(joined.subarray(1))).toBe(true)
  })
})

describe('crypto', () => {
  it('hashes with SHA-1 and SHA-256 through the host as Node does, fed whole or in parts', () => {
    for (const algorithm of ['sha1', 'sha256']) {
      for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 128, 1000, 4097]) {
        const bytes = madeBytes(n + 7, n)
        const parts = createHash(algorithm)
        const [q, h] = [n >> 2, n >> 1]
        for (const [from, to] of [
          [0, q],
          [q, h],
          [h, n],
        ] as const)
          parts.update(bytes.subarray(from, to))
        const theirs = nodeCrypto.createHash(algorithm).update(bytes)
        expect(parts.digest('hex')).toBe(theirs.copy().digest('hex'))
        expect(createHash(algorithm).update(bytes).digest('base64')).toBe(theirs.digest('base64'))
      }
      for (const text of TEXTS)
        expect(createHash(algorithm).update(text, 'utf8').digest('hex')).toBe(nodeCrypto.createHash(algorithm).update(text, 'utf8').digest('hex'))
    }
  })

  it('gives a digest as bytes, as `fieldRowId` reads it, and through webcrypto', async () => {
    const mine = createHash('sha1').update('a/b').digest()
    expect(mine.subarray(0, 16).toString('hex')).toBe(nodeCrypto.createHash('sha1').update('a/b').digest().subarray(0, 16).toString('hex'))
    const subtle = new Uint8Array(await webcrypto.subtle.digest('SHA-1', new TextEncoder().encode('a/b')))
    expect(Buffer.from(subtle).toString('hex')).toBe(nodeCrypto.createHash('sha1').update('a/b').digest('hex'))
  })

  it('refuses a hash read twice, an algorithm the host lacks, and data that is not bytes', () => {
    const once = createHash('sha256').update('a')
    once.digest()
    expect(() => once.digest()).toThrow(expect.objectContaining({ code: 'ERR_CRYPTO_HASH_FINALIZED' }))
    expect(() => once.update('b')).toThrow('Digest already called')
    expect(() => createHash('md5')).toThrow("not on the phone: crypto.createHash('md5')")
    const host = g.__host
    expect(() => host?.digest('md5' as 'sha1', new Uint8Array(1))).toThrow(new RangeError("digest's algorithm must be sha1 or sha256"))
    // Text where bytes go, as JavaScript can call it and the type can't.
    expect(() => {
      Reflect.apply(host?.digest ?? (() => undefined), host, ['sha1', 'text'])
    }).toThrow(new TypeError("digest's data must be bytes"))
    expect([...(host?.digest('sha1', new Uint8Array([97, 98, 99]).buffer) ?? [])]).toEqual([...nodeCrypto.createHash('sha1').update('abc').digest()])
  })

  it('makes version 4 UUIDs', () => {
    const ids = new Set(Array.from({ length: 50 }, () => randomUUID()))
    expect(ids.size).toBe(50)
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })
})

describe('path and url', () => {
  const PATHS = ['', '/', '//', 'a', '/a', 'a/', '/a/b/', '/a//b', 'a/../..', '/a/../..', './a', '../a/./b/', '/x/y.org', '/x/.y.org.icloud', 'a/b/c.loro']

  it('joins and splits paths as Node does', () => {
    for (const p of PATHS) {
      expect(dirname(p)).toBe(nodePath.dirname(p))
      expect(basename(p)).toBe(nodePath.basename(p))
      expect(basename(p, '.org')).toBe(nodePath.basename(p, '.org'))
      for (const q of PATHS) expect(join(p, q)).toBe(nodePath.join(p, q))
    }
    expect(join()).toBe(nodePath.join())
  })

  it("reads a file URL's path as Node does", () => {
    for (const u of ['file:///aleph/phone-engine/engine.js', 'file:///a%20b/c%C3%A9.js', 'file://localhost/x/y'])
      expect(fileURLToPath(u)).toBe(nodeUrl.fileURLToPath(u))
    expect(() => fileURLToPath('https://example.com/a')).toThrow(TypeError)
  })
})

describe('async_hooks', () => {
  it('holds a store while a function runs, and puts back the one before', () => {
    const store = new AsyncLocalStorage<string>()
    expect(store.run('outer', () => [store.getStore(), store.run('inner', () => store.getStore()), store.getStore()])).toEqual(['outer', 'inner', 'outer'])
    expect(store.getStore()).toBeUndefined()
  })
})

describe('against the host', () => {
  /** What the script asks of a database: better-sqlite3's and the port's both give it. */
  interface ScriptStatement {
    run(...params: unknown[]): unknown
    get(...params: unknown[]): unknown
    all(...params: unknown[]): unknown[]
    iterate(...params: unknown[]): Iterable<unknown>
    pluck(toggle?: boolean): ScriptStatement
    raw(toggle?: boolean): ScriptStatement
  }
  type Step<A extends unknown[]> = (...args: A) => boolean
  interface ScriptDatabase {
    readonly inTransaction: boolean
    exec(sql: string): unknown
    prepare(sql: string): ScriptStatement
    pragma(source: string, options?: { simple?: boolean }): unknown
    function(name: string, options: { deterministic?: boolean }, fn: (...args: never[]) => unknown): unknown
    function(name: string, fn: (...args: never[]) => unknown): unknown
    transaction(fn: Step<[string, boolean]>): Step<[string, boolean]> & { immediate: Step<[string, boolean]> }
    transaction(fn: () => unknown): () => unknown
  }

  /** The same script on better-sqlite3 and on the port, each step's answer kept. */
  function script(db: ScriptDatabase): unknown[] {
    const seen: unknown[] = []
    const calls: string[] = []
    db.function('shout', { deterministic: true }, (text: unknown) => {
      calls.push(String(text))
      return typeof text === 'string' ? text.toUpperCase() : null
    })
    db.function('fails', () => {
      throw new Error('the function failed')
    })
    db.exec('CREATE TABLE rows (id INTEGER PRIMARY KEY, name TEXT, loud TEXT, data BLOB, n REAL); CREATE TABLE log (what TEXT)')
    db.exec(
      'CREATE TRIGGER rows_in AFTER INSERT ON rows BEGIN INSERT INTO log VALUES (shout(NEW.name)); UPDATE rows SET loud = shout(NEW.name) WHERE id = NEW.id; END',
    )
    const insert = db.prepare('INSERT INTO rows (name, data, n) VALUES (?, ?, ?)')
    seen.push(insert.run('ada', Buffer.from([1, 2, 3]), 1.5))
    seen.push(insert.run(['bo', null, 7]))
    seen.push(db.prepare('INSERT INTO rows (name, n) VALUES (@name, :n)').run({ name: 'cy', n: 2n, extra: 'ignored' }))
    seen.push(db.prepare('SELECT * FROM rows ORDER BY id').all())
    seen.push(db.prepare('SELECT name FROM rows WHERE id = ?').pluck().get(2))
    seen.push(db.prepare('SELECT id, name FROM rows WHERE id > ?').raw().all(0))
    seen.push(db.prepare('SELECT name FROM rows WHERE id = ?').get(99))
    seen.push([...db.prepare('SELECT id FROM rows').pluck().iterate()])
    const early = db.prepare('SELECT id FROM rows ORDER BY id').pluck()
    for (const id of early.iterate()) {
      seen.push(id)
      break
    }
    seen.push(early.all())
    const add = db.transaction((name: string, fail: boolean) => {
      insert.run(name, null, 0)
      if (fail) throw new Error('rolled back')
      return db.inTransaction
    })
    const outer = db.transaction(() => {
      add('dee', false)
      try {
        add('eve', true)
      } catch (err) {
        seen.push((err as Error).message)
      }
      return db.prepare('SELECT count(*) FROM rows').pluck().get()
    })
    seen.push(outer(), db.inTransaction)
    try {
      db.prepare('SELECT fails()').get()
    } catch (err) {
      seen.push((err as Error).message)
    }
    try {
      add.immediate('fay', true)
    } catch (err) {
      seen.push((err as Error).message, db.inTransaction)
    }
    seen.push(db.pragma('user_version', { simple: true }), db.pragma('foreign_keys = ON'), (db.pragma('table_info(log)') as unknown[]).length)
    // A run that changes nothing counts no changes, whatever ran before it.
    seen.push(db.prepare('CREATE TABLE later (x)').run(), db.prepare('SELECT 1').run())
    // An iteration under way holds its statement, and its connection's writes; a read of another statement runs.
    const reading = db.prepare('SELECT id FROM rows ORDER BY id').pluck()
    const rows = reading.iterate()[Symbol.iterator]()
    seen.push(rows.next().value)
    for (const write of [() => insert.run('gus', null, 0), () => db.exec('DELETE FROM log'), () => reading.get()])
      try {
        write()
      } catch (err) {
        seen.push((err as Error).message)
      }
    seen.push(db.prepare('SELECT count(*) FROM rows').pluck().get(), rows.next().value)
    rows.return?.()
    seen.push((insert.run('gus', null, 0) as { changes: number }).changes)
    // A call's arguments become the values as better-sqlite3's binder reads them, with its errors.
    const binds = db.prepare('SELECT @a AS a, ? AS b')
    for (const args of [
      [{ a: 1 }, 2],
      [2, { a: 1 }],
      [[2], { a: 'x', z: 0 }],
      [{ a: 1 }],
      [2],
      [{ a: 1 }, 2, 3],
      [{ a: 1 }, { a: 2 }, 3],
      [new Date(0), 2],
      [{}, 2],
    ])
      try {
        seen.push(binds.get(...args))
      } catch (err) {
        seen.push([(err as Error).name, (err as Error).message])
      }
    seen.push(db.prepare('SELECT what FROM log').pluck().all(), calls.length > 0)
    return seen
  }

  it('runs a script on the SQLite port with the answers better-sqlite3 gives', () => {
    const node = new Sqlite(nodePath.join(root, 'node.db'))
    nodeFs.mkdirSync(data, { recursive: true })
    const phone = new PhoneDatabase(nodePath.join(data, 'phone.db'))
    try {
      expect(plain(script(phone))).toEqual(plain(script(node)))
    } finally {
      node.close()
      phone.close()
    }
    expect(phone.open).toBe(false)
  })

  it('reads and writes files on the file port as node:fs does', async () => {
    const base = nodePath.join(folder, 'logs')
    fs.mkdirSync(nodePath.join(base, '2026-01'), { recursive: true })
    expect(fs.existsSync(base)).toBe(true)
    expect(() => fs.mkdirSync(base)).toThrow(expect.objectContaining({ code: 'EEXIST' }))
    const log = nodePath.join(base, '2026-01', '02.loro')
    fs.writeFileSync(log, 'ALG1')
    fs.appendFileSync(log, PhoneBuffer.from([1, 2, 3, 4]))
    expect([...(fs.readFileSync(log) as Uint8Array)]).toEqual([...nodeFs.readFileSync(log)])
    expect(fs.readFileSync(nodePath.join(base, '2026-01', '02.loro'), 'latin1')).toBe(nodeFs.readFileSync(log, 'latin1'))
    expect(fs.statSync(log)?.size).toBe(8)
    expect(fs.statSync(nodePath.join(base, 'none'), { throwIfNoEntry: false })).toBeUndefined()
    expect(() => fs.statSync(nodePath.join(base, 'none'))).toThrow(expect.objectContaining({ code: 'ENOENT' }))
    expect(() => fs.readFileSync(nodePath.join(base, 'none'))).toThrow(expect.objectContaining({ code: 'ENOENT' }))
    const fd = fs.openSync(log, 'r')
    const head = PhoneBuffer.alloc(16)
    expect(fs.readSync(fd, head, 0, 16, 0)).toBe(8)
    expect(head.subarray(0, 4).toString('ascii')).toBe('ALG1')
    // With no position, each read goes on from where the last one ended.
    const parts = [PhoneBuffer.alloc(3), PhoneBuffer.alloc(3), PhoneBuffer.alloc(3)]
    expect(parts.map((part) => fs.readSync(fd, part, 0, 3, null))).toEqual([3, 3, 2])
    expect(PhoneBuffer.concat(parts).subarray(0, 8).equals(nodeFs.readFileSync(log))).toBe(true)
    fs.closeSync(fd)
    const none = nodePath.join(base, 'none')
    expect(() => fs.readFileSync(none, 'utf8')).toThrow(
      expect.objectContaining({ code: 'ENOENT', errno: -2, syscall: 'open', path: none, message: `ENOENT: no such file or directory, open '${none}'` }),
    )
    nodeFs.writeFileSync(nodePath.join(base, 'text.org'), Buffer.from([0x2a, 0x20, 0xc3, 0xa9, 0xff, 0x0a]))
    expect(fs.readFileSync(nodePath.join(base, 'text.org'), 'utf8')).toBe(nodeFs.readFileSync(nodePath.join(base, 'text.org'), 'utf8'))
    fs.truncateSync(log, 4)
    expect(nodeFs.readFileSync(log, 'utf8')).toBe('ALG1')
    nodeFs.writeFileSync(nodePath.join(base, '2026-01', '.03.loro.icloud'), '')
    const listed = fs.readdirSync(nodePath.join(base, '2026-01')) as string[]
    expect(listed.sort()).toEqual(nodeFs.readdirSync(nodePath.join(base, '2026-01')).sort())
    const typed = (fs.readdirSync(base, { withFileTypes: true }) as Array<{ name: string; isDirectory(): boolean }>).map((d) => [d.name, d.isDirectory()])
    expect(typed).toEqual(nodeFs.readdirSync(base, { withFileTypes: true }).map((d) => [d.name, d.isDirectory()]))
    fs.renameSync(log, `${log}.moved`)
    expect(nodeFs.existsSync(`${log}.moved`)).toBe(true)
    expect(() => {
      fs.rmSync(base)
    }).toThrow(expect.objectContaining({ code: 'EISDIR' }))
    fs.rmSync(nodePath.join(base, 'none'), { force: true })
    await fsPromises.writeFile(nodePath.join(data, 'note.json'), '{"a":1}')
    expect(await fsPromises.readFile(nodePath.join(data, 'note.json'), 'utf8')).toBe('{"a":1}')
    fs.rmSync(base, { recursive: true, force: true })
    expect(nodeFs.existsSync(base)).toBe(false)
  })

  it('refuses a path outside its two folders', () => {
    expect(() => fs.readFileSync(nodePath.join(root, 'node.db'))).toThrow(expect.objectContaining({ code: 'EACCES' }))
    expect(fs.existsSync(nodePath.join(root, 'node.db'))).toBe(false)
  })
})
