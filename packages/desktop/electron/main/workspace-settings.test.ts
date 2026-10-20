// `.aleph/settings.json` (docs/plans/workspace-settings.md): the defaults,
// a write read back, a broken or foreign file, the keys at their default
// left out, the temporary file gone after a write.

import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readWorkspaceSettings, settingsPath, SETTINGS_DIR, writeWorkspaceSettings } from './workspace-settings.js'

function withFolder(run: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-ws-settings-'))
  try {
    run(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('workspace settings', () => {
  it('reads the defaults from a folder with none', () =>
    withFolder((dir) => {
      expect(readWorkspaceSettings(dir)).toEqual({ name: null, emoji: null })
    }))

  it('reads back what was written, and writes only what differs from the default', () =>
    withFolder((dir) => {
      expect(writeWorkspaceSettings(dir, { name: 'Notas', emoji: '🦊' })).toEqual({ name: 'Notas', emoji: '🦊' })
      expect(readWorkspaceSettings(dir)).toEqual({ name: 'Notas', emoji: '🦊' })
      writeWorkspaceSettings(dir, { emoji: null })
      expect(JSON.parse(readFileSync(settingsPath(dir), 'utf8'))).toEqual({ name: 'Notas' })
      writeWorkspaceSettings(dir, { name: '  ' })
      expect(JSON.parse(readFileSync(settingsPath(dir), 'utf8'))).toEqual({})
    }))

  it('reads a broken or foreign file as the defaults', () =>
    withFolder((dir) => {
      mkdirSync(join(dir, SETTINGS_DIR))
      writeFileSync(settingsPath(dir), '{"name": "Not', 'utf8')
      expect(readWorkspaceSettings(dir)).toEqual({ name: null, emoji: null })
      writeFileSync(settingsPath(dir), '["a list"]', 'utf8')
      expect(readWorkspaceSettings(dir)).toEqual({ name: null, emoji: null })
      writeFileSync(settingsPath(dir), '{"name": 3, "emoji": "📚"}', 'utf8')
      expect(readWorkspaceSettings(dir)).toEqual({ name: null, emoji: '📚' })
    }))

  it('leaves no temporary file behind', () =>
    withFolder((dir) => {
      writeWorkspaceSettings(dir, { name: 'Notas' })
      expect(readdirSync(join(dir, SETTINGS_DIR))).toEqual(['settings.json'])
    }))
})
