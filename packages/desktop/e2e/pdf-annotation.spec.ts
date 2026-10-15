// Annotating a PDF (MD2, docs/plans/media-figures.md): Aleph's own viewer
// opens a PDF with a text layer; a selection pops one button that clips the
// passage as a quote block under the row holding the PDF, in page order,
// its place kept as `:NOTER_PAGE:` and the row's PDF as `:NOTER_DOCUMENT:`;
// the quote's page mark opens the viewer there, the passage washed; the
// find field counts its matches; zoom and thumbnails work; Escape closes.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-15 Thu 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const PAPER = 'md200000-0000-4000-a000-000000000001'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** [[file:assets/paper.pdf][paper.pdf]]
${drawer(PAPER)}`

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

test('a passage selected in the viewer becomes a quote block under the PDF, in page order, that opens the PDF there', async () => {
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

    // Three clippings, out of page order: the top of page one, by a drag of
    // the mouse; page two; then the bottom of page one.
    await clip(page, 1, 'Hello from the first page', true)
    await page.locator('.pdf-viewer-page-input').fill('2')
    await page.locator('.pdf-viewer-page-input').press('Enter')
    await clip(page, 2, 'Second page has more words')
    await page.locator('.pdf-viewer-page-input').fill('1')
    await page.locator('.pdf-viewer-page-input').press('Enter')
    await clip(page, 1, 'Near the bottom of page one')
    await page.keyboard.press('Escape')
    await expect(viewer).toHaveCount(0)

    // Under the PDF's row, in page order, each with its page mark.
    const quotes = page.locator('.outline-item-row.is-quote-block')
    await expect(quotes).toHaveCount(3)
    await expect(quotes.nth(0)).toContainText('Hello from the first page')
    await expect(quotes.nth(1)).toContainText('Near the bottom of page one')
    await expect(quotes.nth(2)).toContainText('Second page has more words')
    await expect(quotes.nth(0).locator('.quote-page-mark')).toHaveText('p. 1')
    await expect(quotes.nth(2).locator('.quote-page-mark')).toHaveText('p. 2')

    // The file: the quote blocks with their places, the row's document.
    const org = () => readFileSync(join(ws.dir, 'workspace.org'), 'utf8')
    await expect.poll(() => org().includes('Near the bottom of page one\n#+end_quote'), { timeout: 10_000 }).toBe(true)
    const text = org()
    expect(text).toContain(':NOTER_DOCUMENT: assets/paper.pdf\n')
    expect(text).toMatch(/:KIND: quote\n:NOTER_PAGE: \(1 \. 0\.\d{4}\)\n:END:\n#\+begin_quote\nHello from the first page\n#\+end_quote\n/u)
    expect(text).toMatch(/:KIND: quote\n:NOTER_PAGE: \(2 \. 0\.\d{4}\)\n:END:\n#\+begin_quote\nSecond page has more words\n#\+end_quote\n/u)
    const hello = text.indexOf('Hello from the first page\n#+end_quote')
    const bottom = text.indexOf('Near the bottom of page one\n#+end_quote')
    const second = text.indexOf('Second page has more words\n#+end_quote')
    expect(hello).toBeGreaterThan(-1)
    expect(bottom).toBeGreaterThan(hello)
    expect(second).toBeGreaterThan(bottom)

    // The page mark opens the viewer on its page, the passage washed.
    await quotes.nth(2).locator('.quote-page-mark').click()
    await expect(viewer).toBeVisible()
    await expect(page.locator('.pdf-viewer-page-input')).toHaveValue('2')
    await expect(page.locator('.pdf-viewer-pane .page[data-page-number="2"] .textLayer .pdf-clip-mark').first()).toBeAttached({ timeout: 20_000 })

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
    await expect(page.locator('.pdf-viewer-thumb.is-current')).toHaveText('2')

    // Escape closes.
    await page.keyboard.press('Escape')
    await expect(viewer).toHaveCount(0)
  } finally {
    await ws.close()
  }
})
