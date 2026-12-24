// Writing mode, part 1 (docs/plans/writing-mode.md, backlog #130): the window
// shows its node alone. The sidebar, the titlebar and the side pane fade out
// and stay mounted, inert; the page's furniture goes; the same command, the
// View menu's item and Escape bring it back as it was, and a relaunch opens
// outside it.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'
import { editorWithText } from './rows.js'
import { drawer } from '../test-support/org-headings.js'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Harbour
${drawer('wm130000-0000-4000-a000-000000000001')}**** Moorings
${drawer('wm130000-0000-4000-a000-000000000002')}**** Buoy chains
${drawer('wm130000-0000-4000-a000-000000000003')}*** Workshop
${drawer('wm130000-0000-4000-a000-000000000004')}`

const LAYOUT = '.app-layout'
const MODE = '.app-layout[data-writing-mode="on"]'

async function runAction(page: Page, name: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  const palette = page.getByRole('dialog', { name: 'Actions' })
  await expect(palette).toBeVisible()
  await page.keyboard.type(name)
  await expect(palette.locator('.palette-item', { hasText: name }).first()).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(palette).toHaveCount(0)
}

async function chromeIs(page: Page, shown: boolean): Promise<void> {
  for (const part of ['.sidebar', '.main-titlebar']) {
    await expect(page.locator(`${LAYOUT} > ${part}`)).toHaveCSS('opacity', shown ? '1' : '0')
    if (shown) await expect(page.locator(`${LAYOUT} > ${part}`)).not.toHaveAttribute('inert', /.*/)
    else await expect(page.locator(`${LAYOUT} > ${part}`)).toHaveAttribute('inert', '')
  }
}

/** The page's column, its scroll, and the side pane's tabs: what a pass through the mode leaves as it was. */
async function state(page: Page) {
  return page.evaluate(() => {
    const main = document.querySelector<HTMLElement>('.app-main:not(.app-main--side)')
    if (main === null) throw new Error('no page')
    return {
      scroll: main.scrollTop,
      tabs: [...document.querySelectorAll('.main-titlebar .tab-strip *')].length,
      side: document.querySelector('.side-pane .side-pane-bar')?.textContent ?? null,
      sidebarWidth: document.querySelector('.sidebar')?.getBoundingClientRect().width ?? 0,
    }
  })
}

test('the command goes in and out, and the chrome is inert while it is gone', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await chromeIs(page, true)
    const before = await state(page)

    await editorWithText(page, 'Harbour').click()
    await runAction(page, 'Start writing mode')
    await expect(page.locator(MODE)).toHaveCount(1)
    await chromeIs(page, false)
    // The page's column is in the middle of the window.
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const main = document.querySelector<HTMLElement>('.app-main:not(.app-main--side)')
          const inner = main?.querySelector<HTMLElement>('.app-main-inner')
          if (main === null || !inner) throw new Error('no page')
          const m = main.getBoundingClientRect()
          const i = inner.getBoundingClientRect()
          return Math.abs(i.left + i.width / 2 - (m.left + main.clientWidth / 2))
        }),
      )
      .toBeLessThan(1)

    // Tab reaches nothing hidden.
    await page.keyboard.press('Escape')
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab')
      expect(await page.evaluate(() => document.activeElement?.closest('.sidebar, .main-titlebar, .side-pane') !== null)).toBe(false)
    }

    await runAction(page, 'Leave writing mode')
    await expect(page.locator(MODE)).toHaveCount(0)
    await chromeIs(page, true)
    expect(await state(page)).toEqual(before)
  } finally {
    await ws.close()
  }
})

test('Escape takes two presses from a row, and the second leaves', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await editorWithText(page, 'Harbour').click()
    await runAction(page, 'Start writing mode')
    await expect(page.locator(MODE)).toHaveCount(1)
    await editorWithText(page, 'Workshop').click()
    await page.keyboard.press('Escape')
    // The first ends the edit, as everywhere.
    await expect(editorWithText(page, 'Workshop')).not.toBeFocused()
    await expect(page.locator(MODE)).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(page.locator(MODE)).toHaveCount(0)
    await chromeIs(page, true)
  } finally {
    await ws.close()
  }
})

test('the page keeps its title and rows, loses its path and Properties, and a link keeps the mode', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    await editorWithText(page, 'Write the thing').click()
    await page.keyboard.press('ControlOrMeta+.')
    const main = '.app-main:not(.app-main--side)'
    await expect(page.locator(`${main} .hoist-title`)).toBeVisible()
    await expect(page.locator(`${main} .breadcrumb-bar`)).toBeVisible()
    await expect(page.locator(`${main} .property-table`)).toBeVisible()
    await runAction(page, 'Start writing mode')
    await expect(page.locator(MODE)).toHaveCount(1)
    await expect(page.locator(`${main} .hoist-title`)).toBeVisible()
    await expect(page.locator(`${main} .breadcrumb-bar`)).toHaveCount(0)
    await expect(page.locator(`${main} .property-table`)).toHaveCount(0)
    await runAction(page, 'Leave writing mode')
    await expect(page.locator(`${main} .breadcrumb-bar`)).toBeVisible()
    await expect(page.locator(`${main} .property-table`)).toBeVisible()
  } finally {
    await ws.close()
  }
})

test('a section the mode does not take leaves it, and the command is off there', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await runAction(page, 'Start writing mode')
    await expect(page.locator(MODE)).toHaveCount(1)
    // Cmd+3 opens the Graph, a section the mode doesn't take.
    await page.keyboard.press('ControlOrMeta+3')
    await expect(page.locator(MODE)).toHaveCount(0)
    await chromeIs(page, true)
    await page.keyboard.press('ControlOrMeta+k')
    const palette = page.getByRole('dialog', { name: 'Actions' })
    await page.keyboard.type('writing mode')
    await expect(palette.locator('.palette-item', { hasText: 'writing mode' })).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('the View menu item toggles it and its tick follows, and a relaunch opens outside the mode', async () => {
  const ws = await launchWith(SOURCE)
  let { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const item = () =>
      ws.app.evaluate(({ Menu }) => {
        const it = Menu.getApplicationMenu()?.getMenuItemById('writing-mode')
        return it === null || it === undefined ? null : { label: it.label, checked: it.checked }
      })
    expect(await item()).toEqual({ label: 'Writing Mode', checked: false })
    await ws.app.evaluate(({ Menu }) => {
      Menu.getApplicationMenu()?.getMenuItemById('writing-mode')?.click()
    })
    await expect(page.locator(MODE)).toHaveCount(1)
    await expect.poll(item).toEqual({ label: 'Writing Mode', checked: true })
    await ws.app.evaluate(({ Menu }) => {
      Menu.getApplicationMenu()?.getMenuItemById('writing-mode')?.click()
    })
    await expect(page.locator(MODE)).toHaveCount(0)
    await expect.poll(item).toEqual({ label: 'Writing Mode', checked: false })

    await runAction(page, 'Start writing mode')
    await expect(page.locator(MODE)).toHaveCount(1)
    page = await ws.relaunch()
    await gotoSection(page, 'Notebook')
    await expect(page.locator(MODE)).toHaveCount(0)
    await chromeIs(page, true)
  } finally {
    await ws.close()
  }
})

test('the key a person gives it in Settings runs it', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page.keyboard.press('ControlOrMeta+,')
    await expect(page.locator('.settings-pane')).toBeVisible()
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Shortcuts' }).click()
    const keys = page.getByLabel('Writing mode keys')
    await expect(keys).toHaveText('None')
    await keys.click()
    await page.keyboard.press('ControlOrMeta+Shift+J')
    await expect(keys).toHaveText('⇧⌘J')
    await page.keyboard.press('Escape')
    await expect(page.locator('.settings-pane')).toHaveCount(0)
    await page.keyboard.press('ControlOrMeta+Shift+J')
    await expect(page.locator(MODE)).toHaveCount(1)
    await page.keyboard.press('ControlOrMeta+Shift+J')
    await expect(page.locator(MODE)).toHaveCount(0)
  } finally {
    await ws.close()
  }
})
