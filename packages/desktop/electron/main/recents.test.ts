// The recent-workspaces list and the config field that stores it.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MAX_RECENTS, canonicalPath, describeRecents, forgetRecent, pushRecent } from './recents.js'
import { legacyWorkspaceFile, loadConfig, saveConfig } from './config.js'

let dir: string

beforeEach(() => {
  // Canonical, so paths built from it compare equal to realpath output
  // (macOS tmpdir is itself a symlink into /private).
  dir = canonicalPath(mkdtempSync(join(tmpdir(), 'aleph-recents-')))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

function file(name: string): string {
  const p = join(dir, name)
  writeFileSync(p, '')
  return p
}

describe('pushRecent', () => {
  it('puts the newest first', () => {
    const a = file('a.org')
    const b = file('b.org')
    expect(pushRecent(pushRecent([], a), b)).toEqual([b, a])
  })

  it('moves an existing entry to the front and lists it once', () => {
    const a = file('a.org')
    const b = file('b.org')
    expect(pushRecent([a, b], b)).toEqual([b, a])
  })

  it(`keeps at most ${MAX_RECENTS}`, () => {
    let list: string[] = []
    for (let i = 0; i < MAX_RECENTS + 3; i++) list = pushRecent(list, file(`w${i}.org`))
    expect(list).toHaveLength(MAX_RECENTS)
    expect(list[0]).toBe(join(dir, `w${MAX_RECENTS + 2}.org`))
  })

  it('treats a symlink and its target as one workspace', () => {
    const real = file('real.org')
    const link = join(dir, 'link.org')
    symlinkSync(real, link)
    expect(pushRecent([real], link)).toEqual([real])
  })

  it('keeps a path whose file is gone', () => {
    const gone = join(dir, 'gone.org')
    expect(pushRecent([], gone)).toEqual([gone])
  })
})

describe('forgetRecent', () => {
  it('removes only the named entry', () => {
    const a = file('a.org')
    const b = file('b.org')
    expect(forgetRecent([a, b], a)).toEqual([b])
  })
})

describe('describeRecents', () => {
  it('marks the current and the missing, and shortens home to ~', () => {
    const a = file('a.org')
    const gone = join(dir, 'gone.org')
    const [first, second] = describeRecents([a, gone], a, dir)
    expect(first).toMatchObject({ name: 'a', displayDir: '~', exists: true, current: true })
    expect(second).toMatchObject({ name: 'gone', exists: false, current: false })
  })
})

describe('config', () => {
  it('reads no workspace from a config written before folders', () => {
    writeFileSync(join(dir, 'config.json'), JSON.stringify({ workspacePath: '/x/a.org' }))
    expect(loadConfig(dir)).toBeNull()
  })

  it('offers the pre-folder file for adoption, camelCase or the Tauri snake_case', () => {
    writeFileSync(join(dir, 'config.json'), JSON.stringify({ workspacePath: '/x/a.org' }))
    expect(legacyWorkspaceFile(dir)).toBe('/x/a.org')
    writeFileSync(join(dir, 'config.json'), JSON.stringify({ workspace_path: '/x/a.org' }))
    expect(legacyWorkspaceFile(dir)).toBe('/x/a.org')
  })

  it('offers no adoption once a folder is configured', () => {
    writeFileSync(
      join(dir, 'config.json'),
      JSON.stringify({ workspaceDir: '/x/a', workspacePath: '/x/a.org' }),
    )
    expect(legacyWorkspaceFile(dir)).toBeNull()
    expect(loadConfig(dir)?.workspaceDir).toBe('/x/a')
  })

  it('round-trips the recent list', () => {
    const cfg = { workspaceDir: '/x/a', recentWorkspaces: ['/x/a', '/y/b'] }
    saveConfig(dir, cfg)
    expect(loadConfig(dir)).toEqual(cfg)
  })

  it('drops junk entries from a hand-edited list', () => {
    writeFileSync(
      join(dir, 'config.json'),
      JSON.stringify({ workspaceDir: '/x/a', recentWorkspaces: ['/x/a', 3, '', null] }),
    )
    expect(loadConfig(dir)?.recentWorkspaces).toEqual(['/x/a'])
  })
})
