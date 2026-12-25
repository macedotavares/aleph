// The files a release's draft holds beside the Mac's (scripts/release-draft.ts).
import { describe, expect, it } from 'vitest'

import { installerNames, platformFiles, updateFileVersion } from './release-draft'

describe('the files each build adds to the draft', () => {
  it('are the installer, its blockmap and latest.yml on Windows', () => {
    expect(platformFiles('win32', 'x64', '1.2.3')).toEqual(['Aleph-Setup.exe', 'Aleph-Setup.exe.blockmap', 'latest.yml'])
  })

  it('are the AppImage, the deb and the CPU’s update file on Linux', () => {
    expect(platformFiles('linux', 'x64', '1.2.3')).toEqual(['Aleph-1.2.3-x86_64.AppImage', 'Aleph-1.2.3-amd64.deb', 'latest-linux.yml'])
    expect(platformFiles('linux', 'arm64', '1.2.3')).toEqual(['Aleph-1.2.3-arm64.AppImage', 'Aleph-1.2.3-arm64.deb', 'latest-linux-arm64.yml'])
  })

  it('are refused for a build no runner makes', () => {
    expect(() => platformFiles('win32', 'arm64', '1.2.3')).toThrow(/no installers are built for win32 arm64/)
  })

  it('come to ten names in all, the Windows sources’ list among them', () => {
    const names = installerNames('1.2.3')
    expect(names).toHaveLength(10)
    expect(new Set(names).size).toBe(10)
    expect(names).toContain('SOURCES-windows.md')
  })
})

describe('the version an update file names', () => {
  it('is its version line’s value', () => {
    const yml = [
      'version: 1.2.3',
      'files:',
      '  - url: Aleph-Setup.exe',
      '    sha512: bWFkZS11cA==',
      'path: Aleph-Setup.exe',
      "releaseDate: '2026-01-02T00:00:00.000Z'",
      '',
    ].join('\n')
    expect(updateFileVersion(yml)).toBe('1.2.3')
    expect(updateFileVersion("version: '1.2.3'\n")).toBe('1.2.3')
  })

  it('is null for text without one', () => {
    expect(updateFileVersion('files: []\npath: Aleph-Setup.exe\n')).toBeNull()
  })
})
