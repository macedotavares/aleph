// The Trash (TV1, docs/plans/trash-view.md): a trashed row listed with where
// it was, its rows opening under it read-only, restored to its place with
// one undo step; after a relaunch, listed at once from the index, which
// keeps its rows (EA4, docs/plans/ea4-trash-from-the-index.md); deleted for
// good, and the trash emptied; with the app's data gone, listed from the
// folder's trash file.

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
const readTrash = (ws: Workspace) => {
  try {
    return readFileSync(join(ws.dir, '.aleph', 'trash.org'), 'utf8')
  } catch {
    return null
  }
}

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

test('after a relaunch the trash lists it from the index, its rows with it; Delete for good and Empty', async () => {
  const ws = await launchWith(SOURCE)
  try {
    await trashTheNote(ws)
    await expect.poll(() => readTrash(ws)).toContain(NOTE)
    const page = await ws.relaunch()
    // The empty words never show before the list: watched from before the
    // section opens.
    await page.evaluate(() => {
      const seen = new Set<string>()
      ;(window as { __trashSeen?: Set<string> }).__trashSeen = seen
      new MutationObserver(() => {
        if (document.querySelector('.trash-empty')) seen.add('empty')
      }).observe(document.body, { childList: true, subtree: true, characterData: true })
    })
    await gotoSection(page, 'Trash')
    const entry = page.locator('.trash-entry')
    await expect(entry.locator('.block-editor-input').first()).toHaveText('A note to lose')
    expect(await page.evaluate(() => [...((window as { __trashSeen?: Set<string> }).__trashSeen ?? [])])).toEqual([])
    await entry.locator('.outline-item-bullet').first().click()
    await expect(entry.locator('.outline-item-children .block-editor-input').first()).toHaveText('a row under it')
    await entry.getByRole('button', { name: 'Delete for good' }).click()
    await page.getByRole('button', { name: 'Delete for good' }).last().click()
    await expect(page.locator('.trash-empty')).toBeVisible()
  } finally {
    await ws.close()
  }
})

// V2 and EA4: the folder carries the trash in `.aleph/trash.org`, so a new
// Mac or a moved folder, with no index, lists the row and restores it.
test('with the app’s data gone, the folder’s trash file lists the row, and Restore puts it back', async () => {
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
    await expect.poll(() => readTrash(ws)).toBe('')
  } finally {
    await ws.close()
  }
})

test('a trashed row is as wide as in the outline, with when it went and its actions on its path’s line', async () => {
  // Your look, 2026-10-21: beside its time and two text buttons, a long
  // row wrapped in half the column. Now the row keeps an outline row's
  // width, the time sits at the right of the path's line, the path folds
  // before it, and Restore and Delete for good are icons shown on hover.
  // The same text sits twice in the file: at the top of Home, measured in
  // the outline, and under a deep path, trashed.
  const LONG = 'af000000-0000-4000-a000-000000000010'
  const text = 'A long row that wraps in the outline, '.repeat(6).trim()
  let deep = ''
  for (let i = 0; i < 8; i++) {
    deep += `${'*'.repeat(i + 3)} A level of the path with a long name ${i}\n${drawer(`af000000-0000-4000-a000-00000000002${i}`)}`
  }
  const source = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** ${text}
${drawer('af000000-0000-4000-a000-000000000011')}${deep}${'*'.repeat(11)} ${text}
${drawer(LONG)}`
  const ws = await launchWith(source)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    const outlineWidth = await page
      .locator('.block-editor-input', { hasText: text })
      .first()
      .evaluate((el) => el.getBoundingClientRect().width)
    await page.evaluate(
      (blockId) => (window as unknown as { aleph: { invoke: (c: string, a: unknown) => Promise<void> } }).aleph.invoke('trash_block', { blockId }),
      LONG,
    )
    await expect.poll(() => readOrg(ws)).not.toContain(LONG)
    await gotoSection(page, 'Trash')
    const entry = page.locator('.trash-entry')
    await expect(entry).toHaveCount(1)
    await expect(entry.locator('.crumb-more')).toBeVisible()
    const boxes = await entry.evaluate((el) => {
      const box = (sel: string) => {
        const r = el.querySelector(sel)!.getBoundingClientRect()
        return { top: r.top, bottom: r.bottom, left: r.left, width: r.width }
      }
      const crumbs = [...el.querySelectorAll('.crumb-slot:not(.crumb-slot--folded)')].map((c) => c.getBoundingClientRect().right)
      return {
        text: box('.block-editor-input').width,
        line: box('.trash-entry-line'),
        row: box('.references-entry-row'),
        when: box('.trash-entry-when'),
        crumbsRight: Math.max(...crumbs),
      }
    })
    expect(Math.abs(boxes.text - outlineWidth)).toBeLessThan(2)
    expect(boxes.when.top).toBeGreaterThanOrEqual(boxes.line.top)
    expect(boxes.when.bottom).toBeLessThanOrEqual(boxes.row.top + 8)
    expect(boxes.crumbsRight).toBeLessThanOrEqual(boxes.when.left)
    // Icons alone, at rest out of sight, shown while the entry is pointed at.
    const restore = entry.getByRole('button', { name: 'Restore' })
    await expect(restore).toHaveText('')
    await page.mouse.move(1, 1)
    await expect(restore).toHaveCSS('opacity', '0')
    await entry.hover()
    await expect(restore).toHaveCSS('opacity', '1')
  } finally {
    await ws.close()
  }
})
