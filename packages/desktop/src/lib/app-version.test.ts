import { describe, expect, it } from 'vitest'
import { versionLine, versionStage } from './app-version.js'

describe("Aleph's version", () => {
  it('reads as the version, then the build count and the commit', () => {
    expect(versionLine({ version: '0.1.65', build: 1720, commit: '151357f0' })).toBe('0.1.65 (1720 · 151357f0)')
  })

  it('says where 0.phase.stage stands, and nothing past 1.0', () => {
    expect(versionStage('0.1.65')).toBe('Phase 1 of 5, stage 65, before the first public release (1.0).')
    expect(versionStage('1.0.0')).toBeNull()
  })
})
