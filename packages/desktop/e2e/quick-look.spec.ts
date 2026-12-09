// Quick Look (backlog #146): Space on the one selected row, when its text
// holds an image or a PDF, opens it large, and Space again closes it, as the
// Finder's Quick Look does. A row with no such file, or two rows selected,
// and Space does nothing new.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith, type Workspace } from './workspace.js'
import { pdfOf, waitForText } from './pdf-fixture.js'
import { drawer } from '../test-support/org-headings.js'

// A 1×1 red PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Harbour at dusk [[file:assets/harbour.png][harbour.png]]
${drawer('ql146000-0000-4000-a000-000000000001')}*** Tide tables [[file:assets/tides.pdf][tides.pdf]]
${drawer('ql146000-0000-4000-a000-000000000002')}*** Ferry times
${drawer('ql146000-0000-4000-a000-000000000003')}`

async function open(): Promise<Workspace> {
  const ws = await launchWith(SOURCE)
  const assets = join(ws.dir, 'assets')
  mkdirSync(assets, { recursive: true })
  writeFileSync(join(assets, 'harbour.png'), PNG)
  writeFileSync(join(assets, 'tides.pdf'), pdfOf([['High water at noon'], ['Low water at six']]))
  await gotoSection(ws.page, 'Notebook')
  return ws
}

/** The row whose text starts with `words`, a chip after them. */
const rowOf = (page: Page, words: string) =>
  page.locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input', { hasText: words }) }).first()

/** Cmd+click on the row's words: the row alone selected, no caret in it. */
async function select(page: Page, words: string): Promise<void> {
  await rowOf(page, words)
    .locator('.block-editor-input')
    .first()
    .click({ modifiers: ['ControlOrMeta'], position: { x: 4, y: 6 } })
  await expect(page.locator('.outline-item-row.is-selected')).toHaveCount(1)
}

const viewer = (page: Page) => page.locator('.attachment-lightbox')

test('Space opens a selected row’s image large and closes it, and opens it again', async () => {
  const ws = await open()
  const { page } = ws
  try {
    await select(page, 'Harbour at dusk')
    await page.keyboard.press('Space')
    await expect(viewer(page).locator('img')).toHaveCount(1)
    await expect(viewer(page)).toHaveAttribute('aria-label', 'harbour.png')
    await page.keyboard.press('Space')
    await expect(viewer(page)).toHaveCount(0)
    // The row stays selected: Space looks again, and Esc closes as well.
    await expect(page.locator('.outline-item-row.is-selected')).toHaveCount(1)
    await page.keyboard.press('Space')
    await expect(viewer(page).locator('img')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(viewer(page)).toHaveCount(0)
    // Nothing was typed into the row.
    await expect(rowOf(page, 'Harbour at dusk').locator('.block-editor-input').first()).toHaveText(/^Harbour at dusk harbour\.png\u200b?$/)
  } finally {
    await ws.close()
  }
})

test('Space opens a selected row’s PDF in the viewer and closes it; a row with no file, or two rows, open nothing', async () => {
  const ws = await open()
  const { page } = ws
  try {
    await select(page, 'Tide tables')
    await page.keyboard.press('Space')
    await expect(page.locator('.attachment-lightbox--pdf')).toBeVisible()
    await waitForText(page, 1, 'High water at noon')
    await page.keyboard.press('Space')
    await expect(viewer(page)).toHaveCount(0)

    await page.keyboard.press('Escape')
    await select(page, 'Ferry times')
    await page.keyboard.press('Space')
    await page.waitForTimeout(300)
    await expect(viewer(page)).toHaveCount(0)

    // Two rows, one with an image: no viewer either.
    await rowOf(page, 'Harbour at dusk')
      .locator('.block-editor-input')
      .first()
      .click({ modifiers: ['ControlOrMeta'], position: { x: 4, y: 6 } })
    await expect(page.locator('.outline-item-row.is-selected')).toHaveCount(2)
    await page.keyboard.press('Space')
    await page.waitForTimeout(300)
    await expect(viewer(page)).toHaveCount(0)
  } finally {
    await ws.close()
  }
})
