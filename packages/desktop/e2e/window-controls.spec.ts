// The window's controls (the Ports run of 2026-12-01): on Windows and Linux
// the hidden title bar left no minimize, maximize or close at all, so the
// overlay draws them at the top right (`windowControls`, platform.ts), as tall
// as the band, and what sits on the band's line keeps clear of them: the
// titlebar's row, and the side pane's bar with its × at the end. The Mac
// keeps its traffic lights and no overlay.
//
// What made room for the lights makes none off the Mac (design-system D143):
// the sidebar's switcher stands on the titlebar's line, a hidden sidebar
// opens no gap. The settings window draws one × at its page's top right on
// every system (2026-12-15), its rail's first row on the title's line, and
// cannot be dragged up into the band the main window's controls stand in. The chrome's tooltips write keys as the system does.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'
import { centreBelow, elementInk, textInk } from './ink.js'
import { present } from '@aleph/shared'
import { madeAt } from '../test-support/org-headings.js'

const STAMP = '[2026-12-01 Tue 09:00]'
const { drawer } = madeAt(STAMP)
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
    const overlay = (navigator as Navigator & { windowControlsOverlay: { visible: boolean; getTitlebarAreaRect(): DOMRect } }).windowControlsOverlay
    const area = overlay.getTitlebarAreaRect()
    return { visible: overlay.visible, controlsAt: area.x + area.width, height: area.height, width: window.innerWidth }
  })

/** The right edge of an element's box. */
async function rightOf(el: Locator): Promise<number> {
  const box = await el.boundingBox()
  expect(box).not.toBeNull()
  return present(box).x + present(box).width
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
    await gotoSection(page, 'Notebook')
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

/** The look the system gives the window's controls (`WINDOW_CONTROLS`). */
const LOOK = process.platform === 'darwin' ? 'lights' : process.platform === 'win32' ? 'captions' : 'rounds'

/** An element's box, its centre line with it. */
async function boxOf(el: Locator): Promise<{ x: number; y: number; right: number; middle: number }> {
  const box = await el.boundingBox()
  expect(box).not.toBeNull()
  return { x: present(box).x, y: present(box).y, right: present(box).x + present(box).width, middle: present(box).y + present(box).height / 2 }
}

test('the sidebar makes room for traffic lights on the Mac alone', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    expect(await page.evaluate(() => document.documentElement.dataset['windowControls'])).toBe(LOOK)
    const switcher = await boxOf(page.locator('.sidebar-workspace-trigger'))
    const button = await boxOf(page.locator('.main-titlebar .titlebar-btn').first())
    // The tooltips name the keys as the system writes them.
    await expect(page.getByRole('button', { name: 'Back', exact: true })).toHaveAttribute('title', LOOK === 'lights' ? 'Back (⌘[)' : 'Back (Ctrl+[)')
    if (LOOK === 'lights') {
      // Under the lights' strip, the band.
      expect(switcher.y).toBeGreaterThanOrEqual(52)
    } else {
      // On the titlebar's line, beside its buttons.
      expect(Math.abs(switcher.middle - button.middle)).toBeLessThanOrEqual(0.5)
      expect(button.middle).toBe(26)
    }

    // A hidden sidebar: the buttons move to the window's edge, past the
    // lights' gap on the Mac.
    await page.getByRole('button', { name: 'Hide sidebar' }).click()
    await expect(page.locator('.app-layout--sidebar-hidden')).toHaveCount(1)
    await expect.poll(async () => (await boxOf(page.locator('.main-titlebar .titlebar-btn').first())).x).toBe(LOOK === 'lights' ? 108 : 12)
  } finally {
    await ws.close()
  }
})

test('the settings window closes from one × at its page’s top right, and can’t be dragged under the main window’s controls', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const pane = page.locator('.settings-pane')
    await expect(pane).toBeVisible()
    // The window grows as it opens (`aleph-pop`): measured once it rests.
    await pane.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)))
    await expect(pane.locator('.window-controls')).toHaveCount(0)
    const frame = await boxOf(pane)
    const title = await boxOf(pane.locator('.settings-pane-title'))
    const close = await boxOf(pane.locator('.settings-pane-toolbar').getByRole('button', { name: 'Close settings' }))
    const row = await boxOf(pane.locator('.settings-pane-nav-list .sidebar-item').first())
    expect(Math.abs(close.middle - title.middle)).toBeLessThanOrEqual(0.75)
    expect(Math.abs(row.middle - title.middle)).toBeLessThanOrEqual(0.75)
    expect(frame.right - close.right).toBeGreaterThan(0)
    // The × on the title's line by its pixels: the capital W has no descender.
    const cross = await elementInk(page, pane.locator('.settings-pane-toolbar svg.icon'))
    const capital = await textInk(page, pane.locator('.settings-pane-title'), 'W')
    expect(Math.abs(centreBelow(cross, capital))).toBeLessThanOrEqual(0.75)
    // Dragged far up and left, the window stops below the band.
    const bar = await boxOf(pane.locator('.settings-pane-nav > .settings-pane-titlebar'))
    await page.mouse.move(bar.x + 20, bar.y + 10)
    await page.mouse.down()
    await page.mouse.move(0, 0, { steps: 5 })
    await page.mouse.up()
    const moved = await boxOf(pane)
    expect(moved.y).toBeGreaterThanOrEqual(52)
    await pane.getByRole('button', { name: 'Close settings' }).click()
    await expect(pane).toHaveCount(0)
  } finally {
    await ws.close()
  }
})
