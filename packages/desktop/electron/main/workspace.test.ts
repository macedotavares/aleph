// The workspace as a folder (docs/plans/workspace-vault.md): resolution,
// create, open, and the one-time adoption of a bare `.org` file.

import { describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('electron', () => ({ dialog: {}, shell: {} }))

const { adoptWorkspace, createWorkspace, openWorkspaceDir, resolveWorkspace, statusForDir } =
  await import('./workspace.js')
const { loadConfig, saveConfig } = await import('./config.js')
const { workspaceKey } = await import('./workspace-index.js')
const { DB_FILENAME } = await import('./db/index.js')

function withRoot<T>(fn: (root: string, data: string) => T): T {
  // Canonical from the start: recents and keys store canonical paths, and
  // macOS's tmpdir sits behind a symlink.
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'aleph-workspace-')))
  const data = join(root, 'appdata')
  mkdirSync(data)
  try {
    return fn(root, data)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

function makeWorkspace(root: string, name: string, file = `${name}.org`): string {
  const dir = join(root, name)
  mkdirSync(dir)
  writeFileSync(join(dir, file), '', 'utf8')
  return dir
}

describe('statusForDir', () => {
  it('is ready with the folder’s one root .org file', () => {
    withRoot(root => {
      const dir = makeWorkspace(root, 'Notes')
      expect(statusForDir(dir)).toEqual({ path: join(dir, 'Notes.org'), dir, status: 'ready' })
    })
  })

  it('is missing for a gone folder and for one with no .org file', () => {
    withRoot(root => {
      expect(statusForDir(join(root, 'gone')).status).toBe('missing')
      const empty = join(root, 'empty')
      mkdirSync(empty)
      expect(statusForDir(empty).status).toBe('missing')
    })
  })

  it('is ambiguous with several root .org files, which only an outside edit makes', () => {
    withRoot(root => {
      const dir = makeWorkspace(root, 'Notes')
      writeFileSync(join(dir, 'other.org'), '', 'utf8')
      expect(statusForDir(dir)).toEqual({ path: null, dir, status: 'ambiguous' })
    })
  })

  it('reads only the root: an .org deeper in the folder is content', () => {
    withRoot(root => {
      const dir = makeWorkspace(root, 'Notes')
      mkdirSync(join(dir, 'assets'))
      writeFileSync(join(dir, 'assets', 'pasted.org'), '', 'utf8')
      expect(statusForDir(dir).status).toBe('ready')
    })
  })
})

describe('resolveWorkspace', () => {
  it('opens the configured folder', () => {
    withRoot((root, data) => {
      const dir = makeWorkspace(root, 'Notes')
      saveConfig(data, { workspaceDir: dir, recentWorkspaces: [dir] })
      expect(resolveWorkspace(data).status).toBe('ready')
    })
  })

  it('offers a pre-folder config’s file for adoption', () => {
    withRoot((root, data) => {
      const file = join(root, 'notes.org')
      writeFileSync(file, '', 'utf8')
      writeFileSync(join(data, 'config.json'), JSON.stringify({ workspacePath: file }), 'utf8')
      expect(resolveWorkspace(data)).toEqual({ path: file, dir: null, status: 'needs_adoption' })
    })
  })

  it('says a pre-folder file that is gone is missing, never first-run', () => {
    withRoot((root, data) => {
      const file = join(root, 'gone.org')
      writeFileSync(join(data, 'config.json'), JSON.stringify({ workspacePath: file }), 'utf8')
      expect(resolveWorkspace(data).status).toBe('missing')
    })
  })

  it('offers the legacy in-app-data workspace.org for adoption', () => {
    withRoot((_root, data) => {
      writeFileSync(join(data, 'workspace.org'), '', 'utf8')
      expect(resolveWorkspace(data).status).toBe('needs_adoption')
    })
  })

  it('is not_configured on a first run', () => {
    withRoot((_root, data) => {
      expect(resolveWorkspace(data)).toEqual({ path: null, dir: null, status: 'not_configured' })
    })
  })
})

describe('createWorkspace', () => {
  it('creates the folder with its .org named after it, records it, and switches', () => {
    withRoot((root, data) => {
      const target = join(root, 'My Notes')
      const switched: string[] = []
      createWorkspace(data, target, d => switched.push(d))
      expect(existsSync(join(target, 'My Notes.org'))).toBe(true)
      expect(loadConfig(data)?.workspaceDir).toBe(target)
      expect(switched).toEqual([target])
    })
  })

  it('gives the first workspace on the Mac the tips, and any later one an empty file', () => {
    withRoot((root, data) => {
      const first = join(root, 'First')
      createWorkspace(data, first, () => {})
      expect(readFileSync(join(first, 'First.org'), 'utf8')).toMatch(/^\* Root\n/)

      const second = join(root, 'Second')
      createWorkspace(data, second, () => {})
      expect(readFileSync(join(second, 'Second.org'), 'utf8')).toBe('')
    })
  })

  it('starts empty beside a file from before workspaces were folders', () => {
    withRoot((root, data) => {
      writeFileSync(join(data, 'workspace.org'), '', 'utf8')
      const target = join(root, 'Notes')
      createWorkspace(data, target, () => {})
      expect(readFileSync(join(target, 'Notes.org'), 'utf8')).toBe('')
    })
  })

  it('refuses a target that already exists', () => {
    withRoot((root, data) => {
      const dir = makeWorkspace(root, 'Notes')
      expect(() => createWorkspace(data, dir, () => {})).toThrow(/Already exists/)
    })
  })
})

describe('openWorkspaceDir', () => {
  it('opens a folder with one root .org', () => {
    withRoot((root, data) => {
      const dir = makeWorkspace(root, 'Notes')
      const switched: string[] = []
      openWorkspaceDir(data, dir, d => switched.push(d))
      expect(switched).toEqual([dir])
    })
  })

  it('refuses an empty folder and one with several .org files, naming them', () => {
    withRoot((root, data) => {
      const empty = join(root, 'empty')
      mkdirSync(empty)
      expect(() => openWorkspaceDir(data, empty, () => {})).toThrow(/no .org file/)
      const dir = makeWorkspace(root, 'Notes')
      writeFileSync(join(dir, 'other.org'), '', 'utf8')
      expect(() => openWorkspaceDir(data, dir, () => {})).toThrow(/Notes\.org, other\.org/)
    })
  })
})

describe('adoptWorkspace', () => {
  it('moves the file into a folder named after it and switches there', () => {
    withRoot((root, data) => {
      const file = join(root, 'notes.org')
      writeFileSync(file, '* Root\n', 'utf8')
      const switched: string[] = []
      const dir = adoptWorkspace(data, file, null, d => switched.push(d))
      expect(dir).toBe(join(root, 'notes'))
      expect(existsSync(file)).toBe(false)
      expect(readFileSync(join(dir, 'notes.org'), 'utf8')).toBe('* Root\n')
      expect(loadConfig(data)?.workspaceDir).toBe(dir)
      expect(switched).toEqual([dir])
    })
  })

  it('puts the folder where the user points', () => {
    withRoot((root, data) => {
      const file = join(root, 'notes.org')
      writeFileSync(file, '', 'utf8')
      const elsewhere = join(root, 'elsewhere')
      mkdirSync(elsewhere)
      const dir = adoptWorkspace(data, file, elsewhere, () => {})
      expect(dir).toBe(join(elsewhere, 'notes'))
      expect(existsSync(join(dir, 'notes.org'))).toBe(true)
    })
  })

  it('carries the file’s kept index over to the folder’s key', () => {
    withRoot((root, data) => {
      const file = join(root, 'notes.org')
      writeFileSync(file, '', 'utf8')
      const old = join(data, 'workspaces', workspaceKey(file))
      mkdirSync(old, { recursive: true })
      writeFileSync(join(old, DB_FILENAME), 'kept index', 'utf8')

      const dir = adoptWorkspace(data, file, null, () => {})
      const now = join(data, 'workspaces', workspaceKey(dir))
      expect(readFileSync(join(now, DB_FILENAME), 'utf8')).toBe('kept index')
      expect(existsSync(old)).toBe(false)
    })
  })

  it('replaces the file in the recents with the folder', () => {
    withRoot((root, data) => {
      const file = join(root, 'notes.org')
      writeFileSync(file, '', 'utf8')
      saveConfig(data, { workspaceDir: join(root, 'other'), recentWorkspaces: [file] })
      const dir = adoptWorkspace(data, file, null, () => {})
      const recents = loadConfig(data)?.recentWorkspaces ?? []
      expect(recents).toContain(dir)
      expect(recents).not.toContain(file)
    })
  })

  it('refuses when the folder already exists', () => {
    withRoot((root, data) => {
      const file = join(root, 'notes.org')
      writeFileSync(file, '', 'utf8')
      mkdirSync(join(root, 'notes'))
      expect(() => adoptWorkspace(data, file, null, () => {})).toThrow(/Already exists/)
      expect(existsSync(file)).toBe(true)
    })
  })
})
