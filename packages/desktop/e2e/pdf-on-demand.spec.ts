// pdf.js is no part of the window's startup script (#2317): it is read when a
// PDF is first drawn, as a figure, a chip's thumbnail or a clipping's mark, so
// a launch with no PDF on screen never reads it. The figure, the chip and the
// viewer work as before, and a press that comes before pdf.js has arrived
// still opens the viewer.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { gotoSection, launchWith, type Workspace } from './workspace.js'
import { pdfOf, waitForText } from './pdf-fixture.js'
import { rowOf } from './rows.js'
import { drawer } from '../test-support/org-headings.js'

const ID = (n: number) => `pd100000-0000-4000-a000-00000000000${n}`
const PDF = 'assets/tides.pdf'

/** A PDF's row, a row under it, and under that a clipping that names no document: the PDF is the one above. */
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Tide tables [[file:${PDF}][tides.pdf]]
${drawer(ID(1))}**** Ferry notes
${drawer(ID(2))}***** High water at noon
${drawer(ID(3), ':KIND: quote\n:NOTER_PAGE: 1\n')}`

/** A clipping that names its document, in a workspace where no row links it. */
const MARK_ALONE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** High water at noon
${drawer(ID(3), `:KIND: quote\n:NOTER_PAGE: 1\n:NOTER_DOCUMENT: ${PDF}\n`)}`

/** Whether the window has read pdf.js, which sets this global as it is evaluated. */
const read = (page: Page) => page.evaluate(() => 'pdfjsLib' in globalThis)

async function open(org = SOURCE): Promise<Workspace> {
  const ws = await launchWith(org)
  mkdirSync(join(ws.dir, 'assets'), { recursive: true })
  writeFileSync(join(ws.dir, PDF), pdfOf([['High water at noon'], ['Low water at six']]))
  return ws
}

test('pdf.js is read when a PDF is drawn, and its chip, figure and viewer work', async () => {
  const ws = await open()
  try {
    const { page } = ws
    // No PDF is on the page a new workspace opens on.
    await expect(page.locator('.file-chip-thumb--pdf')).toHaveCount(0)
    expect(await read(page)).toBe(false)

    await gotoSection(page, 'Notebook')
    const chip = rowOf(page, ID(1)).locator(`.file-chip[data-file-path="${PDF}"]`).first()
    await expect(chip.locator('.file-chip-thumb--pdf')).toHaveCSS('background-image', /^url\("data:image\/png/)
    expect(await read(page)).toBe(true)

    const figure = page.locator('.attachment-figure--pdf canvas')
    if (!(await figure.isVisible())) await chip.click()
    // The first page drawn: a canvas as wide as its frame, past its 300 px default.
    await expect.poll(() => figure.evaluate((c: HTMLCanvasElement) => c.width)).toBeGreaterThan(300)

    await figure.click()
    await waitForText(page, 1, 'High water at noon')
  } finally {
    await ws.close()
  }
})

/**
 * Launches on the page of the clipping's parent, where no chip or figure of the
 * PDF is drawn, with pdf.js unread by any earlier page: the clipping's mark.
 */
async function relaunchAtClipping(ws: Workspace): Promise<Locator> {
  await gotoSection(ws.page, 'Notebook')
  for (const [n, title] of [
    [1, /Tide tables/],
    [2, /Ferry notes/],
  ] as const) {
    await rowOf(ws.page, ID(n)).locator('.outline-item-bullet').first().dblclick()
    await expect(ws.page.locator('.hoist-title')).toHaveText([title])
  }
  const page = await ws.relaunch()
  const mark = rowOf(page, ID(3)).locator('.quote-page-mark')
  await expect(mark).toBeVisible()
  await expect(page.locator('.file-chip')).toHaveCount(0)
  return mark
}

test('a press before pdf.js has arrived opens the viewer, and its pages follow', async () => {
  // The clipping names no document, so its mark reads nothing until it is pressed.
  const ws = await open()
  try {
    const mark = await relaunchAtClipping(ws)
    const { page } = ws
    expect(await read(page)).toBe(false)

    await mark.click()
    await expect(page.locator('.pdf-viewer')).toBeVisible()
    await waitForText(page, 1, 'High water at noon')
    expect(await read(page)).toBe(true)
  } finally {
    await ws.close()
  }
})

test('a clipping’s mark reads pdf.js as it is drawn, ahead of the press', async () => {
  const ws = await open(MARK_ALONE)
  try {
    const { page } = ws
    expect(await read(page)).toBe(false)
    await gotoSection(page, 'Notebook')
    await expect(rowOf(page, ID(3)).locator('.quote-page-mark')).toBeVisible()
    await expect.poll(() => read(page)).toBe(true)
    // No chip or figure of the PDF was drawn: the mark alone read it.
    await expect(page.locator('.file-chip')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})
