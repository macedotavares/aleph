import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { appName, DEV_NAME, isReleaseName, readBundleMeta, RELEASE_NAME } from './channel'

const made: string[] = []
afterEach(() => {
  for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true })
})

describe('the channels', () => {
  it('a packaged build marked release is the release channel', () => {
    expect(appName(true, { alephChannel: 'release' })).toBe(RELEASE_NAME)
    expect(isReleaseName(appName(true, { alephChannel: 'release' }))).toBe(true)
  })
  it('a packaged build with no mark is the dev channel', () => {
    expect(appName(true, { name: 'aleph' })).toBe(DEV_NAME)
    expect(appName(true, null)).toBe(DEV_NAME)
  })
  it('an unpackaged run is the dev channel even with the mark', () => {
    expect(appName(false, { alephChannel: 'release' })).toBe(DEV_NAME)
    expect(isReleaseName(DEV_NAME)).toBe(false)
  })
  it('reads the mark from the bundle folder, and null where there is none', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-channel-'))
    made.push(dir)
    expect(readBundleMeta(dir)).toBeNull()
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ alephChannel: 'release' }))
    expect(appName(true, readBundleMeta(dir))).toBe(RELEASE_NAME)
  })
})
