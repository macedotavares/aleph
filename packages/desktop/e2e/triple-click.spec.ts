// A triple-click selects the whole row, pills included (the report,
// 2026-10-10). Chromium's own third press selects the paragraph, which an
// atomic pill cuts short: before the pill the selection collapsed to the
// row's start, after it the tail alone was selected. The row, and the
// hoisted title, select their whole contents themselves.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import type { Page } from 'playwright'
import { present } from '@aleph/shared'

const STAMP = '[2026-09-25 Thu 09:00]'
const DUNE = 'aa000000-0000-4000-a000-000700000001'
const READ = 'aa000000-0000-4000-a000-000700000002'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

const SHELF = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Dune
${drawer(DUNE)}*** Read [[id:${DUNE}][Dune]] next
${drawer(READ)}**** a child row
*** [[id:${DUNE}][Dune]] leads the row
*** the row ends with [[id:${DUNE}][Dune]]
`

const org = (dir: string) => workspaceText(dir)

/** The selection as offsets into the focused editor's text, with its length. */
function selection(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null
    const sel = getSelection()
    if (!el || !sel || sel.rangeCount === 0) return null
    const range = sel.getRangeAt(0)
    const upTo = (node: Node, offset: number) => {
      const r = document.createRange()
      r.selectNodeContents(el)
      r.setEnd(node, offset)
      return r.toString().length
    }
    return {
      start: upTo(range.startContainer, range.startOffset),
      end: upTo(range.endContainer, range.endOffset),
      total: el.textContent?.length ?? 0,
      editor: el.className,
    }
  })
}

const whole = async (page: Page) => {
  const s = await selection(page)
  expect(s).not.toBeNull()
  expect(present(s).total).toBeGreaterThan(0)
  expect(present(s).start).toBe(0)
  expect(present(s).end).toBe(present(s).total)
  return present(s)
}

const editor = (page: Page, text: string) => page.locator('.block-editor-input', { hasText: text }).first()

/** Triple-click at `x` px into the editor's line. */
async function triple(page: Page, el: ReturnType<typeof editor>, x: number) {
  const box = present(await el.boundingBox())
  await el.click({ clickCount: 3, position: { x, y: box.height / 2 } })
  await page.waitForTimeout(100)
}

/** Where the editor's text ends, in px from its left. */
const textEnd = (el: ReturnType<typeof editor>) =>
  el.evaluate((node) => {
    const r = document.createRange()
    r.selectNodeContents(node)
    return r.getBoundingClientRect().width
  })

const blur = async (page: Page) => {
  await page.mouse.click(1200, 900)
  await page.waitForTimeout(200)
}

test('a triple-click before or after a pill selects the whole row', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    const row = editor(page, 'Read')
    await row.waitFor()

    // Before the pill: on "Read".
    await triple(page, row, 8)
    await whole(page)
    await blur(page)

    // After the pill: on "next".
    await triple(page, row, (await textEnd(row)) - 6)
    await whole(page)
    await blur(page)

    // A pill at the row's start, and one at its end.
    const leads = editor(page, 'leads the row')
    await triple(page, leads, (await textEnd(leads)) - 6)
    await whole(page)
    await blur(page)
    const ends = editor(page, 'the row ends with')
    await triple(page, ends, 8)
    await whole(page)
    await blur(page)
  } finally {
    await ws.close()
  }
})

test('typing over the selection replaces the row, pill included', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    const row = editor(page, 'Read')
    await row.waitFor()
    await triple(page, row, 8)
    await whole(page)
    await page.keyboard.type('x')
    await blur(page)
    await page.waitForTimeout(1500)
    const file = org(ws.dir)
    expect(file).toContain(`\n*** x\n:PROPERTIES:\n:ID: ${READ}\n`)
    expect(file).not.toContain(`Read [[id:${DUNE}][Dune]] next`)
  } finally {
    await ws.close()
  }
})

test('a triple-click on a hoisted title with a pill selects the whole title', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    const bullet = page.locator(`.outline-item-row[data-row-block-id="${READ}"]`).first().locator('.outline-item-bullet')
    await bullet.dblclick()
    const title = page.locator('.hoist-title')
    await expect(title).toHaveText('Read Dune next')
    const box = present(await title.boundingBox())
    await title.click({ clickCount: 3, position: { x: 8, y: box.height / 2 } })
    await page.waitForTimeout(100)
    const s = await whole(page)
    expect(s.editor).toContain('hoist-title')
  } finally {
    await ws.close()
  }
})
