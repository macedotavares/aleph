// The Trash (TV1, docs/plans/trash-view.md): a trashed row listed with where
// it was, its rows opening under it read-only, restored to its place with
// one undo step; after a relaunch, read back from history; deleted for good,
// and the trash emptied; with the app's data gone, listed from the folder's
// copy and read back through History's bundle (V2).

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, type Workspace } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const NOTE = 'af000000-0000-4000-a000-000000000001'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A note to lose
${drawer(NOTE)}**** a row under it
${drawer('af000000-0000-4000-a000-000000000002')}*** The next one
${drawer('af000000-0000-4000-a000-000000000003')}`

const readOrg = (ws: Workspace) => readFileSync(join(ws.dir, 'workspace.org'), 'utf8')

async function trashTheNote(ws: Workspace): Promise<void> {
  const { page } = ws
  await gotoSection(page, 'Home')
  await page.locator('.block-editor-input', { hasText: /^A note to lose$/ }).click()
  await page.keyboard.press('Meta+Shift+Backspace')
  await expect.poll(() => readOrg(ws)).not.toContain(NOTE)
}

test('a trashed row is listed where it was, and Restore puts it back', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await trashTheNote(ws)
    await gotoSection(page, 'Trash')
    const entry = page.locator('.trash-entry')
    await expect(entry).toHaveCount(1)
    const title = entry.locator('.block-editor-input').first()
    await expect(title).toHaveText('A note to lose')
    await expect(title).toHaveAttribute('contenteditable', 'false')
    // Its rows open under it, read-only: typing changes nothing, and a row
    // under it has no menu; the entry keeps its own.
    await entry.locator('.outline-item-bullet').first().click()
    const under = entry.locator('.outline-item-children .block-editor-input').first()
    await expect(under).toHaveText('a row under it')
    await expect(under).toHaveAttribute('contenteditable', 'false')
    await under.click()
    await page.keyboard.type('x')
    await expect(under).toHaveText('a row under it')
    await under.click({ button: 'right' })
    await expect(page.locator('.block-context-menu-item')).toHaveCount(0)
    await title.click({ button: 'right' })
    await expect(page.locator('.block-context-menu-item', { hasText: 'Restore' })).toBeVisible()
    await page.keyboard.press('Escape')
    await entry.getByRole('button', { name: 'Restore' }).click()
    await expect(page.locator('.trash-empty')).toBeVisible()
    await expect.poll(() => readOrg(ws)).toContain(NOTE)
    expect(readOrg(ws).indexOf(NOTE)).toBeLessThan(readOrg(ws).indexOf('The next one'))
    // One undo puts it back in the trash.
    await page.keyboard.press('Meta+z')
    await expect.poll(() => readOrg(ws)).not.toContain(NOTE)
  } finally {
    await ws.close()
  }
})

test('after a relaunch the trash reads it back from history; Delete for good and Empty', async () => {
  const ws = await launchWith(SOURCE)
  try {
    await trashTheNote(ws)
    const page = await ws.relaunch()
    // While the list is read, a line says so, and the empty words never show
    // (third look, 2026-10-09): watched from before the section opens.
    await page.evaluate(() => {
      const seen = new Set<string>()
      ;(window as { __trashSeen?: Set<string> }).__trashSeen = seen
      new MutationObserver(() => {
        if (document.querySelector('.trash-reading')) seen.add('reading')
        if (document.querySelector('.trash-empty')) seen.add('empty')
      }).observe(document.body, { childList: true, subtree: true, characterData: true })
    })
    await gotoSection(page, 'Trash')
    const entry = page.locator('.trash-entry')
    await expect(entry.locator('.block-editor-input').first()).toHaveText('A note to lose')
    expect(await page.evaluate(() => [...((window as { __trashSeen?: Set<string> }).__trashSeen ?? [])])).toEqual(['reading'])
    await entry.getByRole('button', { name: 'Delete for good' }).click()
    await page.getByRole('button', { name: 'Delete for good' }).last().click()
    await expect(page.locator('.trash-empty')).toBeVisible()
  } finally {
    await ws.close()
  }
})

// V2 (docs/plans/v2-self-contained-workspace.md): the folder carries the
// trash list in `.aleph/trash.json` and History in its bundle, so a new Mac
// or a moved folder, with no index and no repo, lists the row and restores it.
test('with the app’s data gone, the folder’s copy lists the row, and Restore puts it back', async () => {
  const ws = await launchWith(SOURCE)
  try {
    await trashTheNote(ws)
    const page = await ws.reopen()
    await gotoSection(page, 'Trash')
    const entry = page.locator('.trash-entry')
    await expect(entry).toHaveCount(1)
    await expect(entry.locator('.block-editor-input').first()).toHaveText('A note to lose')
    await entry.getByRole('button', { name: 'Restore' }).click()
    await expect(page.locator('.trash-empty')).toBeVisible()
    await expect.poll(() => readOrg(ws)).toContain(NOTE)
    await expect.poll(() => readFileSync(join(ws.dir, '.aleph', 'trash.json'), 'utf8')).toBe('{}\n')
  } finally {
    await ws.close()
  }
})

test('a trashed row keeps its text beside its actions, with its embed and note on lines below', async () => {
  // A row that is one web link, with a note under it: in the Trash the
  // text and the actions share the first line, and the embed's question
  // and the note take full lines under the text, as in the outline. With
  // the row set to `nowrap` the embed stayed on the text's line and the
  // text wrapped a character a line (your report, 2026-10-09).
  const LINK = 'af000000-0000-4000-a000-000000000009'
  const source = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** https://www.youtube.com/watch?v=aaaaaaaaaaa
${drawer(LINK)}A note under the link.
*** The next one
${drawer('af000000-0000-4000-a000-000000000003')}`
  const ws = await launchWith(source)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    await page.locator('.block-editor-input', { hasText: /youtube\.com/ }).click()
    await page.keyboard.press('Meta+Shift+Backspace')
    await expect.poll(() => readOrg(ws)).not.toContain(LINK)
    await gotoSection(page, 'Trash')
    const entry = page.locator('.trash-entry')
    await expect(entry).toHaveCount(1)
    await expect(entry.locator('.web-embed')).toBeVisible()
    await expect(entry.locator('.block-note')).toHaveValue('A note under the link.')
    const boxes = await entry.evaluate((el) => {
      const box = (sel: string) => {
        const r = el.querySelector(sel)!.getBoundingClientRect()
        return { top: r.top, bottom: r.bottom, left: r.left, width: r.width, height: r.height }
      }
      return { text: box('.block-editor-input'), extras: box('.trash-entry-extras'), embed: box('.web-embed'), note: box('.block-note') }
    })
    // The text holds its line: one line tall, and most of the row wide.
    expect(boxes.text.height).toBeLessThan(30)
    expect(boxes.text.width).toBeGreaterThan(200)
    // The actions sit on that line, at its right.
    expect(boxes.extras.top).toBeLessThan(boxes.text.bottom)
    expect(boxes.extras.left).toBeGreaterThan(boxes.text.left + boxes.text.width - 1)
    // The embed and the note come under it, each on a line of its own.
    expect(boxes.embed.top).toBeGreaterThanOrEqual(boxes.text.bottom - 1)
    expect(boxes.note.top).toBeGreaterThanOrEqual(boxes.embed.bottom - 1)
  } finally {
    await ws.close()
  }
})
