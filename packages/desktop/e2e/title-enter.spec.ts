// Enter at the end of a hoisted title adds a row at the top of the outline
// under it, with the caret in it (TASKS.md, 2026-09-30). It did nothing.
// Mid-title it still does nothing, and a search node's title adds no row.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import type { Page } from 'playwright'

const STAMP = '[2026-09-30 Wed 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const PROJECT = 'ae000000-0000-4000-a000-000000000001'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Projeto
${drawer(PROJECT)}**** first
**** second
`

async function hoistProject(page: Page) {
  await gotoSection(page, 'Home')
  await page
    .locator('.outline-item-row')
    .filter({ has: page.locator('.block-editor-input', { hasText: /^Projeto$/ }) })
    .first()
    .locator('.outline-item-bullet')
    .first()
    .dblclick()
  await expect(page.locator('.hoist-title')).toHaveText('Projeto')
}

const rows = (page: Page) =>
  page.locator('.outline-item-row .block-editor-input').evaluateAll(els => els.map(el => (el.textContent ?? '').replace(/​/g, '')))

test('Enter at the end of the title adds a first row and takes the caret there', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await hoistProject(page)
    expect(await rows(page)).toEqual(['first', 'second'])

    // Mid-title, nothing.
    await page.locator('.hoist-title').click()
    await page.keyboard.press('Meta+ArrowLeft')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(400)
    expect(await rows(page)).toEqual(['first', 'second'])
    await expect(page.locator('.hoist-title')).toHaveText('Projeto')

    // At the end, a row at the top, holding the caret; typing goes there.
    await page.keyboard.press('Meta+ArrowRight')
    await page.keyboard.press('Enter')
    await expect.poll(() => rows(page)).toEqual(['', 'first', 'second'])
    // The new row takes the caret a frame or so after it is on screen; a key
    // typed before that goes to the title (TASKS.md, filed with U3c).
    await expect(page.locator('.outline-item-row .block-editor-input').first()).toBeFocused()
    await page.keyboard.type('zero', { delay: 30 })
    await expect.poll(() => rows(page)).toEqual(['zero', 'first', 'second'])
    await expect(page.locator('.hoist-title')).toHaveText('Projeto')
  } finally {
    await ws.close()
  }
})
