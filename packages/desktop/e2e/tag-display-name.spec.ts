// A tag whose name holds `_` shows it as a space ("recipe book" for
// `recipe_book`). Enter at the end of its row in the Tags outline used to
// save that spaced text as the tag's name: fields made under it then bound to
// a tag nothing carried, and the next launch listed the tag twice.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'
import type { Page } from 'playwright'

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Pancakes  :recipe_book:
${drawer('aa000000-0000-4000-a000-000100000003')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** recipe_book
${drawer('bb000000-0000-4000-a000-000000000009')}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}`

const org = (ws: Workspace) => workspaceText(ws.dir)

async function gotoTagsRoot(page: Page) {
  await gotoSection(page, 'Tags')
  const crumb = page.locator('.breadcrumb-bar .crumb', { hasText: 'Tags' }).first()
  if ((await crumb.count()) > 0) {
    await crumb.click()
    await page.waitForTimeout(500)
  }
}

function tagRows(page: Page) {
  return page.locator('.outline-item-row .block-editor-input', { hasText: /^recipe book$/ })
}

test('Enter at the end of a multi-word tag keeps its name, and it is listed once', async () => {
  const ws = await launchWith(SOURCE)
  try {
    let page = ws.page
    await gotoTagsRoot(page)
    await tagRows(page).first().click()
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
    await page.waitForTimeout(600)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.waitForTimeout(1500)

    expect(org(ws)).not.toContain('recipe book')
    expect(org(ws).match(/^\*+ recipe_book$/gm)).toHaveLength(1)

    page = await ws.reopen()
    await gotoTagsRoot(page)
    await expect(tagRows(page)).toHaveCount(1)
  } finally {
    await ws.close()
  }
})
