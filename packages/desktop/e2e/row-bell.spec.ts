// The visual bell: a gesture that does nothing on purpose shakes its row
// (`lib/row-bell.ts`), and changes nothing else.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import type { Page } from 'playwright'

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

// Alice is tagged, so the Library files her at its top level.
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** First
*** Second
*** Alice  :person:
${drawer('rb000000-0000-4000-a000-000000000001')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** person
`

function row(page: Page, title: string) {
  return page
    .locator('.outline-item-row[data-row-key]', {
      has: page.locator('.block-editor-input', { hasText: new RegExp(`^${title}$`) }),
    })
    .first()
}

/** First with a row under it, so a level can open and close. */
const LEVELS = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** First
**** Under the first
*** Second
`

/** Presses `key` and says which rows rang the bell, by their text. */
async function rang(page: Page, key: string): Promise<string[]> {
  await page.evaluate(() => {
    const w = window as unknown as { rang: string[]; bellObserver?: MutationObserver }
    w.rang = []
    w.bellObserver?.disconnect()
    w.bellObserver = new MutationObserver((recs) => {
      for (const r of recs) {
        const el = r.target as Element
        if (el.hasAttribute('data-bell')) w.rang.push(el.querySelector('.block-editor-input')?.textContent ?? '')
      }
    })
    w.bellObserver.observe(document.body, { attributes: true, subtree: true, attributeFilter: ['data-bell'] })
  })
  await page.keyboard.press(key)
  await page.waitForTimeout(600)
  return page.evaluate(() => (window as unknown as { rang: string[] }).rang)
}

/** Put the caret at the end of the focused editor's text. */
async function caretToEnd(page: Page) {
  await page.evaluate(() => {
    const inPage = <T>(v: T | null | undefined): T => {
      if (v === null || v === undefined) throw new Error('expected a value')
      return v
    }
    const el = document.activeElement as HTMLElement
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    inPage(getSelection()).removeAllRanges()
    inPage(getSelection()).addRange(range)
  })
}

test.describe('the visual bell', () => {
  test('Tab on a first row shakes it and moves nothing', async () => {
    const ws = await launchWith(SOURCE)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await row(page, 'First').locator('.block-editor-input').click()

      await page.keyboard.press('Tab')
      await expect(row(page, 'First')).toHaveAttribute('data-bell', '')
      // The shake ends and the row can ring again.
      await expect(row(page, 'First')).not.toHaveAttribute('data-bell', '')
      await expect(page.locator('.outline-item-children .block-editor-input', { hasText: /^First$/ })).toHaveCount(0)
    } finally {
      await ws.close()
    }
  })

  test('Enter on a top-level Library row shakes it and adds no row', async () => {
    const ws = await launchWith(SOURCE)
    try {
      const { page } = ws
      await gotoSection(page, 'Library')
      await row(page, 'Alice').locator('.block-editor-input').click()
      await caretToEnd(page)
      const before = await page.locator('.outline-item-row[data-row-key]').count()

      await page.keyboard.press('Enter')
      await expect(row(page, 'Alice')).toHaveAttribute('data-bell', '')
      await page.waitForTimeout(400)
      expect(await page.locator('.outline-item-row[data-row-key]').count()).toBe(before)
    } finally {
      await ws.close()
    }
  })

  for (const section of ['Notebook', 'Calendar']) {
    test(`Enter on an empty row with no level to leave shakes it and adds no row: ${section === 'Notebook' ? 'a page’s top level' : 'a day’s'}`, async () => {
      // Enter on an empty row takes it a level out (A2); at a page's top
      // level nothing happened, with no bell (filed 2026-11-04, "enter on a
      // new line no-ops and deserves a bell"). Under a day, Shift+Tab's
      // bell rang already.
      const ws = await launchWith(LEVELS)
      try {
        const { page } = ws
        await gotoSection(page, section)
        if (section === 'Notebook') {
          await row(page, 'Second').locator('.block-editor-input').click()
          await caretToEnd(page)
          await page.keyboard.press('Enter')
        } else {
          // An empty day's + row makes its first row at the click.
          await page.locator('.outline-item-add-row').first().click()
        }
        await expect(page.locator('.block-editor-input:focus')).toHaveText('')
        const before = await page.locator('.outline-item-row[data-row-key]').count()
        expect(await rang(page, 'Enter')).toEqual([''])
        expect(await page.locator('.outline-item-row[data-row-key]').count()).toBe(before)
        await expect(page.locator('.block-editor-input:focus')).toHaveText('')
      } finally {
        await ws.close()
      }
    })
  }

  test('Cmd+Opt+← closes an open level, silent, and with every level closed shakes the caret’s row', async () => {
    const ws = await launchWith(LEVELS)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      const under = page.locator('.block-editor-input', { hasText: /^Under the first$/ })
      await row(page, 'Second').locator('.block-editor-input').click()
      await page.keyboard.press('ControlOrMeta+Alt+ArrowRight')
      await expect(under).toBeVisible()

      expect(await rang(page, 'ControlOrMeta+Alt+ArrowLeft')).toEqual([])
      await expect(under).toHaveCount(0)
      expect(await rang(page, 'ControlOrMeta+Alt+ArrowLeft')).toEqual(['Second'])
      // With nothing focused, the outline's first row.
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      expect(await rang(page, 'ControlOrMeta+Alt+ArrowLeft')).toEqual(['First'])
      await expect(row(page, 'First')).toBeVisible()
      await expect(row(page, 'Second')).toBeVisible()
    } finally {
      await ws.close()
    }
  })

  test('Cmd+Shift+. goes up from a page, silent, and with no page above shakes the caret’s row', async () => {
    const ws = await launchWith(LEVELS)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await row(page, 'First').locator('.block-editor-input').click()
      await page.keyboard.press('ControlOrMeta+.')
      await expect(row(page, 'Under the first')).toBeVisible()
      await expect(row(page, 'Second')).toHaveCount(0)

      await row(page, 'Under the first').locator('.block-editor-input').click()
      expect(await rang(page, 'ControlOrMeta+Shift+.')).toEqual([])
      await expect(row(page, 'Second')).toBeVisible()
      await row(page, 'Second').locator('.block-editor-input').click()
      expect(await rang(page, 'ControlOrMeta+Shift+.')).toEqual(['Second'])
      await expect(row(page, 'Second')).toBeVisible()
    } finally {
      await ws.close()
    }
  })

  test('undo and redo with nothing left shake the caret’s row', async () => {
    const ws = await launchWith(LEVELS)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await row(page, 'Second').locator('.block-editor-input').click()
      expect(await rang(page, 'ControlOrMeta+z')).toEqual(['Second'])
      expect(await rang(page, 'ControlOrMeta+Shift+z')).toEqual(['Second'])
      await expect(row(page, 'Second')).toBeVisible()
    } finally {
      await ws.close()
    }
  })
})

/**
 * Bravo holds Xnode, which stands under Alpha too. Alpha's rows are sorted,
 * so a merge into it goes the main process's way.
 */
const HELD_TWICE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha
:PROPERTIES:
:ID: rb000000-0000-4000-a000-000000000011
:CREATED: ${STAMP}
:SORT: text
:END:
**** Xnode
${drawer('rb000000-0000-4000-a000-000000000012')}*** Bravo
${drawer('rb000000-0000-4000-a000-000000000013')}**** [[id:rb000000-0000-4000-a000-000000000012][Xnode]]
*** Charlie
`

test('a merge whose row holds a node already under the row above rings, and changes nothing', async () => {
  const ws = await launchWith(HELD_TWICE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await expect(row(page, 'Bravo')).toBeVisible()
    const before = workspaceText(ws.dir)
    await page.locator('.block-editor-input', { hasText: /^Bravo$/ }).click()
    await page.evaluate(() => {
      const inPage = <T>(v: T | null | undefined): T => {
        if (v === null || v === undefined) throw new Error('expected a value')
        return v
      }
      const el = document.activeElement as HTMLElement
      const range = document.createRange()
      range.setStart(el, 0)
      range.collapse(true)
      inPage(window.getSelection()).removeAllRanges()
      inPage(window.getSelection()).addRange(range)
    })
    await page.waitForTimeout(300)
    expect(await rang(page, 'Backspace')).toEqual(['Bravo'])
    await expect(row(page, 'Alpha')).toBeVisible()
    await expect(row(page, 'Bravo')).toBeVisible()
    // Nothing was written: the file is as it was.
    await page.waitForTimeout(1500)
    expect(workspaceText(ws.dir)).toBe(before)
  } finally {
    await ws.close()
  }
})
