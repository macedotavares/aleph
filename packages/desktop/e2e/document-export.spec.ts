// Print, PDF, Markdown and Word from the page in front
// (docs/plans/document-view.md, parts 3 and 4; backlog #137). Each export asks
// where to save through the system's dialog, stubbed here to answer with a
// path of the test's own, and writes only that file. A PDF is the page
// printed in its print stylesheet: its text holds the document and none of
// the window's chrome, a long page included, which the screen draws through a
// window of its rows. Markdown and Word read the node's rows: headings by
// depth, paragraphs, tasks, code, a search node's results.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { gotoSection, launchWith, type Workspace } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'
import { rowOf } from './rows.js'

const ESSAY = 'de000000-0000-4000-a000-000000000001'
const RESULTS = 'de000000-0000-4000-a000-000000000003'
const LONG = 'de000000-0000-4000-a000-000000000004'
const id = (n: number) => `de000000-0000-4000-a000-0000000001${String(n).padStart(2, '0')}`
const longId = (n: number) => `de000000-0000-4000-b000-${String(n).padStart(12, '0')}`
const LONG_ROWS = 260

const SOURCE =
  `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Essay
${drawer(ESSAY, ':LAYOUT: document\n')}**** Intro with *bold* words
${drawer(id(1))}**** Part one
${drawer(id(2))}***** First point
${drawer(id(3))}***** Details
${drawer(id(4))}****** Deep
${drawer(id(5))}**** TODO Plan the launch
${drawer(id(7))}***** DONE Book the hall
${drawer(id(8))}**** \n${drawer(id(9), ':KIND: code\n')}#+begin_src sh\necho hi\n#+end_src\n` +
  `*** Pointed results\n${drawer(RESULTS, ':KIND: search\n:QUERY: {"filter":{"kind":"text","text":"point"}}\n:LAYOUT: document\n')}` +
  `*** Long essay\n${drawer(LONG, ':LAYOUT: document\n')}` +
  Array.from({ length: LONG_ROWS }, (_, i) => `**** Paragraph number ${i + 1}\n${drawer(longId(i + 1))}`).join('')

/** The save dialog, answering with `file` (or a closed dialog when null), and what it was asked. */
async function stubSaveDialog(ws: Workspace, file: string | null): Promise<void> {
  await ws.app.evaluate(({ dialog }, path) => {
    const g = globalThis as { savedAsked?: Array<{ defaultPath?: string }> }
    g.savedAsked = []
    dialog.showSaveDialog = async (...args: unknown[]) => {
      g.savedAsked?.push(args.find((a) => typeof a === 'object' && a !== null && 'defaultPath' in a) as { defaultPath?: string })
      return path === null ? { canceled: true, filePath: '' } : { canceled: false, filePath: path }
    }
  }, file)
}

const asked = (ws: Workspace): Promise<string[]> =>
  ws.app.evaluate(() => ((globalThis as { savedAsked?: Array<{ defaultPath?: string }> }).savedAsked ?? []).map((a) => a.defaultPath ?? ''))

async function runAction(page: Page, name: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  const palette = page.getByRole('dialog', { name: 'Actions' })
  await expect(palette).toBeVisible()
  await page.keyboard.type(name)
  await expect(palette.locator('.palette-item', { hasText: name }).first()).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(palette).toHaveCount(0)
}

async function openPage(page: Page, id: string, title: string): Promise<void> {
  await gotoSection(page, 'Notebook')
  await rowOf(page, id).locator('.outline-item-bullet').first().dblclick()
  await expect(page.locator('.app-main:not(.app-main--side) .hoist-title')).toHaveText([title])
}

async function pdfText(file: string): Promise<string[]> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(file)), useSystemFonts: true }).promise
  const pages: string[] = []
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent()
    pages.push(content.items.map((i) => ('str' in i ? i.str : '')).join(' '))
  }
  return pages
}

let out: string
test.beforeEach(() => {
  out = mkdtempSync(join(tmpdir(), 'aleph-export-'))
})
test.afterEach(() => {
  rmSync(out, { recursive: true, force: true })
})

test('Export page as Markdown writes the page as the document reads, to the file chosen', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const file = join(out, 'chosen.md')
    await stubSaveDialog(ws, file)
    await openPage(ws.page, ESSAY, 'Essay')
    await runAction(ws.page, 'Export page as Markdown')
    await expect.poll(() => existsSync(file)).toBe(true)
    expect(readFileSync(file, 'utf8')).toBe(
      [
        '# Essay',
        'Intro with **bold** words',
        '## Part one',
        'First point',
        '### Details',
        'Deep',
        '## [ ] Plan the launch',
        '- [x] Book the hall',
        '```sh\necho hi\n```',
      ].join('\n\n') + '\n',
    )
    expect(await asked(ws)).toEqual(['Essay.md'])
    await expect(ws.page.locator('.toast')).toContainText('Exported to chosen.md')
  } finally {
    await ws.close()
  }
})

test('Export page as Word writes headings in Word’s styles', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const file = join(out, 'chosen.docx')
    await stubSaveDialog(ws, file)
    await openPage(ws.page, ESSAY, 'Essay')
    await runAction(ws.page, 'Export page as Word')
    await expect.poll(() => existsSync(file)).toBe(true)
    const xml = execFileSync('unzip', ['-p', file, 'word/document.xml'], { encoding: 'utf8' })
    expect(xml).toContain('w:val="Title"')
    expect(xml).toContain('w:val="Heading1"')
    expect(xml).toContain('w:val="Heading2"')
    for (const text of ['Essay', 'Part one', 'Details', 'Deep', 'echo hi']) expect(xml).toContain(text)
    expect(await asked(ws)).toEqual(['Essay.docx'])
  } finally {
    await ws.close()
  }
})

test('a search node’s results export as the view reads them, a paragraph each', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const file = join(out, 'results.md')
    await stubSaveDialog(ws, file)
    await openPage(ws.page, RESULTS, 'Pointed results')
    await runAction(ws.page, 'Export page as Markdown')
    await expect.poll(() => existsSync(file)).toBe(true)
    const text = readFileSync(file, 'utf8')
    expect(text).toContain('# Pointed results')
    expect(text).toContain('First point')
    expect(text).not.toMatch(/^## /m)
  } finally {
    await ws.close()
  }
})

test('the File menu’s Export entry runs the same export, and closing the dialog writes nothing', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const file = join(out, 'menu.md')
    await openPage(ws.page, ESSAY, 'Essay')
    await stubSaveDialog(ws, null)
    const choose = (label: string) =>
      ws.app.evaluate(({ Menu }, l) => {
        const item = Menu.getApplicationMenu()
          ?.items.find((m) => m.label === 'File')
          ?.submenu?.items.find((m) => m.label === l)
        item?.click()
        return item !== undefined
      }, label)
    expect(await choose('Export as Markdown…')).toBe(true)
    await expect.poll(async () => (await asked(ws)).length).toBe(1)
    expect(existsSync(file)).toBe(false)
    await expect(ws.page.locator('.toast')).toHaveCount(0)
    await stubSaveDialog(ws, file)
    await choose('Export as Markdown…')
    await expect.poll(() => existsSync(file)).toBe(true)
  } finally {
    await ws.close()
  }
})

test('Export page as PDF prints the page in its print stylesheet: the document, none of the window', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const file = join(out, 'essay.pdf')
    await stubSaveDialog(ws, file)
    await openPage(ws.page, ESSAY, 'Essay')
    await runAction(ws.page, 'Export page as PDF')
    await expect.poll(() => existsSync(file), { timeout: 20_000 }).toBe(true)
    const pages = await pdfText(file)
    const text = pages.join(' ')
    for (const word of ['Essay', 'Intro with', 'bold', 'words', 'Part one', 'First point', 'Details', 'Deep', 'Plan the launch', 'Book the hall'])
      expect(text).toContain(word)
    // The sidebar and the title bar stay out of it.
    for (const chrome of ['Notebook', 'Calendar', 'Settings']) expect(text).not.toContain(chrome)
    expect(pages).toHaveLength(1)
  } finally {
    await ws.close()
  }
})

test('a long page prints whole: the window of rows the screen draws is open for the PDF', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const file = join(out, 'long.pdf')
    await stubSaveDialog(ws, file)
    await openPage(ws.page, LONG, 'Long essay')
    await runAction(ws.page, 'Export page as PDF')
    await expect.poll(() => existsSync(file), { timeout: 30_000 }).toBe(true)
    const pages = await pdfText(file)
    const text = pages.join(' ')
    expect(text).toContain('Paragraph number 1 ')
    const numbers = [...text.matchAll(/Paragraph number (\d+)/g)].map((m) => Number(m[1]))
    expect(Math.max(...numbers), `${numbers.length} paragraphs, ${pages.length} pages`).toBe(LONG_ROWS)
    expect(pages.length).toBeGreaterThan(1)
    // The screen is drawn through its window again afterwards.
    await expect.poll(() => ws.page.locator('.app-main:not(.app-main--side) .outline-item-row[data-row-block-id]').count()).toBeLessThan(LONG_ROWS)
  } finally {
    await ws.close()
  }
})
