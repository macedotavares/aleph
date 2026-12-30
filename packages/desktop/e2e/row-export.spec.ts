// Export… on a node's row menu (#2215): the File menu's four, for that node
// and what's under it, with the page in front left where it is. The save
// dialog is stubbed to answer with a path of the test's own, and Print… with
// a stand-in that keeps what would have been on paper and opens no dialog.

import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { expect, test } from '@playwright/test'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { gotoSection, launchWith, type Workspace } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'
import { rowOf } from './rows.js'

const TRIP = 'ex000000-0000-4000-a000-000000000001'
const id = (n: number) => `ex000000-0000-4000-a000-0000000001${String(n).padStart(2, '0')}`
const LONG_ROWS = 120

const SOURCE =
  `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Trip to the coast
${drawer(TRIP)}**** Pack the tent
${drawer(id(1))}***** Spare pegs
${drawer(id(2))}` +
  Array.from({ length: LONG_ROWS }, (_, i) => `**** Stop number ${i + 1}\n${drawer(id(i + 3 > 99 ? i + 1000 : i + 3))}`).join('') +
  `*** Errands\n${drawer(id(90))}**** Buy stamps\n${drawer(id(91))}`

async function stubDialogs(ws: Workspace, file: string): Promise<void> {
  await ws.app.evaluate(({ dialog, BrowserWindow }, path) => {
    const g = globalThis as { printed?: string[] }
    g.printed = []
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
    for (const win of BrowserWindow.getAllWindows()) {
      // Print… never reaches the system: the page as its print sheet lays it out is kept instead.
      win.webContents.print = (_options, done) => {
        void win.webContents.printToPDF({ preferCSSPageSize: true }).then((bytes) => {
          g.printed?.push(bytes.toString('base64'))
          done?.(true, '')
        })
      }
    }
  }, file)
}

async function pdfText(bytes: Uint8Array): Promise<string> {
  const doc = await pdfjs.getDocument({ data: bytes, useSystemFonts: true }).promise
  const pages: string[] = []
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent()
    pages.push(content.items.map((i) => ('str' in i ? i.str : '')).join(' '))
  }
  return pages.join(' ')
}

/** The node and what's under it, and nothing of the page it was asked from. */
function expectTheTrip(text: string): void {
  expect(text.split('Trip to the coast')).toHaveLength(2)
  expect(text).toContain('Pack the tent')
  expect(text).toContain(`Stop number ${LONG_ROWS}`)
  expect(text).not.toContain('Errands')
  expect(text).not.toContain('Buy stamps')
}

test('a row’s Export… writes that node as PDF, Markdown, Word or paper, and stays on the page', async () => {
  const out = mkdtempSync(join(tmpdir(), 'aleph-row-export-'))
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const title = page.locator('.app-main:not(.app-main--side) .section-title')
    const before = await title.textContent()
    const ask = async (entry: string) => {
      await rowOf(page, TRIP).first().click({ button: 'right' })
      await page.locator('.block-context-menu-item', { hasText: 'Export…' }).click()
      await expect(page.locator('.export-menu .block-context-menu-item')).toHaveText(['Print…', 'Export as PDF…', 'Export as Markdown…', 'Export as Word…'])
      await page.locator('.export-menu .block-context-menu-item', { hasText: entry }).click()
    }
    const written = async (file: string) => {
      await expect.poll(() => existsSync(file)).toBe(true)
      await expect(page.locator('.print-sheet')).toHaveCount(0)
    }

    let fromRow = ''
    for (const [entry, name] of [
      ['Export as PDF…', 'trip.pdf'],
      ['Export as Markdown…', 'trip.md'],
      ['Export as Word…', 'trip.docx'],
    ] as const) {
      const file = join(out, name)
      await stubDialogs(ws, file)
      await ask(entry)
      await written(file)
      if (name === 'trip.pdf') fromRow = await pdfText(new Uint8Array(readFileSync(file)))
      else if (name === 'trip.md') expectTheTrip(readFileSync(file, 'utf8'))
      else expectTheTrip(execFileSync('unzip', ['-p', file, 'word/document.xml'], { encoding: 'utf8' }))
    }
    expectTheTrip(fromRow)

    await stubDialogs(ws, join(out, 'unused'))
    await ask('Print…')
    const printed = () => ws.app.evaluate(() => (globalThis as { printed?: string[] }).printed ?? [])
    await expect.poll(async () => (await printed()).length).toBe(1)
    expectTheTrip(await pdfText(new Uint8Array(Buffer.from((await printed())[0] ?? '', 'base64'))))
    await expect(page.locator('.print-sheet')).toHaveCount(0)

    // The page in front is the one it was.
    await expect(title).toHaveText(before ?? '')
    await expect(page.locator('.app-main:not(.app-main--side) .outline-item-row', { hasText: 'Errands' }).first()).toBeVisible()

    // The same pages the File menu's PDF writes once the node is opened.
    const opened = join(out, 'opened.pdf')
    await stubDialogs(ws, opened)
    await rowOf(page, TRIP).locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.app-main:not(.app-main--side) .hoist-title')).toHaveText('Trip to the coast')
    // Past the page's own arrival: a title still in its morph prints where it is passing.
    await page.waitForTimeout(1500)
    await ws.app.evaluate(({ Menu }) => {
      Menu.getApplicationMenu()
        ?.items.find((m) => m.label === 'File')
        ?.submenu?.items.find((m) => m.label === 'Export as PDF…')
        ?.click()
    })
    await written(opened)
    expect(fromRow).toBe(await pdfText(new Uint8Array(readFileSync(opened))))
  } finally {
    await ws.close()
    rmSync(out, { recursive: true, force: true })
  }
})
