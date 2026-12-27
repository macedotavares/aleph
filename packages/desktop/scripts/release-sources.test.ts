// The Windows sources a release carries (scripts/release-sources.ts): the
// version readers, the three parts only the Windows bundle holds, and
// SOURCES-windows.md's text. No test reads the network.
import { describe, expect, it } from 'vitest'
import { type Part, gitForWindowsTag, mingwVersion, windowsParts, windowsSourcesDoc } from './release-sources'

describe('the version of Git for Windows', () => {
  it('is the tag a git.exe --version line names', () => {
    expect(gitForWindowsTag('git version 2.53.0.windows.4\n')).toBe('v2.53.0.windows.4')
  })

  it('is refused for a git that is not Git for Windows', () => {
    expect(() => gitForWindowsTag('git version 2.53.0')).toThrow(/not a Git for Windows version/)
  })
})

describe('the versions in MinGit’s package list', () => {
  const list = ['mingw-w64-x86_64-curl 8.1.0-1', 'mingw-w64-x86_64-gettext-runtime 1.0-1', 'mingw-w64-x86_64-libiconv 1.18-1', ''].join('\r\n')

  it('are read from the line that names each package', () => {
    expect(mingwVersion(list, 'libiconv')).toBe('1.18-1')
    expect(mingwVersion(list, 'gettext-runtime')).toBe('1.0-1')
  })

  it('are refused for a package the list doesn’t name', () => {
    expect(() => mingwVersion('mingw-w64-x86_64-libiconv 1.18-1\n', 'gettext-runtime')).toThrow(/names no mingw-w64-x86_64-gettext-runtime/)
  })
})

describe('the parts only the Windows bundle holds', () => {
  it('are Git for Windows and the two LGPL libraries, each at its exact source', () => {
    const own = windowsParts('v2.53.0.windows.4', '1.18-1', '1.0-1')
    expect(own.map((p) => p.url)).toEqual([
      'https://github.com/git-for-windows/git/archive/refs/tags/v2.53.0.windows.4.tar.gz',
      'https://repo.msys2.org/mingw/sources/mingw-w64-libiconv-1.18-1.src.tar.zst',
      'https://repo.msys2.org/mingw/sources/mingw-w64-gettext-1.0-1.src.tar.zst',
    ])
    expect(own[0]?.file).toBe('git-for-windows-2.53.0.windows.4-source.tar.gz')
    expect(own.map((p) => p.where.mac)).toEqual(['not in this build', 'not in this build', 'not in this build'])
  })
})

describe('SOURCES-windows.md', () => {
  const shared: Part[] = [
    {
      name: 'A made-up build kit',
      licence: 'MIT',
      where: { mac: 'a', linux: 'b', windows: 'resources\\kit' },
      file: 'kit-1.0-source.tar.gz',
      url: 'https://example.com/kit.tar.gz',
    },
    {
      name: 'A made-up codec',
      licence: 'LGPL-2.1-or-later',
      where: { mac: 'c', linux: 'd', windows: 'codec.dll, beside Aleph.exe' },
      file: 'codec-2.0-source.tar.gz',
      url: 'https://example.com/codec.tar.gz',
    },
  ]

  it('names each own part’s file and each file the Mac’s build attaches', () => {
    const own = windowsParts('v2.53.0.windows.4', '1.18-1', '1.0-1')
    const doc = windowsSourcesDoc(own, shared)
    expect(doc.startsWith('# Source of the copyleft parts in Aleph for Windows\n')).toBe(true)
    for (const p of own) expect(doc).toContain(`\`${p.file}\`, downloaded from ${p.url}`)
    for (const p of shared) expect(doc).toContain(`\`${p.file}\`, attached to this release by the Mac's build.`)
    expect(doc).toContain('resources\\git\\licenses')
  })
})
