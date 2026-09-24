// Undo across the surfaces this program built — decision #11.
//
// An audit of all 39 mutations found five gaps, every one of them on a screen
// the tag & property program added: the settings rows, the `required` word,
// field order, and typing a field name. The program added UI faster than it
// added undo, which is what the decision anticipated.
//
// These drive the real thing because the gesture is the point: a chip is
// clicked, a popover opens, a value is chosen, and Cmd+Z has to put the old
// one back on screen — not merely in the database.

import { expect, test } from '@playwright/test'
import { launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'
import type { Page } from 'playwright'

function row(page: Page, text: string) {
  return page
    .locator('.outline-item-row')
    .filter({
      has: page.locator('.block-editor-input, .clone-pill', {
        hasText: new RegExp(`^${text}$`),
      }),
    })
    .first()
}

async function gotoSection(page: Page, label: string) {
  await page.locator('.sidebar-item-label', { hasText: label }).first().click()
  await page.waitForTimeout(400)
}

/** The value shown on the settings row labelled `label`. */
function settingValue(page: Page, label: string) {
  return page
    .locator('.settings-row')
    .filter({ has: page.locator('.settings-row-label', { hasText: new RegExp(`^${label}$`) }) })
    .first()
    .locator('.settings-row-value')
}

test.describe('undo reaches the settings rows', () => {
  test("Cmd+Z puts a property's type back", async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoSection(page, 'Properties')
      await row(page, 'status').locator('.outline-item-bullet').first().click()
      await page.waitForTimeout(500)

      const type = settingValue(page, 'Type')
      await expect(type).toHaveText('Text')

      await type.click()
      await page.waitForTimeout(400)
      await page.locator('.settings-popover').getByText('Number', { exact: true }).first().click()
      await page.waitForTimeout(700)
      await expect(type).toHaveText('Number')

      await page.keyboard.press('Meta+z')
      await page.waitForTimeout(900)
      await expect(type).toHaveText('Text')

      // And forward again, so the command is not one-directional.
      await page.keyboard.press('Meta+Shift+z')
      await page.waitForTimeout(900)
      await expect(type).toHaveText('Number')
    } finally {
      await ws.close()
    }
  })

  test('Cmd+Z puts the Multi flag back', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoSection(page, 'Properties')
      await row(page, 'status').locator('.outline-item-bullet').first().click()
      await page.waitForTimeout(500)

      const multi = settingValue(page, 'Multi')
      const before = (await multi.innerText()).trim()

      await multi.click()
      await page.waitForTimeout(400)
      const other = before === 'Multiple' ? 'Single' : 'Multiple'
      await page.locator('.settings-popover').getByText(other, { exact: true }).first().click()
      await page.waitForTimeout(700)
      await expect(multi).toHaveText(other)

      await page.keyboard.press('Meta+z')
      await page.waitForTimeout(900)
      await expect(multi).toHaveText(before)
    } finally {
      await ws.close()
    }
  })
})

test.describe('undo reaches a tag binding', () => {
  test('Cmd+Z puts the required word back', async () => {
    // `required` is per-(tag, property) — decision #7 — so the command names
    // the binding rather than the definition.
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoSection(page, 'Tags')
      await row(page, 'task').locator('.outline-item-bullet').first().click()
      await page.waitForTimeout(500)
      await row(page, 'Fields').locator('.outline-item-bullet').first().click()
      await page.waitForTimeout(500)

      const word = page.locator('.binding-required-word').first()
      await expect(word).toBeVisible()
      const before = (await word.innerText()).trim()

      await word.click()
      await page.waitForTimeout(700)
      await expect(word).not.toHaveText(before)

      await page.keyboard.press('Meta+z')
      await page.waitForTimeout(900)
      await expect(word).toHaveText(before)
    } finally {
      await ws.close()
    }
  })
})
