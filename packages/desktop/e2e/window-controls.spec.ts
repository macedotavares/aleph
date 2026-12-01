// The window's controls (the Ports run of 2026-12-01): on Windows and Linux
// the hidden title bar left no minimize, maximize or close at all, so the
// overlay draws them at the top right (`windowControls`, platform.ts), as tall
// as the band, and what sits on the band's line keeps clear of them: the
// titlebar's row, and the side pane's bar with its × at the end. The Mac
// keeps its traffic lights and no overlay.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-12-01 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A plan
${drawer('wc000000-0000-4000-a000-000000000001')}*** A list of books
${drawer('wc000000-0000-4000-a000-000000000002')}`

const main = (page: Page) => page.locator('.app-main:not(.app-main--side)')
const row = (scope: Locator, title: string) =>
  scope.locator('.outline-item-row[data-row-key]', { has: scope.page().locator('.block-editor-input', { hasText: new RegExp(`^${title}$`) }) }).first()

/** The overlay as the page sees it: where the titlebar's area ends, the controls begin. */
const overlayOf = (page: Page) =>
  page.evaluate(() => {
    const overlay = navigator.windowControlsOverlay
    const area = overlay.getTitlebarAreaRect()
    return { visible: overlay.visible, controlsAt: area.x + area.width, height: area.height, width: window.innerWidth }
  })

/** The right edge of an element's box. */
async function rightOf(el: Locator): Promise<number> {
  const box = await el.boundingBox()
  expect(box).not.toBeNull()
  return box!.x + box!.width
}

test('the window’s controls stand at the top right, clear of the titlebar and the side pane’s ×', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    const overlay = await overlayOf(page)
    if (process.platform === 'darwin') {
      expect(overlay.visible).toBe(false)
      return
    }
    expect(overlay.visible).toBe(true)
    expect(overlay.height).toBe(52)
    expect(overlay.controlsAt).toBeGreaterThan(0)
    expect(overlay.controlsAt).toBeLessThan(overlay.width)

    // The titlebar's row ends before the controls.
    expect(await rightOf(page.locator('.main-titlebar'))).toBeLessThanOrEqual(overlay.controlsAt)

    // A tool in the side pane: its bar runs to the window's edge, under the
    // controls, and its × stops before them.
    await gotoSection(page, 'Home')
    await row(main(page), 'A plan').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Connect…' }).click()
    await expect(page.locator('.picker-popover')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.helper-pane')).toBeVisible()
    const close = page.locator('.side-pane .side-pane-bar .titlebar-btn').last()
    await expect(close).toBeVisible()
    expect(await rightOf(close)).toBeLessThanOrEqual(overlay.controlsAt)
    // And the main titlebar, beside the pane, still ends before it.
    expect(await rightOf(page.locator('.main-titlebar'))).toBeLessThanOrEqual(overlay.controlsAt)
  } finally {
    await ws.close()
  }
})
