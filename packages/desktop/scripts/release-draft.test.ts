// The files a release's draft holds beside the Mac's (scripts/release-draft.ts).
import { describe, expect, it } from 'vitest'

import {
  draftOf,
  draftRefusal,
  findRun,
  installerNames,
  missingInstallers,
  platformFiles,
  publishedOf,
  runTitle,
  updateFileVersion,
  type Draft,
} from './release-draft'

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

describe('the Installers run pnpm release started', () => {
  const title = runTitle('v1.2.3', 'a'.repeat(40))
  const since = new Date('2026-01-02T10:00:00Z')

  it('is named by the tag and the commit, as the workflow’s run-name', () => {
    expect(title).toBe(`Installers for v1.2.3 at ${'a'.repeat(40)}`)
  })

  it('is the newest run with that name since the dispatch, allowing a minute for the clocks', () => {
    const runs = [
      { databaseId: 1, displayTitle: title, createdAt: '2026-01-02T09:58:00Z' },
      { databaseId: 2, displayTitle: title, createdAt: '2026-01-02T09:59:30Z' },
      { databaseId: 3, displayTitle: title, createdAt: '2026-01-02T10:00:04Z' },
      { databaseId: 4, displayTitle: runTitle('v1.2.3', 'b'.repeat(40)), createdAt: '2026-01-02T10:00:09Z' },
    ]
    expect(findRun(runs, title, since)).toBe(3)
  })

  it('is none while only an older run or another run is listed', () => {
    const runs = [
      { databaseId: 1, displayTitle: title, createdAt: '2026-01-02T09:58:59Z' },
      { databaseId: 4, displayTitle: 'Installers for v1.2.2 at cccc', createdAt: '2026-01-02T10:00:09Z' },
    ]
    expect(findRun(runs, title, since)).toBeNull()
    expect(findRun([], title, since)).toBeNull()
  })
})

describe('the releases on GitHub', () => {
  const releases = [
    { id: 30, draft: true, tag_name: 'v1.2.4' },
    { id: 20, draft: false, tag_name: 'v1.2.3' },
    { id: 10, draft: false, tag_name: 'v1.2.2' },
  ]

  it('hold a draft for a tag only when one is a draft', () => {
    expect(draftOf(releases, 'v1.2.4')).toBe(30)
    expect(draftOf(releases, 'v1.2.3')).toBeNull()
    expect(draftOf(releases, 'v1.2.5')).toBeNull()
  })

  it('hold a published release for a tag only when it isn’t a draft', () => {
    expect(publishedOf(releases, 'v1.2.3')).toBe(true)
    expect(publishedOf(releases, 'v1.2.4')).toBe(false)
    expect(publishedOf(releases, 'v1.2.5')).toBe(false)
  })
})

describe('the installers on the draft', () => {
  it('name the files a build didn’t add', () => {
    const names = installerNames('1.2.3').filter((n) => n !== 'latest.yml')
    expect(missingInstallers(names, '1.2.3')).toEqual(['latest.yml'])
    expect(missingInstallers([...names, 'latest.yml', 'Aleph.dmg'], '1.2.3')).toEqual([])
  })
})

describe('the draft, checked against the candidate', () => {
  const hex = (c: string): string => c.repeat(64)
  const expected = [
    { name: 'Aleph.dmg', sha256: hex('a') },
    { name: 'Aleph-Setup.exe', sha256: hex('b') },
    { name: 'latest.yml', sha256: hex('c') },
  ]
  const draft = (change: Partial<Draft> = {}): Draft => ({
    draft: true,
    tag_name: 'v1.2.3',
    assets: expected.map((e) => ({ name: e.name, digest: `sha256:${e.sha256}` })),
    ...change,
  })
  const after = ' Nothing is published. Run pnpm release to build a new candidate.'

  it('passes when it holds exactly the candidate’s files', () => {
    expect(draftRefusal(draft(), expected, 'v1.2.3')).toBeNull()
  })

  it('is refused when it is gone', () => {
    expect(draftRefusal(null, expected, 'v1.2.3')).toBe(`The draft for v1.2.3 is gone.${after}`)
  })

  it('is refused when it was published', () => {
    expect(draftRefusal(draft({ draft: false }), expected, 'v1.2.3')).toBe(`The release for v1.2.3 is published already.${after}`)
  })

  it('is refused when it is for another tag', () => {
    expect(draftRefusal(draft({ tag_name: 'v1.2.4' }), expected, 'v1.2.3')).toBe(`The draft is for v1.2.4.${after}`)
  })

  it('is refused when a file is missing', () => {
    const assets = draft().assets.filter((a) => a.name !== 'latest.yml')
    expect(draftRefusal(draft({ assets }), expected, 'v1.2.3')).toBe(`latest.yml is missing from the draft.${after}`)
  })

  it('is refused when it holds a file the candidate never recorded', () => {
    const assets = [...draft().assets, { name: 'Aleph-extra.zip', digest: `sha256:${hex('d')}` }]
    expect(draftRefusal(draft({ assets }), expected, 'v1.2.3')).toBe(`The draft holds Aleph-extra.zip, which the candidate never recorded.${after}`)
  })

  it('is refused when a file changed, or has no digest', () => {
    const changed = draft().assets.map((a) => (a.name === 'Aleph-Setup.exe' ? { ...a, digest: `sha256:${hex('e')}` } : a))
    expect(draftRefusal(draft({ assets: changed }), expected, 'v1.2.3')).toBe(`Aleph-Setup.exe on the draft has changed since the candidate was built.${after}`)
    const unread = draft().assets.map((a) => (a.name === 'latest.yml' ? { ...a, digest: null } : a))
    expect(draftRefusal(draft({ assets: unread }), expected, 'v1.2.3')).toBe(`latest.yml on the draft has changed since the candidate was built.${after}`)
  })
})
