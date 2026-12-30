// Remove link (backlog #113): a web link's toolbar and its row's menu each
// turn the link back into its label as plain text, its styles kept, as the
// selection's Remove link does; one undo brings the link back. An address
// is a link again as soon as it is plain text, so one written bare, typed,
// pasted, or standing as a link's label goes in the code style, which keeps
// it text through the next keystroke and a relaunch (#2292, #2217).

import { expect, test } from '@playwright/test'
import type { ElectronApplication, Page } from 'playwright'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'
import { lineEndKey } from './line-keys.js'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** see [[https://example.com/tides][the tides]] first
${drawer('rl113000-0000-4000-a000-000000000001')}*** then *[[https://example.com/ferry][the ferry]]* at six
${drawer('rl113000-0000-4000-a000-000000000002')}*** bare https://example.org here
${drawer('rl113000-0000-4000-a000-000000000003')}*** full [[https://example.com/a][https://example.com/a/long]] label
${drawer('rl113000-0000-4000-a000-000000000004')}*** host [[https://example.com/b][example.com]] label
${drawer('rl113000-0000-4000-a000-000000000005')}`

const row = (page: Page, start: RegExp) => page.locator('.block-editor-input', { hasText: start }).first()
const toolbar = (page: Page) => page.locator('.floating-toolbar[aria-label="Link"]')
const menuItems = (page: Page) => page.locator('.block-context-menu-item')
const saved = (ws: Workspace, text: string) => expect.poll(() => workspaceText(ws.dir), { timeout: 5000 }).toContain(text)

test('the toolbar’s Remove link leaves the label as text, and one undo brings the link back', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const see = row(page, /^see/)
    await see.locator('.web-link').click()
    await expect(toolbar(page)).toBeVisible()
    await toolbar(page).locator('[data-action="link.remove"]').click()
    await expect(toolbar(page)).toHaveCount(0)
    await saved(ws, '*** see the tides first\n')
    await expect(see.locator('.web-link')).toHaveCount(0)
    await expect(see).toHaveText('see the tides first')

    await page.mouse.click(1200, 880)
    await page.keyboard.press('ControlOrMeta+z')
    await saved(ws, '*** see [[https://example.com/tides][the tides]] first\n')
    await expect(see.locator('.web-link')).toHaveText('the tides')

    // A bare address goes in the code style, and one undo makes it a link again.
    const bare = row(page, /^bare/)
    await bare.locator('.auto-link').click()
    await expect(toolbar(page)).toBeVisible()
    await toolbar(page).locator('[data-action="link.remove"]').click()
    await saved(ws, '*** bare ~https://example.org~ here\n')
    await expect(bare.locator('.auto-link')).toHaveCount(0)
    await expect(bare.locator('code.inline-code')).toHaveText(/https:\/\/example\.org/u)
    await page.mouse.click(1200, 880)
    await page.keyboard.press('ControlOrMeta+z')
    await saved(ws, '*** bare https://example.org here\n')
    await expect(bare.locator('.auto-link')).toHaveText('https://example.org')
  } finally {
    await ws.close()
  }
})

test('the menu’s Remove link on a link keeps its bold, and on a bare address leaves it as code', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const then = row(page, /^then/)
    await then.locator('.web-link').click({ button: 'right' })
    await menuItems(page).filter({ hasText: 'Remove link' }).click()
    await saved(ws, '*** then *the ferry* at six\n')
    await expect(then.locator('.web-link')).toHaveCount(0)
    await expect(then.locator('.em')).toHaveText('the ferry')

    await row(page, /^bare/).locator('.auto-link').click({ button: 'right' })
    await expect(menuItems(page).filter({ hasText: 'Edit link…' })).toBeVisible()
    await menuItems(page).filter({ hasText: 'Remove link' }).click()
    await saved(ws, '*** bare ~https://example.org~ here\n')
  } finally {
    await ws.close()
  }
})

test('a link whose label is an address leaves the address as code, from its toolbar or its menu', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await row(page, /^full/).locator('.web-link').click()
    await toolbar(page).locator('[data-action="link.remove"]').click()
    await saved(ws, '*** full ~https://example.com/a/long~ label\n')
    await row(page, /^host/).locator('.web-link').click({ button: 'right' })
    await menuItems(page).filter({ hasText: 'Remove link' }).click()
    await saved(ws, '*** host ~example.com~ label\n')
    for (const start of [/^full/, /^host/]) {
      await expect(row(page, start).locator('.web-link, .auto-link')).toHaveCount(0)
    }
  } finally {
    await ws.close()
  }
})

async function clipboard(app: ElectronApplication, text: string): Promise<void> {
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), text)
}

test('an address Aleph linked as it was typed or pasted leaves as code, stays text as you type on and after a relaunch, and comes back with one undo', async () => {
  const ws = await launchWith(SOURCE)
  const { page, app } = ws
  try {
    await gotoSection(page, 'Notebook')
    const see = row(page, /^see/)
    await see.click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.type(' or example.net ')
    const typed = see.locator('.auto-link', { hasText: 'example.net' })
    await expect(typed).toBeVisible()
    await clipboard(app, 'https://example.net/pasted')
    await page.keyboard.press('ControlOrMeta+v')
    await page.keyboard.type(' too')
    // A pasted address alone lands as a link labelled with itself, `[[url]]` in the file.
    const pasted = see.locator('.web-link', { hasText: 'example.net/pasted' })
    await expect(pasted).toBeVisible()
    await saved(ws, 'first or example.net [[https://example.net/pasted]] too\n')

    await typed.click()
    await toolbar(page).locator('[data-action="link.remove"]').click()
    await saved(ws, 'first or ~example.net~ [[https://example.net/pasted]] too\n')
    await pasted.click()
    await toolbar(page).locator('[data-action="link.remove"]').click()
    await saved(ws, 'first or ~example.net~ ~https://example.net/pasted~ too\n')
    await expect(see.locator('.auto-link')).toHaveCount(0)
    await expect(see.locator('.web-link')).toHaveText('the tides')

    // The next keystroke types beside the code and links nothing.
    await see.click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.type('!')
    await saved(ws, 'first or ~example.net~ ~https://example.net/pasted~ too!\n')
    await expect(see.locator('.auto-link')).toHaveCount(0)

    // One undo takes the ! back, and one more brings the last link back.
    await page.mouse.click(1200, 880)
    await page.keyboard.press('ControlOrMeta+z')
    await page.keyboard.press('ControlOrMeta+z')
    await saved(ws, 'first or ~example.net~ [[https://example.net/pasted]] too\n')
    await expect(pasted).toHaveText('https://example.net/pasted')
    await page.keyboard.press('ControlOrMeta+z')
    await saved(ws, 'first or example.net [[https://example.net/pasted]] too\n')

    // Removed again, the code holds through a relaunch.
    await pasted.click()
    await toolbar(page).locator('[data-action="link.remove"]').click()
    await saved(ws, 'first or example.net ~https://example.net/pasted~ too\n')
    const again = await ws.relaunch()
    await gotoSection(again, 'Notebook')
    const after = row(again, /^see/)
    await expect(after.locator('code.inline-code')).toHaveText(/example\.net\/pasted/u)
    await expect(after.locator('.auto-link')).toHaveCount(1)
  } finally {
    await ws.close()
  }
})
