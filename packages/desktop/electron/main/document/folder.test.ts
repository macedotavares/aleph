// The base in the folder as a computer about to join finds it (backlog #1346): whole only once every pack its
// manifest names is there at the size the manifest gives it; a base whose packs are still arriving reads as none.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DocumentFolder, type BaseManifest } from './folder.js'

const PACKS = 64

let root: string
let folder: DocumentFolder

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-document-folder-'))
  folder = new DocumentFolder(root, 'device-a')
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

const documentDir = () => join(root, '.aleph', 'document')
const packPath = (version: string, pack: number) => join(documentDir(), version, `pack-${String(pack).padStart(2, '0')}.loro`)

/** A base of 64 packs written as the writer writes one, each pack holding a bucket of its own. */
function writeBase(version: string): BaseManifest {
  folder.beginBase(version)
  const sizes: number[] = []
  for (let p = 0; p < PACKS; p++) sizes.push(folder.writePack(version, p, [[p * PACKS, new Uint8Array([1, 2, 3, p])]]))
  const manifest: BaseManifest = { version, buckets: PACKS * PACKS, packs: PACKS, made: 0, by: 'device-a', logs: {}, sizes }
  folder.finishBase(manifest)
  return manifest
}

describe('baseState', () => {
  it('reads a base with every pack at its size as whole', () => {
    const manifest = writeBase('20261101T000000Z-aaaaaaaa')
    expect(folder.baseState()).toEqual({ kind: 'whole', manifest })
    expect(folder.latestBase()).toEqual(manifest)
  })

  it('reads a base whose manifest has not come as arriving', () => {
    writeBase('20261101T000000Z-aaaaaaaa')
    rmSync(join(documentDir(), '20261101T000000Z-aaaaaaaa', 'manifest.json'))
    expect(folder.baseState()).toEqual({ kind: 'arriving', here: 0, total: null })
    expect(folder.latestBase()).toBeNull()
  })

  it('reads a base with one pack of 64 still to come as arriving, and gives no base to join', () => {
    const manifest = writeBase('20261101T000000Z-aaaaaaaa')
    rmSync(packPath(manifest.version, 17))
    expect(folder.baseState()).toEqual({ kind: 'arriving', here: 63, total: 64 })
    expect(folder.latestBase()).toBeNull()
  })

  it('reads a base with a pack short of its size as arriving', () => {
    const manifest = writeBase('20261101T000000Z-aaaaaaaa')
    truncateSync(packPath(manifest.version, 3), 4)
    expect(folder.baseState()).toEqual({ kind: 'arriving', here: 63, total: 64 })
  })

  it('reads a manifest written before the sizes were as not whole', () => {
    const manifest = writeBase('20261101T000000Z-aaaaaaaa')
    writeFileSync(join(documentDir(), manifest.version, 'manifest.json'), JSON.stringify({ ...manifest, sizes: undefined }))
    expect(folder.baseState()).toEqual({ kind: 'arriving', here: 0, total: 64 })
    expect(folder.latestBase()).toBeNull()
  })

  it('joins an older whole base while a newer one is still arriving', () => {
    const older = writeBase('20261101T000000Z-aaaaaaaa')
    // A newer base whose manifest and first pack have come, and nothing else yet.
    const newer = '20261201T000000Z-aaaaaaaa'
    mkdirSync(join(documentDir(), newer), { recursive: true })
    writeFileSync(join(documentDir(), newer, 'manifest.json'), JSON.stringify({ ...older, version: newer }))
    writeFileSync(packPath(newer, 0), Buffer.alloc(older.sizes[0] ?? 0))
    expect(readdirSync(documentDir()).sort()).toEqual([older.version, newer])
    expect(folder.baseState()).toEqual({ kind: 'whole', manifest: older })
  })

  it('reads a folder with no document as none', () => {
    expect(folder.baseState()).toEqual({ kind: 'none' })
    expect(folder.latestBase()).toBeNull()
  })
})

describe('readPack', () => {
  it('throws for a pack the manifest names that is missing', () => {
    const manifest = writeBase('20261101T000000Z-aaaaaaaa')
    expect(folder.readPack(manifest, 5)).toEqual([[5 * PACKS, new Uint8Array([1, 2, 3, 5])]])
    rmSync(packPath(manifest.version, 5))
    expect(() => folder.readPack(manifest, 5)).toThrow(`pack 5 of base ${manifest.version} is missing`)
  })
})
