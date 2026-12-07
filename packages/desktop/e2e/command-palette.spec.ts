// The command palette and `/` (K1, docs/plans/command-palette.md): Cmd+K
// lists the actions, each with its key, and runs one; a row's actions run
// on the row the palette opened over, the caret given back; `/` where a
// word starts offers the row's actions under the caret, and its text goes.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const CODE = 'kp000000-0000-4000-a000-000000000001'
const TRAIL = 'kp000000-0000-4000-a000-000000000002'
const WORDS = 'kp000000-0000-4000-a000-000000000003'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** npm install
${drawer(CODE)}*** Reading list
${drawer(TRAIL)}*** and/or 9/10
${drawer(WORDS)}`

const readOrg = (ws: Workspace) => workspaceText(ws.dir)
const palette = (ws: Workspace) => ws.page.getByRole('dialog', { name: 'Actions' })

test('Cmd+K lists the actions with their keys, and runs one', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page.keyboard.press('ControlOrMeta+k')
    await expect(palette(ws)).toBeVisible()
    await expect(palette(ws).getByText('Go to', { exact: true })).toBeVisible()
    await expect(palette(ws).locator('.palette-item', { hasText: 'Back' }).locator('.palette-item-keys')).toHaveText('⌘[')
    await page.keyboard.type('calend')
    await expect(palette(ws).locator('.global-search-item--selected')).toContainText('Calendar')
    await page.keyboard.press('Enter')
    await expect(palette(ws)).toHaveCount(0)
    await expect(page.locator('.sidebar-item--active')).toContainText('Calendar')

    // Escape closes it with nothing run.
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.press('Escape')
    await expect(palette(ws)).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

// A row the palette opened under the resting pointer took the selection,
// so Enter ran it (the backlog, 2026-10-24).
// The Inbox of 2026-11-18: with the theme set in Settings, Cmd+K offered
// the theme you were on. It offers the other two.
test('Cmd+K offers every theme but the one set in Settings', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.keyboard.press('ControlOrMeta+,')
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Appearance' }).click()
    await page.locator('.settings-pane').getByRole('radio', { name: 'Dark' }).click()
    await page.getByRole('button', { name: 'Close settings' }).click()
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('theme', { delay: 20 })
    const names = palette(ws).locator('.palette-item-name')
    await expect(names).toContainText(['Theme: Auto', 'Theme: Light'])
    expect(await names.allTextContents()).not.toContain('Theme: Dark')
  } finally {
    await ws.close()
  }
})

test('Enter runs the best match wherever the pointer rests', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  const twoFrames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  try {
    await gotoSection(page, 'Notebook')
    await page.keyboard.press('ControlOrMeta+k')
    const third = present(await palette(ws).locator('.palette-item').nth(2).boundingBox())
    await page.keyboard.press('Escape')
    await expect(palette(ws)).toHaveCount(0)
    // The pointer rests over the third row's place, and the palette opens.
    await page.mouse.move(third.x + third.width / 2, third.y + third.height / 2)
    await page.keyboard.press('ControlOrMeta+k')
    await expect(palette(ws).locator('.palette-item').first()).toBeVisible()
    // The hover a row under the pointer gets lands at a frame after it shows.
    await twoFrames()
    await expect(palette(ws).locator('.palette-item').first()).toHaveClass(/global-search-item--selected/)
    await page.keyboard.type('calend')
    await twoFrames()
    await expect(palette(ws).locator('.global-search-item--selected')).toContainText('Calendar')
    await page.keyboard.press('Enter')
    await expect(palette(ws)).toHaveCount(0)
    await expect(page.locator('.sidebar-item--active')).toContainText('Calendar')
  } finally {
    await ws.close()
  }
})

test('every command with keys is in the palette: a level of the outline expands from it', async () => {
  // Every command that has a shortcut is offered in the palette too.
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Project
${drawer('kp000000-0000-4000-a000-000000000011')}**** A step
${drawer('kp000000-0000-4000-a000-000000000012')}`)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page.keyboard.press('ControlOrMeta+k')
    for (const [name, keys] of [
      ['Expand a level', '⌥⌘→'], ['Collapse a level', '⌥⌘←'], ['Up a level', '⇧⌘.'],
      ['New window', '⇧⌘N'], ['Select all', '⌘A'], ['Paste as clones', '⇧⌘V'],
    ] as const) {
      await expect(palette(ws).locator('.palette-item', { hasText: name }).locator('.palette-item-keys')).toHaveText(keys)
    }
    await page.keyboard.type('expand a level')
    await expect(palette(ws).locator('.global-search-item--selected')).toContainText('Expand a level')
    await page.keyboard.press('Enter')
    await expect(page.locator('.block-editor-input', { hasText: /^A step$/ })).toBeVisible()
  } finally {
    await ws.close()
  }
})

test('a row’s action runs on the row the palette opened over, and Bold on its selection', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const row = page.locator('.block-editor-input', { hasText: /^npm install$/ })
    await row.click()
    await page.keyboard.press('ControlOrMeta+k')
    await expect(palette(ws).getByText('Row', { exact: true })).toBeVisible()
    await page.keyboard.type('code block')
    await page.keyboard.press('Enter')
    await expect(page.locator('.outline-item-row.is-code-block')).toHaveCount(1)
    await expect.poll(() => readOrg(ws)).toMatch(/#\+begin_src/i)

    // Text actions press their key on the row: Bold on the selected words.
    const words = page.locator('.block-editor-input', { hasText: /^and\/or/ })
    await words.click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowLeft')
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('bold')
    await page.keyboard.press('Enter')
    await expect(words.locator('.em-bold')).toHaveText('9/10')
    await expect.poll(() => readOrg(ws)).toContain('*** and/or *9/10*\n')
  } finally {
    await ws.close()
  }
})

test('/ where a word starts offers the row’s actions; inside a word it is text', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const row = page.locator('.block-editor-input', { hasText: /^Reading list/ }).first()
    await row.click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.type(' /code', { delay: 30 })
    const menu = page.locator('.action-autocomplete-item')
    await expect(menu.first()).toContainText('Turn into code block')
    await page.keyboard.press('Enter')
    await expect(menu).toHaveCount(0)
    await expect.poll(() => readOrg(ws)).toMatch(/:ID: kp000000-0000-4000-a000-000000000002\n(:[A-Z]+: .*\n)*:KIND: code\n/)
    expect(readOrg(ws)).not.toContain('/code')

    // A / inside a word, or a path, opens nothing.
    const words = page.locator('.block-editor-input', { hasText: /^and\/or/ })
    await words.click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.type(' x/bold /etc/bold', { delay: 30 })
    await expect(menu).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

// The answer, 2026-11-13: Cmd+K offers every setting. A switch or a choice
// sets its value at once, one action per state it can take, its current one
// left out; a value typed or slid opens Settings at its row, its control
// focused.
test('Cmd+K sets a switch or a choice at once, and opens Settings at a value’s row', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  const names = () => palette(ws).locator('.palette-item-name').allInnerTexts()
  const run = async (typed: string, name: string) => {
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type(typed)
    await expect(palette(ws).locator('.global-search-item--selected')).toHaveText(name)
    await page.keyboard.press('Enter')
    await expect(palette(ws)).toHaveCount(0)
  }
  try {
    await gotoSection(page, 'Notebook')
    await page.keyboard.press('ControlOrMeta+k')
    await expect(palette(ws).locator('.global-search-group-label', { hasText: /^Settings$/ })).toBeVisible()
    const offered = await names()
    expect(offered).toContain('Theme: Dark')
    expect(offered).toContain('Page width: Wide')
    expect(offered).toContain('Chrome hue…')
    // The state it holds is left out.
    expect(offered).not.toContain('Page width: Standard')
    expect(offered.filter((n) => n.startsWith('Turn spellcheck'))).toHaveLength(1)
    await page.keyboard.press('Escape')

    await run('theme: dark', 'Theme: Dark')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await run('page width: wide', 'Page width: Wide')
    await expect(page.locator('html')).toHaveAttribute('data-page-width', 'wide')
    await page.keyboard.press('ControlOrMeta+k')
    expect(await names()).not.toContain('Page width: Wide')
    expect(await names()).toContain('Page width: Standard')
    await page.keyboard.press('Escape')
    await run('page width: standard', 'Page width: Standard')

    // A value: Settings at its row, its control focused.
    await run('chrome hue', 'Chrome hue…')
    await expect(page.locator('.settings-pane')).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[data-setting]')?.getAttribute('data-setting') ?? null)).toBe('chrome-hue')
    // Asked again for another, from Settings open: its section and row.
    await run('nodes in recent', 'Nodes in Recent…')
    await expect(page.locator('.settings-pane-title')).toHaveText('Sidebar')
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[data-setting]')?.getAttribute('data-setting') ?? null)).toBe('recent-count')
    // With Recent off its count is hidden, and the palette lands on Recent's switch (2026-11-17).
    await page.getByRole('switch', { name: 'Show Recent' }).click()
    await expect(page.locator('.settings-pane [data-setting="recent-count"]')).toHaveCount(0)
    await run('nodes in recent', 'Nodes in Recent…')
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[data-setting]')?.getAttribute('data-setting') ?? null)).toBe('sidebar-list:recent')
  } finally {
    await ws.close()
  }
})
