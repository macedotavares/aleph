// Selection (O3): Cmd+click, Shift+click, Cmd+drag, auto-scroll, and the
// batch operations on a selection — indent, outdent, move to…, delete —
// each one Cmd+Z.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import type { Page } from 'playwright'

const STAMP = '[2026-09-25 Thu 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

const HEAD = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}`

const TREE = `${HEAD}*** Alpha
*** Bravo
**** Bravo one
**** Bravo two
*** Charlie
*** Delta
*** Echo
`

const org = (dir: string) => readFileSync(join(dir, 'workspace.org'), 'utf8')

const row = (page: Page, title: string) =>
  page
    .locator('.outline-item-row[data-row-key]', {
      has: page.locator('.block-editor-input', { hasText: new RegExp(`^${title}$`) }),
    })
    .first()

const text = (page: Page, title: string) =>
  row(page, title).locator('.block-editor-input').first()

async function selected(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('.outline-item-row.is-selected .block-editor-input')]
      .map((el) => (el.textContent ?? '').trim())
      .filter((t) => t !== ''),
  )
}

async function expand(page: Page, title: string) {
  await row(page, title).locator('.outline-item-toggle').first().click()
  await page.waitForTimeout(400)
}

test('Cmd+click toggles rows; Shift+click takes a range', async () => {
  const ws = await launchWith(TREE)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    await expand(page, 'Bravo')

    await text(page, 'Alpha').click({ modifiers: ['Meta'] })
    await text(page, 'Charlie').click({ modifiers: ['Meta'] })
    await text(page, 'Bravo one').click({ modifiers: ['Meta'] })
    expect(await selected(page)).toEqual(['Alpha', 'Bravo one', 'Charlie'])

    await text(page, 'Charlie').click({ modifiers: ['Meta'] })
    expect(await selected(page)).toEqual(['Alpha', 'Bravo one'])

    // Shift+click measures from the last Cmd+clicked row, across levels.
    await text(page, 'Delta').click({ modifiers: ['Shift'] })
    expect(await selected(page)).toEqual(['Bravo one', 'Bravo two', 'Charlie', 'Delta'])

    // From the row being edited when nothing is selected.
    await page.keyboard.press('Escape')
    await text(page, 'Alpha').click()
    await text(page, 'Bravo').click({ modifiers: ['Shift'] })
    expect(await selected(page)).toEqual(['Alpha', 'Bravo'])

    // Cmd+click with a row being edited: that row joins first.
    await page.keyboard.press('Escape')
    await text(page, 'Echo').click()
    await text(page, 'Charlie').click({ modifiers: ['Meta'] })
    expect(await selected(page)).toEqual(['Charlie', 'Echo'])
  } finally {
    await ws.close()
  }
})

test('Cmd+drag adds a marquee to the selection', async () => {
  const ws = await launchWith(TREE)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    await text(page, 'Alpha').click({ modifiers: ['Meta'] })

    // Drag from the whitespace right of Delta down past Echo, holding Cmd.
    const d = (await row(page, 'Delta').boundingBox())!
    const e = (await row(page, 'Echo').boundingBox())!
    await page.keyboard.down('Meta')
    await page.mouse.move(d.x + d.width - 4, d.y + d.height / 2)
    await page.mouse.down()
    await page.mouse.move(d.x + d.width - 30, e.y + e.height - 2, { steps: 8 })
    await page.mouse.up()
    await page.keyboard.up('Meta')
    expect(await selected(page)).toEqual(['Alpha', 'Delta', 'Echo'])
  } finally {
    await ws.close()
  }
})

test('Tab and Shift+Tab move the selection, and one Cmd+Z undoes each', async () => {
  const ws = await launchWith(TREE)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    await text(page, 'Charlie').click({ modifiers: ['Meta'] })
    await text(page, 'Delta').click({ modifiers: ['Meta'] })

    await page.keyboard.press('Tab')
    await expect.poll(() => org(ws.dir)).toContain('**** Bravo two\n**** Charlie\n**** Delta\n*** Echo')
    // The rows keep their selection through the move.
    expect(await selected(page)).toEqual(['Charlie', 'Delta'])

    await page.keyboard.press('Shift+Tab')
    await expect.poll(() => org(ws.dir)).toContain('**** Bravo two\n*** Charlie\n*** Delta\n*** Echo')

    await page.keyboard.press('Meta+z')
    await expect.poll(() => org(ws.dir)).toContain('**** Bravo two\n**** Charlie\n**** Delta\n*** Echo')
    await page.keyboard.press('Meta+z')
    await expect.poll(() => org(ws.dir)).toContain('**** Bravo two\n*** Charlie\n*** Delta\n*** Echo')
  } finally {
    await ws.close()
  }
})

test('a selected child travels with its selected parent', async () => {
  const ws = await launchWith(TREE)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    await expand(page, 'Bravo')
    await text(page, 'Bravo').click({ modifiers: ['Meta'] })
    await text(page, 'Bravo one').click({ modifiers: ['Meta'] })
    await page.keyboard.press('Tab')
    // Bravo goes under Alpha with both its children; Bravo one stays Bravo's.
    await expect.poll(() => org(ws.dir)).toContain('*** Alpha\n**** Bravo\n***** Bravo one\n***** Bravo two\n*** Charlie')
  } finally {
    await ws.close()
  }
})

test('the menu moves and deletes the whole selection', async () => {
  const ws = await launchWith(TREE)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    await text(page, 'Alpha').click({ modifiers: ['Meta'] })
    await text(page, 'Echo').click({ modifiers: ['Meta'] })

    await row(page, 'Alpha').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Move 2 blocks to…' }).click()
    await expect(page.locator('.picker-search')).toBeFocused()
    await page.keyboard.type('Charlie')
    await expect(page.locator('.picker-item .suggestion-row-title')).toHaveText(['Charlie'])
    await page.keyboard.press('Enter')
    await expect.poll(() => org(ws.dir)).toContain('*** Charlie\n**** Alpha\n**** Echo\n*** Delta')

    await page.mouse.click(1200, 900)
    await page.keyboard.press('Meta+z')
    await expect.poll(() => org(ws.dir)).toContain('*** Alpha\n*** Bravo')

    await text(page, 'Charlie').click({ modifiers: ['Meta'] })
    await text(page, 'Delta').click({ modifiers: ['Meta'] })
    await row(page, 'Delta').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Delete 2 blocks' }).click()
    await expect.poll(() => org(ws.dir)).not.toContain('*** Charlie')
    expect(org(ws.dir)).not.toContain('*** Delta')

    await page.mouse.click(1200, 900)
    await page.keyboard.press('Meta+z')
    await expect.poll(() => org(ws.dir)).toContain('*** Charlie\n*** Delta')
  } finally {
    await ws.close()
  }
})

test('a marquee dragged to the bottom edge scrolls and keeps selecting', async () => {
  const many = Array.from({ length: 60 }, (_, i) => `*** Row ${String(i + 1).padStart(2, '0')}\n`).join('')
  const ws = await launchWith(HEAD + many)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    const first = (await row(page, 'Row 01').boundingBox())!
    const view = page.viewportSize() ?? { width: 1200, height: 800 }
    await page.mouse.move(first.x + first.width - 4, first.y + first.height / 2)
    await page.mouse.down()
    await page.mouse.move(first.x + first.width - 40, view.height - 6, { steps: 10 })
    // Hold at the edge while the view scrolls.
    await page.waitForTimeout(2500)
    await page.mouse.move(first.x + first.width - 41, view.height - 5)
    await page.mouse.up()
    const scrolled = await page.evaluate(() => document.querySelector('.app-main')?.scrollTop ?? 0)
    expect(scrolled).toBeGreaterThan(200)
    const picked = await selected(page)
    expect(picked[0]).toBe('Row 01')
    expect(picked.length).toBeGreaterThan(30)
  } finally {
    await ws.close()
  }
})
