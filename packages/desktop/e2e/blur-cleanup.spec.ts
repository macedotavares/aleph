// The blur-cleanup ladder (`OutlineItem`'s handleBlur): what leaving a row
// does to it. An empty plain row goes; an empty row that holds something
// (children, a tag) stays. The sole-link case, a row that is only a mention
// becoming a clone, is `library-home.spec.ts`'s "a node made by a lone
// @-mention is a clone"; a value cell's own ladder is covered in
// `property-value-editing.spec.ts` and `value-children.spec.ts`.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'
import type { Page } from 'playwright'

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha
*** Parent
**** Kid
*** Ana  :person:
${drawer('bc000000-0000-4000-a000-000000000001')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** person
`

const org = (ws: Workspace) => workspaceText(ws.dir)

function editor(page: Page, title: string) {
  return page.locator('.outline-item-row[data-row-key] .block-editor-input', { hasText: new RegExp(`^${title}$`) }).first()
}

/** Empty the row reading `title`, then leave it. */
async function emptyAndLeave(page: Page, title: string) {
  await editor(page, title).click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('Backspace')
  await page.waitForTimeout(300)
  await page.locator('.section-title').click()
  await page.waitForTimeout(1500)
}

async function rowCount(page: Page) {
  return page.locator('.outline-item-row[data-row-key]').count()
}

test.describe('leaving a row', () => {
  test('an empty plain row goes', async () => {
    const ws = await launchWith(SOURCE)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      const before = await rowCount(page)
      await editor(page, 'Alpha').click()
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
      await page.keyboard.press('Enter')
      await expect.poll(() => rowCount(page)).toBe(before + 1)

      await page.locator('.section-title').click()
      await expect.poll(() => rowCount(page)).toBe(before)
      await page.waitForTimeout(1500)
      expect(org(ws)).not.toMatch(/^\*+ *$/m)
    } finally {
      await ws.close()
    }
  })

  // The audit of 2026-09-29 found a moved row never cleaned up: the move
  // marked it as moving, and nothing cleared the mark when the row stayed
  // mounted. No click between the move and the edit: a click refocuses the
  // row, and would hide the bug.
  test('a row moved with Cmd+Shift+↓ still goes when emptied', async () => {
    const ws = await launchWith(SOURCE)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      const before = await rowCount(page)
      await editor(page, 'Alpha').click()
      await page.keyboard.press('ControlOrMeta+Shift+ArrowDown')
      await expect(page.locator('.outline-item-row[data-row-key] .block-editor-input').first()).not.toHaveText('Alpha')
      await page.waitForTimeout(300)
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.press('Backspace')
      await page.waitForTimeout(300)
      await page.locator('.section-title').click()
      await expect.poll(() => rowCount(page)).toBe(before - 1)
      await page.waitForTimeout(1500)
      expect(org(ws)).not.toMatch(/^\*+ *$/m)
      expect(org(ws)).not.toContain('Alpha')
    } finally {
      await ws.close()
    }
  })

  test('an emptied row with children stays, with them', async () => {
    const ws = await launchWith(SOURCE)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      if ((await editor(page, 'Kid').count()) === 0) {
        await page
          .locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input', { hasText: /^Parent$/ }) })
          .locator('.outline-item-bullet')
          .first()
          .click()
      }
      await expect(editor(page, 'Kid')).toHaveCount(1)
      await emptyAndLeave(page, 'Parent')
      await expect(editor(page, 'Kid')).toHaveCount(1)
      expect(org(ws)).toMatch(/^\*\*\*\* Kid$/m)
    } finally {
      await ws.close()
    }
  })

  // A space at the end of a heading is gone at the next load (the parser
  // trims a line's end), so leaving the row drops it, and the file and the
  // index stay equal (a3e5d771, the answer of 2026-10-23).
  test('a space typed at the end goes when the row is left, in the row and in the file', async () => {
    const ws = await launchWith(SOURCE)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await editor(page, 'Alpha').click()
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
      await page.keyboard.type(' and more  ')
      // The typing's own save writes the spaces first.
      await page.waitForTimeout(600)
      await page.locator('.section-title').click()
      await expect(editor(page, 'Alpha and more')).toHaveCount(1)
      await expect.poll(() => org(ws)).toMatch(/^\*\*\* Alpha and more$/m)
    } finally {
      await ws.close()
    }
  })

  // Another app taking the focus: the page hears what Chromium sends as the
  // window resigns key, and the caret's row keeps the caret through it.
  test('an empty row stays while another app has the focus, and goes when the caret leaves it here', async () => {
    const ws = await launchWith(SOURCE)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      const before = await rowCount(page)
      await editor(page, 'Alpha').click()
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
      await page.keyboard.press('Enter')
      await expect.poll(() => rowCount(page)).toBe(before + 1)

      await page.evaluate(() => {
        const el = document.activeElement as HTMLElement
        el.dispatchEvent(new FocusEvent('blur'))
        el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
        window.dispatchEvent(new FocusEvent('blur'))
      })
      await page.waitForTimeout(1000)
      await page.evaluate(() => {
        const el = document.activeElement as HTMLElement
        window.dispatchEvent(new FocusEvent('focus'))
        el.dispatchEvent(new FocusEvent('focus'))
        el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
      })
      await page.waitForTimeout(400)
      expect(await rowCount(page)).toBe(before + 1)

      // Back in Aleph, the caret goes elsewhere: the empty row goes.
      await page.locator('.section-title').click()
      await expect.poll(() => rowCount(page)).toBe(before)
      await page.waitForTimeout(1500)
      expect(org(ws)).not.toMatch(/^\*+ *$/m)
    } finally {
      await ws.close()
    }
  })

  test('an emptied row with a tag stays, with it', async () => {
    const ws = await launchWith(SOURCE)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await emptyAndLeave(page, 'Ana')
      await expect(page.locator('.outline-item-row[data-row-block-id="bc000000-0000-4000-a000-000000000001"]')).toHaveCount(1)
      expect(org(ws)).toContain(':person:')
    } finally {
      await ws.close()
    }
  })
})
