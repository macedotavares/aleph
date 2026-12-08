// Undo shows what it changed (docs/plans/u3b-rows-undo-views.md, item 3;
// design-system D44). The caret goes back where it stood when the step
// began, and the rows the step touched take the accent wash for a moment.

import { expect, test } from '@playwright/test'
import type { ElectronApplication, Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-05 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha
*** Bravo one
*** Charlie
*** Delta four
*** Echo
`

const editor = (page: Page, text: string) =>
  page.locator('.block-editor-input', { hasText: new RegExp(`^${text}$`) }).first()

/** Focus the row reading `text` and put the caret `offset` characters in. */
async function caretAt(page: Page, text: string, offset: number) {
  await editor(page, text).click()
  await page.evaluate((offset) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const el = document.activeElement as HTMLElement
    const range = document.createRange()
    range.setStart(inPage(el.firstChild), offset)
    range.collapse(true)
    const sel = inPage(window.getSelection())
    sel.removeAllRanges()
    sel.addRange(range)
  }, offset)
  await page.waitForTimeout(150)
}

/** The focused row's text and the caret's offset in it. */
function caret(page: Page) {
  return page.evaluate(() => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const el = document.activeElement as HTMLElement
    const sel = inPage(window.getSelection())
    const pre = document.createRange()
    pre.selectNodeContents(el)
    pre.setEnd(sel.getRangeAt(0).startContainer, sel.getRangeAt(0).startOffset)
    return { text: (el.textContent ?? '').replace(/\u200b/g, ''), offset: pre.toString().replace(/\u200b/g, '').length }
  })
}

/** The rows that carry the mark, sampled every frame for `ms`. */
function marked(page: Page, ms: number) {
  return page.evaluate((ms) => new Promise<string[]>((resolve) => {
    const seen = new Set<string>()
    const start = performance.now()
    const tick = () => {
      for (const row of document.querySelectorAll('[data-undo-mark]')) {
        seen.add((row.querySelector('.block-editor-input')?.textContent ?? row.textContent ?? '').trim())
      }
      if (performance.now() - start < ms) requestAnimationFrame(tick)
      else resolve([...seen].sort())
    }
    requestAnimationFrame(tick)
  }), ms)
}

async function open() {
  const ws = await launchWith(SOURCE)
  await gotoSection(ws.page, 'Notebook')
  return ws
}

async function paste(app: ElectronApplication, page: Page, text: string) {
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), text)
  await page.keyboard.press('ControlOrMeta+v')
  await page.waitForTimeout(500)
}

test.describe('undo shows what it changed', () => {
  test('undoing a Tab puts the caret back where it was, and marks the row', async () => {
    const ws = await open()
    try {
      const { page } = ws
      await caretAt(page, 'Charlie', 3)
      await page.keyboard.press('Tab')
      await page.waitForTimeout(400)
      const marks = marked(page, 400)
      await page.keyboard.press('ControlOrMeta+z')
      expect(await marks).toEqual(['Charlie'])
      await expect.poll(() => caret(page)).toEqual({ text: 'Charlie', offset: 3 })
      // The mark goes.
      await page.waitForTimeout(800)
      await expect(page.locator('[data-undo-mark]')).toHaveCount(0)
    } finally {
      await ws.close()
    }
  })

  test('undoing a split puts the caret back at the split', async () => {
    const ws = await open()
    try {
      const { page } = ws
      await caretAt(page, 'Delta four', 3)
      await page.keyboard.press('Enter')
      await page.waitForTimeout(400)
      await expect(editor(page, 'ta four')).toHaveCount(1)
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(() => caret(page)).toEqual({ text: 'Delta four', offset: 3 })
    } finally {
      await ws.close()
    }
  })

  test('undoing a pasted block of lines puts the caret back where the paste went in', async () => {
    const ws = await open()
    try {
      const { page } = ws
      await caretAt(page, 'Bravo one', 5)
      await paste(ws.app, page, 'x\ny')
      await expect(editor(page, 'Bravox')).toHaveCount(1)
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(() => caret(page)).toEqual({ text: 'Bravo one', offset: 5 })
    } finally {
      await ws.close()
    }
  })

  test('undoing a delete brings the row back marked, and redo marks nothing it took', async () => {
    const ws = await open()
    try {
      const { page } = ws
      await editor(page, 'Charlie').click({ modifiers: ['ControlOrMeta'] })
      await page.waitForTimeout(150)
      await page.keyboard.press('Backspace')
      await page.waitForTimeout(400)
      const undoMarks = marked(page, 400)
      await page.keyboard.press('ControlOrMeta+z')
      expect(await undoMarks).toEqual(['Charlie'])
      await page.waitForTimeout(800)
      const redoMarks = marked(page, 400)
      await page.keyboard.press('ControlOrMeta+Shift+z')
      expect(await redoMarks).toEqual([])
    } finally {
      await ws.close()
    }
  })
})
