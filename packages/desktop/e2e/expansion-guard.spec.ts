// The expansion guard (docs/plans/expansion-guard.md): a step of
// Cmd+Opt+→ that would show more than 1,000 rows asks first, in a toast,
// with Proceed and Hoist into this row; any other key or a press elsewhere
// sends it away. A smaller step opens at once.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-20 Tue 09:00]'
const hex = (n: number) => n.toString(16).padStart(12, '0')
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

/** Home holding `parents` rows of `kids` children each. */
function outline(parents: number, kids: number): string {
  let s = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}`
  let n = 1
  for (let p = 1; p <= parents; p++) {
    s += `*** Parent ${p}\n${drawer(`e9000000-0000-4000-a000-${hex(n++)}`)}`
    for (let k = 1; k <= kids; k++) s += `**** Child ${k} of ${p}\n${drawer(`e9000000-0000-4000-a000-${hex(n++)}`)}`
  }
  return s + `** Library\n${drawer('00000000-0000-0000-0000-000000000002')}`
}

const toast = (page: Page) => page.locator('.toast')
const children = (page: Page) => page.locator('.block-editor-input', { hasText: /^Child \d+ of \d+$/ })

async function home(page: Page) {
  await gotoSection(page, 'Notebook')
  await expect(page.locator('.block-editor-input', { hasText: /^Parent 1$/ })).toBeVisible()
}

test('a step past 1,000 rows asks, and Cmd+Opt+→ again takes it', async () => {
  const ws = await launchWith(outline(3, 400))
  const { page } = ws
  try {
    await home(page)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.keyboard.press('ControlOrMeta+Alt+ArrowRight')
    await expect(toast(page)).toContainText('1,200 rows would open at once, enough to slow Aleph down.')
    // Nothing focused: no row to hoist into, so Proceed alone.
    await expect(toast(page).locator('.toast-action')).toHaveText(['Proceed⌥⌘→'])
    await page.waitForTimeout(500)
    await expect(children(page)).toHaveCount(0)

    await page.keyboard.press('ControlOrMeta+Alt+ArrowRight')
    await expect(children(page).first()).toBeVisible()
    await expect(toast(page)).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('Hoist into this row opens the caret\'s row as its page', async () => {
  const ws = await launchWith(outline(3, 400))
  const { page } = ws
  try {
    await home(page)
    await page.locator('.block-editor-input', { hasText: /^Parent 2$/ }).click()
    await page.keyboard.press('ControlOrMeta+Alt+ArrowRight')
    await expect(toast(page).locator('.toast-action')).toHaveText(['Proceed⌥⌘→', 'Hoist into this row⌘.'])
    await toast(page).locator('.toast-action', { hasText: 'Hoist into this row' }).click()
    await expect(page.locator('.hoist-title')).toHaveText('Parent 2')
    await expect(toast(page)).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('any other key sends the toast away and opens nothing; so does a press elsewhere', async () => {
  const ws = await launchWith(outline(3, 400))
  const { page } = ws
  try {
    await home(page)
    await page.locator('.block-editor-input', { hasText: /^Parent 1$/ }).click()
    await page.keyboard.press('ControlOrMeta+Alt+ArrowRight')
    await expect(toast(page)).toBeVisible()
    await page.keyboard.press('ArrowDown')
    await expect(toast(page)).toHaveCount(0)
    // The key did what it does: the caret went down a row.
    await expect(page.locator('.block-editor-input:focus')).toHaveText('Parent 2')
    await expect(children(page)).toHaveCount(0)

    await page.keyboard.press('ControlOrMeta+Alt+ArrowRight')
    await expect(toast(page)).toBeVisible()
    await page.locator('.block-editor-input', { hasText: /^Parent 3$/ }).click()
    await expect(toast(page)).toHaveCount(0)
    await expect(children(page)).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('a step under the line opens at once', async () => {
  const ws = await launchWith(outline(2, 10))
  const { page } = ws
  try {
    await home(page)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.keyboard.press('ControlOrMeta+Alt+ArrowRight')
    await expect(children(page)).toHaveCount(20)
    await expect(toast(page)).toHaveCount(0)
  } finally {
    await ws.close()
  }
})
