// Quick capture (W2, docs/plans/tabs-and-windows.md): the palette's Quick
// capture opens the capture window, whose row is a draft until Enter or the
// Add button lands it at the end of today's day node, where the main window
// shows it (docs/plans/capture-draft.md); nothing of it reaches the main
// window or the file before; Escape closes an open menu before the window;
// Escape and a click elsewhere keep the draft, Delete throws it away, and a
// relaunch brings it back; the row's menu keeps what the row holds; the
// global key is held, and Settings › Shortcuts gives it others, refusing
// keys every app types.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'

const STAMP = '[2026-10-09 Fri 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Notes
${drawer('qc100000-0000-4000-a000-000000000001')}`

const readOrg = (ws: Workspace) => workspaceText(ws.dir)
const palette = (page: Page) => page.getByRole('dialog', { name: 'Actions' })
const text = (page: Page, s: string) => page.locator('.block-editor-input', { hasText: new RegExp(`^${s}$`) }).first()

async function quickCaptureFromPalette(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(palette(page)).toBeVisible()
  await page.keyboard.type('quick capture')
  await expect(palette(page).locator('.global-search-item--selected')).toContainText('Quick capture')
  await page.keyboard.press('Enter')
  await expect(palette(page)).toHaveCount(0)
}

/** A click in another app: the capture window loses the focus. */
async function clickElsewhere(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#capture'))?.emit('blur')
  })
}

async function captureRow(capture: Page, words: string): Promise<void> {
  const row = capture.locator('.capture-window .block-editor-input')
  await expect(row).toHaveCount(1)
  await row.click()
  if (words !== '') await capture.keyboard.type(words)
}

test('a draft lands at the end of today on Enter, and nothing of it before', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Calendar')

    // The first capture makes the window.
    const opened = app.waitForEvent('window')
    await quickCaptureFromPalette(page)
    const capture = await opened
    // Making the panel leaves Aleph in the Dock and the app switcher.
    expect(await app.evaluate(({ app: a }) => a.dock?.isVisible())).toBe(true)
    await expect(capture.locator('.capture-where')).toContainText('Today')
    await captureRow(capture, 'First thought #i')
    // Escape closes an open menu first; the window stays.
    await expect(capture.locator('.mention-autocomplete')).toBeVisible()
    await capture.keyboard.press('Escape')
    await expect(capture.locator('.mention-autocomplete')).toHaveCount(0)
    await expect(capture.locator('.capture-window .block-editor-input')).toHaveCount(1)
    for (let i = 0; i < 3; i++) await capture.keyboard.press('Backspace')
    // Typed, and saved with the app, but not in Aleph.
    await page.waitForTimeout(1500)
    await expect(text(page, 'First thought')).toHaveCount(0)
    expect(readOrg(ws)).not.toContain('First thought')

    await capture.keyboard.press('Enter')
    await expect(capture.locator('.capture-window .block-editor-input')).toHaveCount(0)
    // The main window hears it.
    await expect(text(page, 'First thought')).toBeVisible({ timeout: 10_000 })

    // The next one is a new draft, and lands after it.
    await quickCaptureFromPalette(page)
    await captureRow(capture, 'Second thought')
    await capture.keyboard.press('Enter')
    await expect(text(page, 'Second thought')).toBeVisible({ timeout: 10_000 })
    await expect.poll(() => readOrg(ws)).toMatch(/\* First thought\n[\s\S]*\* Second thought\n/)

    // Cmd+Enter adds the box to the draft at once, then ticks it (it showed
    // only after the window opened again, 2026-10-11); it lands done.
    await quickCaptureFromPalette(page)
    await captureRow(capture, 'Boxed')
    const box = capture.locator('.capture-window .task-checkbox')
    await capture.keyboard.press('ControlOrMeta+Enter')
    await expect(box).toHaveCount(1)
    await expect(box).not.toHaveClass(/is-done/)
    await capture.keyboard.press('ControlOrMeta+Enter')
    await expect(box).toHaveClass(/is-done/)
    await capture.keyboard.press('Enter')
    await expect.poll(() => readOrg(ws)).toMatch(/\* DONE Boxed\n/)

    // A blank draft lands nothing.
    await quickCaptureFromPalette(page)
    await captureRow(capture, '')
    await capture.keyboard.press('Enter')
    await expect(capture.locator('.capture-window .block-editor-input')).toHaveCount(0)
    await page.waitForTimeout(1500)
    const after = readOrg(ws).slice(readOrg(ws).indexOf('Boxed'))
    expect(after).not.toMatch(/\n\*+ \n/)
    await expect(page.locator('.block-editor-input', { hasText: /^$/ })).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('Add lands the draft; Escape and a click elsewhere keep it, Delete throws it away, a relaunch brings it back', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { app } = ws
    let page = ws.page
    await gotoSection(page, 'Calendar')
    const opened = app.waitForEvent('window')
    await quickCaptureFromPalette(page)
    let capture = await opened
    const row = (c: Page) => c.locator('.capture-window .block-editor-input')

    // The Add button lands it, as Enter does.
    await captureRow(capture, 'Added by the button')
    await capture.locator('.capture-add').click()
    await expect(row(capture)).toHaveCount(0)
    await expect(text(page, 'Added by the button')).toBeVisible({ timeout: 10_000 })

    // Escape puts the window away and keeps the draft.
    await quickCaptureFromPalette(page)
    await captureRow(capture, 'Half a thought')
    await capture.keyboard.press('Escape')
    await quickCaptureFromPalette(page)
    await expect(row(capture)).toHaveText('Half a thought')
    await expect(row(capture)).toBeFocused()

    // So does a click elsewhere.
    await capture.keyboard.type(', more')
    await clickElsewhere(app)
    await quickCaptureFromPalette(page)
    await expect(row(capture)).toHaveText('Half a thought, more')
    await expect(text(page, 'Half a thought')).toHaveCount(0)
    expect(readOrg(ws)).not.toContain('Half a thought')

    // The row's menu keeps what the row holds, and Delete, which throws the draft away.
    await row(capture).click({ button: 'right' })
    // Each entry's label: the menu draws its keys beside it (2026-11-19).
    await expect(capture.locator('.block-context-menu-item .block-context-menu-label')).toHaveText([
      'Add tag', 'Add note', 'Add checkbox', 'Attach file…', 'Delete block',
    ])
    await capture.locator('.block-context-menu-item', { hasText: 'Delete block' }).click()
    await expect(row(capture)).toHaveCount(0)
    await quickCaptureFromPalette(page)
    await expect(row(capture)).toHaveText('')

    // A draft outlives a relaunch.
    await captureRow(capture, 'Kept across launches')
    await capture.keyboard.press('Escape')
    page = await ws.relaunch()
    await gotoSection(page, 'Calendar')
    const reopened = ws.app.waitForEvent('window')
    await quickCaptureFromPalette(page)
    capture = await reopened
    await expect(row(capture)).toHaveText('Kept across launches')
    await capture.keyboard.press('Enter')
    await expect(text(page, 'Kept across launches')).toBeVisible({ timeout: 10_000 })
  } finally {
    await ws.close()
  }
})

test('the global key is held, and Settings › Shortcuts gives it others', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page, app } = ws
    const held = (accelerator: string) =>
      app.evaluate(({ globalShortcut }, a) => globalShortcut.isRegistered(a), accelerator)
    expect(await held('Control+Alt+Space')).toBe(true)

    await gotoSection(page, 'Notebook')
    await page.keyboard.press('ControlOrMeta+,')
    await expect(page.locator('.settings-pane')).toBeVisible()
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Shortcuts' }).click()
    const keys = page.getByLabel('Quick capture keys')
    await expect(keys).toHaveText('⌃⌥Space')

    // Keys every app types are refused.
    await keys.click()
    await page.keyboard.press('Tab')
    await expect(page.locator('.shortcut-notice')).toHaveText('Quick capture works in every app, so its keys need ⌘, ⌃ or ⌥. An F key alone works too.')
    await expect(keys).toHaveText('Type the keys…')

    await page.keyboard.press('Control+Alt+KeyJ')
    await expect(keys).toHaveText('⌃⌥J')
    await expect.poll(() => held('Control+Alt+J')).toBe(true)
    expect(await held('Control+Alt+Space')).toBe(false)
  } finally {
    await ws.close()
  }
})

test('the tag picker gives the caret back to the draft, closed by Escape or a pick, and Enter lands it', async () => {
  // Closed, it left the focus on nothing: typing went nowhere and Enter
  // landed nothing (2026-10-11). The row's own picker does the same in the
  // main window.
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Notes
${drawer('qc100000-0000-4000-a000-000000000001')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** idea
${drawer('qc100000-0000-4000-a000-000000000002')}`)
  try {
    const { page, app } = ws
    const addTag = async (p: Page, editor: ReturnType<Page['locator']>) => {
      await editor.click({ button: 'right' })
      await p.locator('.block-context-menu-item', { hasText: /^Add tag/ }).first().click()
      await expect(p.locator('.block-tag-input')).toBeFocused()
    }
    await gotoSection(page, 'Notebook')
    const notes = text(page, 'Notes')
    await notes.click()
    await addTag(page, notes)
    await page.keyboard.press('Escape')
    await expect(notes).toBeFocused()

    const opened = app.waitForEvent('window')
    await quickCaptureFromPalette(page)
    const capture = await opened
    const row = capture.locator('.capture-window .block-editor-input')
    await captureRow(capture, 'Hello')
    await addTag(capture, row)
    await capture.keyboard.press('Escape')
    await expect(row).toBeFocused()
    await capture.keyboard.type(' there')
    await expect(row).toHaveText('Hello there')

    await addTag(capture, row)
    await capture.keyboard.type('idea')
    await capture.keyboard.press('Enter')
    await expect(capture.locator('.capture-window .block-tag', { hasText: 'idea' })).toHaveCount(1)
    await expect(row).toBeFocused()
    await capture.keyboard.press('Enter')
    await expect.poll(() => readOrg(ws)).toMatch(/\* Hello there +:idea:\n/)
  } finally {
    await ws.close()
  }
})

test("the Edit menu's Select All, with the capture open, selects the draft's text and leaves the main window be", async () => {
  // The menu takes Cmd+A, and sent it to the main window, which selected
  // its rows while the draft's text stayed as it was (2026-10-11).
  const ws = await launchWith(SOURCE)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Notebook')
    const opened = app.waitForEvent('window')
    await quickCaptureFromPalette(page)
    const capture = await opened
    await captureRow(capture, 'Hello world')
    await app.evaluate(({ Menu }) => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const find = (items: Electron.MenuItem[]): Electron.MenuItem | null => {
        for (const item of items) {
          if (item.label === 'Select All') return item
          const inner = item.submenu ? find(item.submenu.items) : null
          if (inner !== null) return inner
        }
        return null
      }
      inPage(find(inPage(Menu.getApplicationMenu()).items)).click()
    })
    await expect.poll(() => capture.evaluate(() => getSelection()?.toString())).toBe('Hello world')
    await page.waitForTimeout(300)
    await expect(page.locator('.outline-item-row.is-selected')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test("the Edit menu's Paste as Clones, with the capture open, pastes into the draft and leaves the main window be", async () => {
  // It went to the main window, as Select All did (2026-10-11).
  const ws = await launchWith(SOURCE)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Notebook')
    await text(page, 'Notes').click()
    const opened = app.waitForEvent('window')
    await quickCaptureFromPalette(page)
    const capture = await opened
    await captureRow(capture, 'Draft ')
    await app.evaluate(({ clipboard }) => clipboard.writeText('pasted'))
    await app.evaluate(({ Menu }) => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const find = (items: Electron.MenuItem[]): Electron.MenuItem | null => {
        for (const item of items) {
          if (item.label === 'Paste as Clones') return item
          const inner = item.submenu ? find(item.submenu.items) : null
          if (inner !== null) return inner
        }
        return null
      }
      inPage(find(inPage(Menu.getApplicationMenu()).items)).click()
    })
    await expect(capture.locator('.capture-window .block-editor-input')).toHaveText('Draft pasted')
    await page.waitForTimeout(500)
    await expect(text(page, 'Notes')).toHaveCount(1)
    await expect(page.locator('.block-editor-input', { hasText: 'pasted' })).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('a shortcut changed in the main window works in an open capture at once', async () => {
  // Each window read the keys once, as it loaded: the capture kept the keys
  // it opened with (2026-10-11).
  const ws = await launchWith(SOURCE)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Notebook')
    const opened = app.waitForEvent('window')
    await quickCaptureFromPalette(page)
    const capture = await opened
    await captureRow(capture, 'Tag me')
    await capture.keyboard.press('ControlOrMeta+t')
    await expect(capture.locator('.block-tag-input')).toHaveCount(0)

    // Settings › Shortcuts saves through the same call: an action's keys are
    // the workspace's settings, which every window takes.
    await page.evaluate(() => window.aleph.setWorkspaceSettings({ shortcuts: { 'row.add-tag': 'Mod+T' } }))
    await capture.locator('.capture-window .block-editor-input').click()
    await capture.keyboard.press('ControlOrMeta+t')
    await expect(capture.locator('.block-tag-input')).toBeFocused()
  } finally {
    await ws.close()
  }
})
