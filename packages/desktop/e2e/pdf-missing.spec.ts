// A PDF named by a clipping's source arrow (backlog #1353): after the PDF's
// row is renamed the arrow still opens the file under its new name, and when
// the file is gone from assets/ the viewer says so in place of a blank page.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { pdfOf } from './pdf-fixture.js'

const STAMP = '[2026-12-07 Mon 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const PAPER = 'pm000000-0000-4000-a000-000000000001'
const CLIP = 'pm000000-0000-4000-a000-000000000002'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** [[file:assets/paper.pdf][paper.pdf]]
${drawer(PAPER)}*** Reading notes
${drawer('pm000000-0000-4000-a000-000000000003')}***${' '}
${drawer(CLIP, ':KIND: quote\n:NOTER_PAGE: (2 . 0.0707)\n:NOTER_DOCUMENT: assets/paper.pdf\n')}#+begin_quote
Second page has more words
#+end_quote
`

const PDF = () => pdfOf([['Hello from the first page'], ['Second page has more words']])

test('the source arrow opens a PDF whose row was renamed', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    const assets = join(ws.dir, 'assets')
    mkdirSync(assets, { recursive: true })
    writeFileSync(join(assets, 'paper.pdf'), PDF())
    await gotoSection(page, 'Notebook')

    // Renamed as the app does: on the file's own page, its title renames the file.
    await page.locator('.file-chip[data-file-path="assets/paper.pdf"]').first().click()
    await page.keyboard.press('ControlOrMeta+.')
    const title = page.locator('.hoist-title--file')
    await expect(title).toHaveText('paper.pdf')
    await title.locator('.hoist-title-stem').click()
    await page.evaluate(() => {
      const range = document.createRange()
      const stem = document.querySelector('.hoist-title-stem')
      if (stem === null) return
      range.selectNodeContents(stem)
      const sel = getSelection()
      sel?.removeAllRanges()
      sel?.addRange(range)
    })
    await page.keyboard.type('renamed')
    await page.keyboard.press('Enter')
    await expect(title).toHaveText('renamed.pdf')
    await expect.poll(() => existsSync(join(assets, 'renamed.pdf'))).toBe(true)
    expect(existsSync(join(assets, 'paper.pdf'))).toBe(false)
    await page.getByRole('button', { name: 'Back' }).click()

    const quote = page.locator('.outline-item-row.is-quote-block').first()
    await expect(quote.locator('.quote-page-mark')).toHaveAttribute('aria-label', 'Open renamed.pdf at page 2')
    await quote.locator('.quote-page-mark').click()
    await expect(page.locator('.pdf-viewer')).toBeVisible()
    await expect(page.locator('.pdf-viewer-page-count')).toHaveText('/ 2')
    await expect(page.locator('.pdf-viewer-missing')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('a PDF whose file is gone from assets/ shows a message in place of a blank page', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    // No file in assets/: it was never there, or a cleanup took it. The app
    // keeps a PDF it has already read, so the file is absent from the start.
    await gotoSection(page, 'Notebook')

    await page.locator('.outline-item-row.is-quote-block').first().locator('.quote-page-mark').click()
    const message = page.locator('.pdf-viewer-missing')
    await expect(message).toBeVisible({ timeout: 20_000 })
    await expect(message).toContainText('Aleph can’t find this PDF.')
    await expect(message).toContainText('Its file is no longer in the assets folder. If it’s in your Trash, put it back.')
    await expect(page.locator('.pdf-viewer-pane .page')).toHaveCount(0)
    // Centred in the pane, text only (no icon beside it, so no ink check).
    const [m, body] = await Promise.all([message.boundingBox(), page.locator('.pdf-viewer-body').boundingBox()])
    if (m === null || body === null) throw new Error('the message or the pane has no box')
    expect(Math.abs(m.x + m.width / 2 - (body.x + body.width / 2))).toBeLessThan(1)
    await page.keyboard.press('Escape')
    await expect(page.locator('.pdf-viewer')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})
