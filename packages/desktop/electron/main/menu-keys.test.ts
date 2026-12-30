// The app menu's accelerators follow the keymap (backlog #1735): a rebinding,
// a command left with none, and a fresh start that reads them from the folder.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface Item {
  id?: string
  label?: string
  accelerator?: string
  checked?: boolean
  enabled?: boolean
  submenu?: Item[]
}

let menu: Item[] | null = null
const all = (items: Item[]): Item[] => items.flatMap((i) => [i, ...all(i.submenu ?? [])])

vi.mock('electron', () => ({
  app: { name: 'Aleph' },
  shell: {},
  BrowserWindow: {},
  Menu: {
    buildFromTemplate: (template: Item[]) => template,
    setApplicationMenu: (built: Item[]) => {
      menu = built
    },
    getApplicationMenu: () => (menu === null ? null : { getMenuItemById: (id: string) => all(menu ?? []).find((i) => i.id === id) ?? null }),
  },
}))

const noop = () => {}
const ACTIONS = {
  rebuildIndex: noop,
  openSettings: noop,
  selectAll: noop,
  pasteAsClones: noop,
  newTab: noop,
  newWindow: noop,
  closeTab: noop,
  exportPage: noop,
  writingMode: noop,
}

const item = (label: string) => all(menu ?? []).find((i) => i.label === label)
const accelerator = (label: string) => item(label)?.accelerator

let dir = ''
const shortcuts = (given: Record<string, string | null>) => {
  mkdirSync(join(dir, '.aleph'), { recursive: true })
  writeFileSync(join(dir, '.aleph', 'settings.json'), JSON.stringify({ shortcuts: given }), 'utf8')
}

/** The main process's modules afresh, as a launch has them. */
async function launch() {
  vi.resetModules()
  menu = null
  const { buildAppMenu } = await import('./menu.js')
  const { followMenuKeys } = await import('./menu-keys.js')
  buildAppMenu(ACTIONS)
  return followMenuKeys
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-menu-'))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('the menu’s keys', () => {
  it('follow a rebinding, show none for a command left without one, and keep Writing Mode’s tick', async () => {
    const follow = await launch()
    expect(accelerator('New Tab')).toBe('CommandOrControl+T')
    expect(accelerator('Writing Mode')).toBeUndefined()
    const writing = item('Writing Mode')
    if (writing !== undefined) writing.checked = true
    shortcuts({ 'row.add-tag': 'Mod+T', 'app.close-tab': 'Mod+J', 'app.writing-mode': 'Mod+Shift+F' })
    follow(dir, {})
    expect(accelerator('New Tab')).toBeUndefined()
    expect(accelerator('Close Tab')).toBe('CommandOrControl+J')
    expect(accelerator('Writing Mode')).toBe('CommandOrControl+Shift+F')
    expect(item('Writing Mode')?.checked).toBe(true)
    expect(accelerator('New Window')).toBe('CommandOrControl+Shift+N')
  })

  it('are right from a fresh start, read from the workspace’s folder', async () => {
    shortcuts({ 'app.new-tab': 'Mod+J', 'app.paste-as-clones': null })
    const follow = await launch()
    follow(dir, {})
    expect(accelerator('New Tab')).toBe('CommandOrControl+J')
    expect(accelerator('Paste as Clones')).toBeUndefined()
  })
})
