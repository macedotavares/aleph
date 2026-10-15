// Annotating a PDF (MD2, MD2b, docs/plans/media-figures.md): Aleph's own
// viewer opens a PDF with a text layer; a selection pops one button that
// clips the passage as a quote block under the row holding the PDF, in page
// order, its place kept as `:NOTER_PAGE:` and its PDF as `:NOTER_DOCUMENT:`;
// the quote row is a pill whose mark opens the viewer there, wherever the
// row is, the passage's mark pulsing among the marks of every clipping; a
// hoisted PDF lists its clippings as references; the find field counts its
// matches; zoom and thumbnails work; Escape closes.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-15 Thu 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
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

/** A PDF of `pages`, each a list of lines of text drawn down the page, its offsets counted. */
function pdfOf(pages: string[][]): Buffer {
  const objects: string[] = []
  const add = (body: string) => objects.push(body) - 1
  const catalog = add('')
  const pagesObj = add('')
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  const pageIds: number[] = []
  for (const lines of pages) {
    const stream = lines.map((line, i) => `BT /F1 24 Tf 72 ${720 - i * 600} Td (${line}) Tj ET`).join('\n')
    const contents = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`)
    pageIds.push(
      add(
        `<< /Type /Page /Parent ${pagesObj + 1} 0 R /MediaBox [0 0 612 792] /Contents ${contents + 1} 0 R ` +
          `/Resources << /Font << /F1 ${font + 1} 0 R >> >> >>`,
      ),
    )
  }
  objects[catalog] = `<< /Type /Catalog /Pages ${pagesObj + 1} 0 R >>`
  objects[pagesObj] = `<< /Type /Pages /Kids [${pageIds.map(i => `${i + 1} 0 R`).join(' ')}] /Count ${pageIds.length} >>`
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((body, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${body}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog + 1} 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}

/** The text layer's span holding `text` on `pageNumber`, once drawn. */
async function waitForText(page: Page, pageNumber: number, text: string) {
  const span = page.locator(`.pdf-viewer-pane .page[data-page-number="${pageNumber}"] .textLayer span`, { hasText: text }).first()
  await expect(span).toBeAttached({ timeout: 20_000 })
  return span
}

/**
 * Select the text layer's span holding `text` and clip it: by a drag of the
 * mouse across it when `drag` is set, which is what a person does and what
 * the outliner's row sweep once took for its own (2026-10-15); by a range
 * otherwise, which lands on the span's whole text whatever the font metrics.
 */
async function clip(page: Page, pageNumber: number, text: string, drag = false) {
  const span = await waitForText(page, pageNumber, text)
  if (drag) {
    await span.scrollIntoViewIfNeeded()
    const box = (await span.boundingBox())!
    await page.mouse.move(box.x + 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, { steps: 10 })
    await page.mouse.up()
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString().trim() ?? '')).toContain(text.slice(0, 12))
  } else {
    await page.evaluate(
      ({ pageNumber, text }) => {
        const spans = [...document.querySelectorAll<HTMLElement>(`.pdf-viewer-pane .page[data-page-number="${pageNumber}"] .textLayer span`)]
        const span = spans.find(s => (s.textContent ?? '').includes(text))
        if (!span) throw new Error(`no span holding ${text}`)
        // On screen, as text a person selects is.
        span.scrollIntoView({ block: 'center' })
        const range = document.createRange()
        range.selectNodeContents(span)
        const sel = window.getSelection()!
        sel.removeAllRanges()
        sel.addRange(range)
      },
      { pageNumber, text },
    )
  }
  const button = page.locator('.pdf-clip-button')
  await expect(button).toBeVisible()
  await button.click()
  await expect(button).toHaveText(/Clipped/)
}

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
    await gotoSection(page, 'Home')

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

    // A pill: one click selects it whole, a double-click edits its text.
    await quotes.nth(0).locator('.pill-widget').click()
    await expect(quotes.nth(0).locator('.clone-pill[data-selected="true"]')).toBeVisible()
    await quotes.nth(0).locator('.pill-widget').dblclick()
    await expect(quotes.nth(0).locator('.block-editor-input[contenteditable="true"]')).toBeVisible()
    await page.keyboard.press('Escape')

    // The file: the quote blocks with their places and their PDF, the row's document.
    const org = () => readFileSync(join(ws.dir, 'workspace.org'), 'utf8')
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
    const before = (await pageBox.boundingBox())!.width
    await page.locator('.pdf-viewer-btn[aria-label="Zoom in"]').click()
    await expect.poll(async () => (await pageBox.boundingBox())!.width).toBeGreaterThan(before)
    await page.locator('.pdf-viewer-btn[aria-label="Thumbnails"]').click()
    await expect(page.locator('.pdf-viewer-thumb')).toHaveCount(2)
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
