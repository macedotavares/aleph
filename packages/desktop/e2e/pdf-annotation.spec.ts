// Annotating a PDF (MD2, MD2b, docs/plans/media-figures.md): Aleph's own
// viewer opens a PDF with a text layer; a selection pops one button that
// clips the passage as a quote block under the row holding the PDF, in page
// order, its place kept as `:NOTER_PAGE:` and its PDF as `:NOTER_DOCUMENT:`;
// the quote row is a pill whose mark opens the viewer there, wherever the
// row is, the passage's mark pulsing among the marks of every clipping; a
// hoisted PDF lists its clippings as references; the find field counts its
// matches; zoom and thumbnails work; Escape closes.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { clip, pdfOf } from './pdf-fixture.js'
import { present } from '@aleph/shared'
import { drawer } from '../test-support/org-headings.js'

const PAPER = 'md200000-0000-4000-a000-000000000001'
const NOTES = 'md200000-0000-4000-a000-000000000002'
const MOVED = 'md200000-0000-4000-a000-000000000003'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** [[file:assets/paper.pdf][paper.pdf]]
${drawer(PAPER)}*** Reading notes
${drawer(NOTES)}***${' '}
${drawer(MOVED, ':KIND: quote\n:NOTER_PAGE: (2 . 0.0707)\n:NOTER_DOCUMENT: assets/paper.pdf\n')}#+begin_quote
Second page has more words
#+end_quote
`

test('a passage selected in the viewer becomes a quote pill under the PDF, in page order, marked in the PDF and opening it there', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    const assets = join(ws.dir, 'assets')
    mkdirSync(assets, { recursive: true })
    writeFileSync(
      join(assets, 'paper.pdf'),
      pdfOf([
        ['Hello from the first page', 'Near the bottom of page one'],
        ['Second page has more words'],
      ]),
    )
    await gotoSection(page, 'Notebook')

    // The figure opens on the chip; a click on it opens Aleph's viewer.
    await page.locator('.file-chip[data-file-path="assets/paper.pdf"]').first().click()
    const figure = page.locator('.attachment-figure--pdf canvas').first()
    await expect(figure).toBeVisible()
    await figure.click()
    const viewer = page.locator('.pdf-viewer')
    await expect(viewer).toBeVisible()
    await expect(page.locator('.pdf-viewer-page-count')).toHaveText('/ 2')

    // Two clippings: the top of page one, by a drag of the mouse, then the
    // bottom of page one. Each is marked on the page at once.
    await clip(page, 1, 'Hello from the first page', true)
    await expect(page.locator('.page[data-page-number="1"] .pdf-clip-box')).toHaveCount(1)
    await clip(page, 1, 'Near the bottom of page one')
    await expect(page.locator('.page[data-page-number="1"] .pdf-clip-box')).toHaveCount(2)
    await page.keyboard.press('Escape')
    await expect(viewer).toHaveCount(0)

    // Under the PDF's row, in page order, each a pill with its mark.
    const quotes = page.locator('.outline-item-row.is-quote-block')
    await expect(quotes).toHaveCount(3)
    await expect(quotes.nth(0)).toContainText('Hello from the first page')
    await expect(quotes.nth(1)).toContainText('Near the bottom of page one')
    await expect(quotes.nth(0).locator('.pill-widget')).toBeVisible()
    await expect(quotes.nth(0).locator('.quote-page-mark')).toHaveAttribute('aria-label', 'Open paper.pdf at page 1')

    // A pill: one click on it selects it whole, a double-click edits its text.
    await quotes.nth(0).locator('.clone-pill').click()
    await expect(quotes.nth(0).locator('.clone-pill[data-selected="true"]')).toBeVisible()
    await quotes.nth(0).locator('.pill-widget').dblclick()
    await expect(quotes.nth(0).locator('.block-editor-input[contenteditable="true"]')).toBeVisible()
    await page.keyboard.press('Escape')

    // The file: the quote blocks with their places and their PDF, the row's document.
    const org = () => workspaceText(ws.dir)
    await expect.poll(() => org().includes('Near the bottom of page one\n#+end_quote'), { timeout: 10_000 }).toBe(true)
    const text = org()
    expect(text).toMatch(/\[\[file:assets\/paper\.pdf\]\[paper\.pdf\]\]\n:PROPERTIES:\n(?::[^\n]+\n)*:NOTER_DOCUMENT: assets\/paper\.pdf\n:END:\n/u)
    expect(text).toMatch(/:KIND: quote\n:NOTER_PAGE: \(1 \. 0\.\d{4}\)\n:NOTER_DOCUMENT: assets\/paper\.pdf\n:END:\n#\+begin_quote\nHello from the first page\n#\+end_quote\n/u)
    const hello = text.indexOf('Hello from the first page\n#+end_quote')
    const bottom = text.indexOf('Near the bottom of page one\n#+end_quote')
    expect(hello).toBeGreaterThan(-1)
    expect(bottom).toBeGreaterThan(hello)

    // The clipping moved under another row keeps its PDF: its mark opens
    // the viewer on its page, its mark pulsing among the marks of every
    // clipping of the PDF.
    const moved = quotes.nth(2)
    await expect(moved).toContainText('Second page has more words')
    await moved.locator('.quote-page-mark').click()
    await expect(viewer).toBeVisible()
    await expect(page.locator('.pdf-viewer-page-input')).toHaveValue('2')
    await expect(page.locator('.page[data-page-number="2"] .pdf-clip-box.is-current').first()).toBeAttached({ timeout: 20_000 })
    await page.locator('.pdf-viewer-page-input').fill('1')
    await page.locator('.pdf-viewer-page-input').press('Enter')
    await expect(page.locator('.page[data-page-number="1"] .pdf-clip-box')).toHaveCount(2, { timeout: 20_000 })

    // The find field counts its matches.
    const find = page.locator('.pdf-viewer-find-input')
    await find.fill('second')
    await expect(page.locator('.pdf-viewer-find-count')).toHaveText('1 of 1')
    await find.fill('zzzz')
    await expect(page.locator('.pdf-viewer-find-count')).toHaveText('No matches')
    await find.press('Escape')
    await expect(find).toHaveValue('')

    // Zoom grows the page; the rail shows a thumbnail per page.
    const pageBox = page.locator('.pdf-viewer-pane .page[data-page-number="1"]')
    const before = present(await pageBox.boundingBox()).width
    await page.locator('.zoom-controls-btn[aria-label="Zoom in"]').click()
    await expect.poll(async () => present(await pageBox.boundingBox()).width).toBeGreaterThan(before)
    await page.locator('.pdf-viewer-btn[aria-label="Thumbnails"]').click()
    await expect(page.locator('.pdf-viewer-thumb')).toHaveCount(2)
    // On, the button wears the pressed look (D146).
    const washed = await page.evaluate(() => {
      const probe = document.createElement('div')
      probe.style.backgroundColor = 'var(--pressed-wash)'
      document.body.appendChild(probe)
      const wash = getComputedStyle(probe).backgroundColor
      probe.remove()
      return wash
    })
    await page.mouse.move(5, 5)
    await expect(page.locator('.pdf-viewer-btn[aria-label="Thumbnails"]')).toHaveCSS('background-color', washed)
    await page.locator('.pdf-viewer-btn[aria-label="Thumbnails"]').click()

    // Escape closes.
    await page.keyboard.press('Escape')
    await expect(viewer).toHaveCount(0)

    // The hoisted PDF lists every clipping as a reference, wherever it is.
    // A double-click on its bullet hoists it (one click folds; a
    // double-click on the chip renames the file).
    await page
      .locator('.outline-item-row', { has: page.locator('.file-chip[data-file-path="assets/paper.pdf"]') })
      .first()
      .locator('.outline-item-bullet')
      .dblclick()
    await expect(page.locator('.hoist-title--file')).toBeVisible()
    const section = page.locator('.references-section')
    await expect(section).toBeVisible()
    await expect(section).toContainText('Clippings')
    await expect(section.locator('.outline-item-row.is-quote-block')).toHaveCount(3)
  } finally {
    await ws.close()
  }
})
