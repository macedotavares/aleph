// A pasted invitation link opens the join and writes nothing (macedotavares/aleph-backlog#2303, the core of #2167): the
// link carries what joins its node, so it is a secret. Bea pastes one Ana sent her on an empty row, then inside a
// sentence in another row. Each time the Join window opens with the link in its field, the row's text is as it was, and
// once the save settles no file in her folder holds any part of the link. Pasted into quick capture, which draws no
// Join window, it opens the main window's, and what she had typed there stays (#2414). One app is enough: the link is
// built here, and nobody joins. Every name and every row is invented.

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { formatInviteLink } from '@aleph/shared'
import { LINK_PLACEHOLDER } from '../src/lib/sharing-words.js'
import { drawer, heading } from '../test-support/org-headings.js'
import { lineEndKey } from './line-keys.js'
import { editorOf, rowOf } from './rows.js'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'

const GARDEN = '7c000000-0000-4000-8000-000000000001'
const SEEDS = '7c000000-0000-4000-8000-000000000002'
const NOTEBOOK = '00000000-0000-0000-0000-000000000008'

const TREE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Notebook
${drawer(NOTEBOOK)}${heading(3, 'Garden jobs', GARDEN)}${heading(3, 'Buy seeds for spring', SEEDS)}`

const SECRET = 'd'.repeat(64)
const LINK = formatInviteLink({ relay: 'ws://localhost:4011/v1/relay', node: 'e'.repeat(64), invite: 'f'.repeat(32), secret: SECRET })

/** Pastes `text` where the caret is, as Cmd+V does, without writing it to this computer's clipboard. */
async function paste(page: Page, text: string): Promise<void> {
  await page.evaluate((value) => {
    const data = new DataTransfer()
    data.setData('text/plain', value)
    document.activeElement?.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, text)
}

/** The Join window, its field holding `LINK`; then closed. */
async function joinOpensWithLink(page: Page): Promise<void> {
  const dialog = page.locator('.confirm-dialog')
  await expect(dialog.locator('.confirm-title')).toHaveText('Join a shared node')
  await expect(dialog.getByPlaceholder(LINK_PLACEHOLDER)).toHaveValue(LINK)
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(dialog).toHaveCount(0)
}

/** Every file under `dir`, its folder for the index and the app's data among them, read as text. */
function everyFile(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .map((name) => join(dir, name))
    .filter((path) => statSync(path, { throwIfNoEntry: false })?.isFile() === true)
}

/** The files under `dir` that hold the link or its secret. */
const holdingTheLink = (dir: string): string[] =>
  everyFile(dir).filter((path) => {
    const text = readFileSync(path, 'latin1')
    return text.includes('aleph://join') || text.includes(SECRET)
  })

test('an invitation link pasted on an empty row or inside a sentence opens Join and reaches no file', async () => {
  test.setTimeout(90_000)
  const ws = await launchWith(TREE, { env: { ALEPH_IDENTITY: '1', ALEPH_KEY_STORE: 'passphrase' } })
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')

    // On an empty row: no row takes the link.
    await editorOf(page, GARDEN).click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.press('Enter')
    await expect.poll(() => page.evaluate(() => document.activeElement?.textContent.replace(/\u200B/g, ''))).toBe('')
    await paste(page, LINK)
    await joinOpensWithLink(page)
    await expect(page.locator('.block-editor-input', { hasText: 'aleph://' })).toHaveCount(0)

    // Inside a sentence, with words of its own around it: the row keeps its text.
    await editorOf(page, SEEDS).click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.press('ArrowLeft')
    await paste(page, `Ana sent this: ${LINK} for the Trip plan`)
    await joinOpensWithLink(page)
    await expect(editorOf(page, SEEDS)).toHaveText('Buy seeds for spring')

    // A word typed after it reaches the file, so every save before it has landed too.
    await editorOf(page, GARDEN).click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.type(' today')
    await expect.poll(() => workspaceText(ws.dir), { timeout: 15_000 }).toContain('Garden jobs today')
    expect(holdingTheLink(ws.dir)).toEqual([])
    await expect(page.locator('.block-editor-input', { hasText: 'aleph://' })).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

/** Drops `text` on the row `id`'s editor as a drag from another app lets it go, without a real mouse. */
async function dropText(page: Page, id: string, text: string): Promise<void> {
  await editorOf(page, id).evaluate((el, value) => {
    const data = new DataTransfer()
    data.setData('text/plain', value)
    el.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }))
  }, text)
}

test('an invitation link pasted into the tag picker or dropped on a row opens Join and reaches no file (#2413)', async () => {
  test.setTimeout(90_000)
  const ws = await launchWith(TREE, { env: { ALEPH_IDENTITY: '1', ALEPH_KEY_STORE: 'passphrase' } })
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')

    // The row menu's Add tag: the picker names nothing, and the row takes no tag.
    await rowOf(page, GARDEN).click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Add tag' }).click()
    const picker = page.locator('input.block-tag-input')
    await expect(picker).toBeFocused()
    await paste(page, LINK)
    await joinOpensWithLink(page)
    await expect(page.locator('input.block-tag-input[value*="aleph"]')).toHaveCount(0)

    // A text holding a link dropped on a row: the row keeps its text.
    await dropText(page, SEEDS, `Ana sent this: ${LINK}`)
    await joinOpensWithLink(page)
    await expect(editorOf(page, SEEDS)).toHaveText('Buy seeds for spring')

    // A word typed after it reaches the file, so every save before it has landed too.
    await editorOf(page, GARDEN).click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.type(' today')
    await expect.poll(() => workspaceText(ws.dir), { timeout: 15_000 }).toContain('Garden jobs today')
    expect(holdingTheLink(ws.dir)).toEqual([])
    expect(workspaceText(ws.dir)).not.toMatch(/:aleph/)
  } finally {
    await ws.close()
  }
})

const SHARING = { ALEPH_IDENTITY: '1', ALEPH_KEY_STORE: 'passphrase' }

const captureRow = (capture: Page) => capture.locator('.capture-window .block-editor-input')

/** Quick capture's window, opened as the palette opens it, its row holding `words`. */
async function captureHolding(ws: Workspace, words: string): Promise<Page> {
  const opened = ws.app.waitForEvent('window')
  await ws.page.evaluate(() => window.aleph.openCapture())
  const capture = await opened
  await captureRow(capture).click()
  await capture.keyboard.type(words)
  return capture
}

test('an invitation link pasted into quick capture opens Join in the main window, keeps the draft and reaches no file (#2414)', async () => {
  test.setTimeout(90_000)
  const ws = await launchWith(TREE, { env: SHARING })
  try {
    const { page, app } = ws
    await gotoSection(page, 'Notebook')
    const capture = await captureHolding(ws, 'Call Ana about the plot')
    await paste(capture, `Ana sent this: ${LINK}`)
    await joinOpensWithLink(page)
    await expect(capture.locator('.confirm-dialog')).toHaveCount(0)
    await expect(captureRow(capture)).toHaveText('Call Ana about the plot')

    // Put away as a click elsewhere puts it, which saves the draft, and opened again: the words are there.
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()
        .find((w) => w.webContents.getURL().endsWith('#capture'))
        ?.emit('blur')
    })
    await page.evaluate(() => window.aleph.openCapture())
    await expect(captureRow(capture)).toHaveText('Call Ana about the plot')
    await expect.poll(() => everyFile(ws.dir).filter((path) => path.endsWith('capture-draft.json')).length).toBe(1)
    expect(holdingTheLink(ws.dir)).toEqual([])
    expect(workspaceText(ws.dir)).not.toContain('Call Ana')
    await expect(page.locator('.block-editor-input', { hasText: 'aleph://' })).toHaveCount(0)
    expect(ws.lines.filter((line) => line.includes(SECRET))).toEqual([])
  } finally {
    await ws.close()
  }
})

test('an invitation link typed into quick capture stays out of the draft’s file, and the words beside it are kept (#2430)', async () => {
  const ws = await launchWith(TREE, { env: SHARING })
  try {
    await gotoSection(ws.page, 'Notebook')
    const capture = await captureHolding(ws, `Call Ana ${LINK} about the plot`)
    await expect(captureRow(capture)).toContainText('about the plot')
    const draft = () =>
      everyFile(ws.dir)
        .filter((path) => path.endsWith('capture-draft.json'))
        .map((path) => readFileSync(path, 'utf8'))
        .join('')
    await expect.poll(draft).toMatch(/Call Ana +about the plot/)
    expect(holdingTheLink(ws.dir)).toEqual([])
    // The row on screen is the person's: it keeps what they typed.
    await expect(captureRow(capture)).toContainText('join?')
  } finally {
    await ws.close()
  }
})

test('pasted into quick capture with no main window open, the link opens one that shows Join (#2414)', async () => {
  test.setTimeout(90_000)
  const ws = await launchWith(TREE, { env: SHARING })
  try {
    const { app } = ws
    const capture = await captureHolding(ws, 'Call Ana')
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()
        .find((w) => !w.webContents.getURL().endsWith('#capture'))
        ?.close()
    })
    await expect.poll(() => app.windows().length).toBe(1)

    const opened = app.waitForEvent('window')
    await paste(capture, LINK)
    await joinOpensWithLink(await opened)
    await expect(captureRow(capture)).toHaveText('Call Ana')
    expect(holdingTheLink(ws.dir)).toEqual([])
  } finally {
    await ws.close()
  }
})
