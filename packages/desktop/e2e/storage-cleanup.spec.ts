// Settings › Storage › Clean up… (backlog #1354): the dialog lists each unused
// file with its preview, name, size and a tick box (ticked by default), in a
// scrolling list, with Select all and Clear selection; only the ticked files
// go to the Trash. A row's tick box, preview, name and size sit on one line,
// measured from pixels in both themes.
import { expect, test } from '@playwright/test'
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright'
import { launchWith } from './workspace.js'
import { centreBelow, elementInk, textInk } from './ink.js'
import { madeAt } from '../test-support/org-headings.js'

const { drawer } = madeAt('[2026-09-28 Mon 09:00]', '[2026-09-28 Mon 09:00]')
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha
${drawer('aa000000-0000-4000-a000-000000000001')}`

// A 1×1 red PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

async function openCleanUp(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+,')
  await page.locator('.settings-pane').waitFor()
  await page.locator('.settings-pane-nav button', { hasText: 'Storage' }).click()
  await page.locator('.settings-item .btn', { hasText: 'Clean up…' }).click()
  await page.locator('.confirm-dialog').waitFor()
}

test('the dialog lists each unused file, ticked, and only the ticked ones go to the Trash', async () => {
  const ws = await launchWith(ORG)
  const assets = join(ws.dir, 'assets')
  try {
    const { page } = ws
    mkdirSync(assets, { recursive: true })
    writeFileSync(join(assets, 'AB12.png'), PNG)
    writeFileSync(join(assets, 'notes.txt'), 'twelve bytes')
    writeFileSync(join(assets, 'tune.mp3'), Buffer.alloc(2048))
    await openCleanUp(page)
    const dialog = page.locator('.confirm-dialog')
    const rows = dialog.locator('.unused-file')
    const move = dialog.locator('.btn', { hasText: 'Move to Trash' })

    // Each file: a preview, its name, its size, a tick box ticked by default.
    await expect(rows).toHaveCount(3)
    await expect(rows.locator('.unused-file-name')).toHaveText(['AB12.png', 'notes.txt', 'tune.mp3'])
    await expect(rows.locator('.unused-file-size')).toHaveText(['70 B', '12 B', '2 KB'])
    await expect(rows.locator('.unused-file-preview img.file-chip-thumb')).toHaveCount(1)
    await expect(rows.locator('.unused-file-preview .file-chip-mark--file')).toHaveCount(1)
    await expect(rows.locator('.unused-file-preview .file-chip-mark--audio')).toHaveCount(1)
    await expect(rows.locator('[role="checkbox"][aria-checked="true"]')).toHaveCount(3)
    await expect(dialog.locator('.confirm-title')).toHaveText('Move 3 unused files to Finder’s Trash?')
    await expect(dialog).toContainText('3 of 3 selected')

    // Unticking a file takes it out of the count; Clear selection and Select all move every tick.
    await rows.nth(1).locator('[role="checkbox"]').click()
    await expect(dialog).toContainText('2 of 3 selected')
    await expect(dialog.locator('.confirm-title')).toHaveText('Move 2 unused files to Finder’s Trash?')
    await dialog.locator('.btn', { hasText: 'Clear selection' }).click()
    await expect(dialog).toContainText('0 of 3 selected')
    await expect(dialog.locator('.confirm-title')).toHaveText('Choose the files to move to Finder’s Trash')
    await expect(move).toBeDisabled()
    await dialog.locator('.btn', { hasText: 'Select all' }).click()
    await expect(dialog).toContainText('3 of 3 selected')
    await expect(move).toBeEnabled()

    // A click on the row ticks it as well.
    await rows.nth(1).locator('.unused-file-name').click()
    await expect(rows.nth(1).locator('[role="checkbox"]')).toHaveAttribute('aria-checked', 'false')

    // Only the two ticked files go.
    await move.click()
    await expect.poll(() => readdirSync(assets)).toEqual(['notes.txt'])
    const unused = page.locator('.settings-item', { hasText: 'Unused' }).locator('.settings-item-description')
    await expect(unused).toHaveText('1 file (12 B) isn’t linked from any node. Aleph moved 2 files to Finder’s Trash.')
  } finally {
    await ws.close()
  }
})

test('a row’s tick box, preview, name and size share one centre line, in both themes', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    mkdirSync(join(ws.dir, 'assets'), { recursive: true })
    writeFileSync(join(ws.dir, 'assets', 'AB12.png'), PNG)
    writeFileSync(join(ws.dir, 'assets', 'CD34.txt'), 'twelve bytes')
    await openCleanUp(page)
    const rows = page.locator('.confirm-dialog .unused-file')
    await expect(rows).toHaveCount(2)
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t)
      }, theme)
      await page.waitForTimeout(400)
      for (let i = 0; i < 2; i++) {
        const row = rows.nth(i)
        const tick = await elementInk(page, row.locator('[role="checkbox"]'), 1)
        const preview = await elementInk(page, row.locator('.unused-file-preview > *'), 1)
        const name = await textInk(page, row.locator('.unused-file-name'), i === 0 ? 'AB12' : 'CD34')
        const size = await textInk(page, row.locator('.unused-file-size'), i === 0 ? '70' : '12')
        for (const [what, ink] of [
          ['preview', preview],
          ['name', name],
          ['size', size],
        ] as const) {
          expect(Math.abs(centreBelow(ink, tick)), `${theme}, row ${i}: ${what} against the tick box`).toBeLessThanOrEqual(0.75)
        }
      }
    }
  } finally {
    await ws.close()
  }
})

test('a long list scrolls inside the dialog', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    mkdirSync(join(ws.dir, 'assets'), { recursive: true })
    for (let i = 0; i < 30; i++) writeFileSync(join(ws.dir, 'assets', `file-${String(i).padStart(2, '0')}.txt`), 'x')
    await openCleanUp(page)
    const dialog = page.locator('.confirm-dialog')
    const list = dialog.locator('.unused-files-list')
    await expect(list.locator('.unused-file')).toHaveCount(30)
    const fits = await list.evaluate((el) => ({ scrolls: el.scrollHeight > el.clientHeight, height: el.clientHeight }))
    expect(fits.scrolls).toBe(true)
    expect(fits.height).toBeLessThanOrEqual(240)
    const box = await dialog.boundingBox()
    expect(box?.height ?? 9999).toBeLessThan(560)
  } finally {
    await ws.close()
  }
})
