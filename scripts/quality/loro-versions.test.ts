// The Mac and the phone share one document, so they read it with one Loro: the desktop's `loro-crdt`
// and the phone's loro-swift move together (docs/plans/m6-phone-peer.md). The revision is the one that
// was vetted (docs/dependencies.md, The phone's Swift packages): a tag can be moved, a commit can't.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = (file: string): unknown => JSON.parse(readFileSync(path.join(root, file), 'utf8'))

const VETTED_REVISION = 'e0fb7775fa612130dd5c1c13a573fc3a377b8797'

const desktop = read('packages/desktop/package.json') as { dependencies?: Record<string, string> }
const resolved = read('packages/mobile/Engine/Package.resolved') as {
  pins: { identity: string; state: { version?: string; revision: string } }[]
}
const swift = resolved.pins.find((pin) => pin.identity === 'loro-swift')

describe("the phone's Loro", () => {
  it("is the version of the desktop's", () => {
    expect(swift?.state.version).toBeDefined()
    expect(swift?.state.version).toBe(desktop.dependencies?.['loro-crdt'])
  })

  it('is the revision that was vetted', () => {
    expect(swift?.state.revision).toBe(VETTED_REVISION)
  })
})
