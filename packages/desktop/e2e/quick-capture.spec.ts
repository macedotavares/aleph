// Quick capture (W2, docs/plans/tabs-and-windows.md): the palette's Quick
// capture opens the capture window, which holds one real row; Enter files it
// at the end of today's day node, where the main window shows it, and so does
// the window's Add button; Escape closes an open menu before the window; a
// blank row leaves nothing; a click elsewhere puts the window away and the
// next capture comes back to its row; the row's menu keeps what the row holds;
// the global key is held, and Settings › Shortcuts gives it others, refusing
// keys every app types.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { gotoSection, launchWith, type Workspace } from './workspace.js'

const STAMP = '[2026-10-09 Fri 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Notes
${drawer('qc100000-0000-4000-a000-000000000001')}`

const readOrg = (ws: Workspace) => readFileSync(join(ws.dir, 'workspace.org'), 'utf8')
const palette = (page: Page) => page.getByRole('dialog', { name: 'Actions' })
const text = (page: Page, s: string) => page.locator('.block-editor-input', { hasText: new RegExp(`^${s}$`) }).first()

async function quickCaptureFromPalette(page: Page): Promise<void> {
  await page.keyboard.press('Meta+k')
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

test('a capture lands at the end of today, and a blank one leaves nothing', async () => {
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
    await captureRow(capture, 'First thought')
    await capture.keyboard.press('Enter')
    await expect(capture.locator('.capture-window .block-editor-input')).toHaveCount(0)
    // The main window hears it.
    await expect(text(page, 'First thought')).toBeVisible({ timeout: 10_000 })

    // The next one reuses the window and lands after it.
    await quickCaptureFromPalette(page)
    await captureRow(capture, 'Second thought #i')
    // Escape closes an open menu first; the window stays.
    await expect(capture.locator('.mention-autocomplete')).toBeVisible()
    await capture.keyboard.press('Escape')
    await expect(capture.locator('.mention-autocomplete')).toHaveCount(0)
    await expect(capture.locator('.capture-window .block-editor-input')).toHaveCount(1)
    for (let i = 0; i < 3; i++) await capture.keyboard.press('Backspace')
    await capture.keyboard.press('Enter')
    await expect(text(page, 'Second thought')).toBeVisible({ timeout: 10_000 })
    await expect.poll(() => readOrg(ws)).toMatch(/\* First thought\n[\s\S]*\* Second thought\n/)

    // A blank row goes when the window does.
    await quickCaptureFromPalette(page)
    await captureRow(capture, '')
    await capture.keyboard.press('Escape')
    await expect(capture.locator('.capture-window .block-editor-input')).toHaveCount(0)
    await page.waitForTimeout(1500)
    const after = readOrg(ws).slice(readOrg(ws).indexOf('Second thought'))
    expect(after).not.toMatch(/\n\*+ \n/)
    await expect(page.locator('.block-editor-input', { hasText: /^$/ })).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('the Add button files the row; a click elsewhere keeps it for the next capture', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Calendar')
    const opened = app.waitForEvent('window')
    await quickCaptureFromPalette(page)
    const capture = await opened
    const row = capture.locator('.capture-window .block-editor-input')

    // The Add button files it, as Enter does.
    await captureRow(capture, 'Added by the button')
    await capture.locator('.capture-add').click()
    await expect(row).toHaveCount(0)
    await expect(text(page, 'Added by the button')).toBeVisible({ timeout: 10_000 })

    // A click elsewhere: the window goes, the row stays the capture's.
    await quickCaptureFromPalette(page)
    await captureRow(capture, 'Half a thought')
    await clickElsewhere(app)
    await expect(text(page, 'Half a thought')).toBeVisible({ timeout: 10_000 })
    await quickCaptureFromPalette(page)
    await expect(row).toHaveText('Half a thought')
    await expect(row).toBeFocused()
    await capture.keyboard.type(', finished')
    await capture.keyboard.press('Enter')
    await expect(text(page, 'Half a thought, finished')).toBeVisible({ timeout: 10_000 })
    await expect.poll(() => readOrg(ws)).toMatch(/\* Added by the button\n[\s\S]*\* Half a thought, finished\n/)

    // A blank row has nothing to keep: it goes, and the next capture is new.
    await quickCaptureFromPalette(page)
    await captureRow(capture, '')
    const blankId = await row.getAttribute('data-block-id')
    await clickElsewhere(app)
    await quickCaptureFromPalette(page)
    await expect(row).toHaveCount(1)
    expect(await row.getAttribute('data-block-id')).not.toBe(blankId)

    // The row's menu keeps what the row holds, and Delete.
    await row.click({ button: 'right' })
    await expect(capture.locator('.block-context-menu-item')).toHaveText([
      'Add tag', 'Add note', 'Add checkbox', 'Attach file…', 'Delete block',
    ])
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

    await gotoSection(page, 'Home')
    await page.keyboard.press('Meta+,')
    await expect(page.locator('.settings-pane')).toBeVisible()
    await page.locator('.settings-pane-nav .app-menu-item', { hasText: 'Shortcuts' }).click()
    const keys = page.getByLabel('Quick capture keys')
    await expect(keys).toHaveText('⌃⌥Space')

    // Keys every app types are refused.
    await keys.click()
    await page.keyboard.press('Tab')
    await expect(page.locator('.shortcut-notice')).toContainText('works in every app')
    await expect(keys).toHaveText('Type the keys')

    await page.keyboard.press('Control+Alt+KeyJ')
    await expect(keys).toHaveText('⌃⌥J')
    await expect.poll(() => held('Control+Alt+J')).toBe(true)
    expect(await held('Control+Alt+Space')).toBe(false)
  } finally {
    await ws.close()
  }
})
