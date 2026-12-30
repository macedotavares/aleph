// Which certificate a build is signed with, and what `pnpm package` passes to
// electron-builder for it. The names, teams and hashes are made up.

import { describe, expect, it } from 'vitest'

import { developerIdIn, devSigningArgs } from './developer-id'

const HASH = 'A1B2C3D4E5F6A7B8C9D0E1F2A3B4C5D6E7F8A9B0'
const LISTED = [
  `  1) 0000000000000000000000000000000000000001 "Apple Development: Robin Vale (ZZ00ZZ00ZZ)"`,
  `  2) ${HASH} "Developer ID Application: Robin Vale (ZZ00ZZ00ZZ)"`,
  `     2 valid identities found`,
].join('\n')

describe('developerIdIn', () => {
  it('takes the Developer ID, whatever else the keychain holds', () => {
    expect(developerIdIn(LISTED)).toEqual({ name: 'Developer ID Application: Robin Vale (ZZ00ZZ00ZZ)', hash: HASH })
  })

  it('finds none on a computer without one', () => {
    expect(developerIdIn('     0 valid identities found')).toBeNull()
    expect(developerIdIn(LISTED.split('\n')[0] ?? '')).toBeNull()
  })
})

describe('devSigningArgs', () => {
  it('passes nothing without a Developer ID, so the file’s ad-hoc signature stands', () => {
    expect(devSigningArgs(null)).toEqual([])
  })

  it('signs with the certificate, the hardened runtime and the release’s entitlements, and no trip to Apple', () => {
    const args = devSigningArgs(developerIdIn(LISTED))
    expect(args).toEqual([
      `--config.mac.identity=${HASH}`,
      '--config.mac.hardenedRuntime=true',
      '--config.mac.entitlements=resources/entitlements.mac.plist',
      '--config.mac.entitlementsInherit=resources/entitlements.mac.plist',
      '--config.mac.timestamp=none',
      '--config.mac.notarize=false',
    ])
    // The package script splits them on spaces.
    expect(args.filter((a) => a.includes(' '))).toEqual([])
  })
})
