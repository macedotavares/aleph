// A property added under Properties is a property.
//
// Reported 2026-09-24: "if i add a new property to the properties outline,
// there's nothing i can do with it. […] as soon as i click the + there, the
// node bullet seems to indicate the existence of children but once i click
// it, it changes to a regular bullet." Reproduced live the same day: the
// row had no definition behind it, drew the "has hidden settings" bullet
// from its position alone, opened into nothing, and was never written to
// the org file. docs/plans/tag-property-creation.md, stage S1.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG, workspaceText } from './workspace.js'
import type { Locator, Page } from 'playwright'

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

/** Whether the bullet shows the halo of a collapsed row with hidden content. */
async function bulletHalo(r: Locator): Promise<boolean> {
  return (await r.locator('.outline-item-bullet').first().getAttribute('data-collapsed')) !== null
}

/** The row whose editor has focus: the one the add row just created. */
function focusedRow(page: Page) {
  return page.locator('.outline-item-row:has(.block-editor-input:focus)').first()
}

test.describe('a row added under Properties', () => {
  test('opens onto its settings, and is in the file once named', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoSection(page, 'Properties')
      const before = await page.locator('.settings-rows').count()
      await page.locator('.outline-item-add-row').first().click()
      await page.waitForTimeout(500)

      // A definition from the moment it exists: its settings are open below
      // the empty row, so the halo it used to draw over nothing is gone.
      await expect(page.locator('.settings-rows')).toHaveCount(before + 1)

      await page.keyboard.type('servings')
      // The Properties section has no hoist title to click away to.
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      await page.waitForTimeout(1500)

      const org = workspaceText(ws.dir)
      expect(org).toMatch(/\*\*\* servings\n:PROPERTIES:\n:ID: [0-9a-f-]+\n(?::CREATED: [^\n]+\n)?(?::UPDATED: [^\n]+\n)?:TYPE: text\n/)

      // And it is still a property after the index is rebuilt from the file.
      const next = await ws.reopen()
      await gotoSection(next, 'Properties')
      const servings = row(next, 'servings')
      await expect(servings).toBeVisible()
      expect(await bulletHalo(servings)).toBe(true)
      await servings.locator('.outline-item-bullet').first().click()
      await next.waitForTimeout(400)
      await expect(next.locator('.settings-row-label', { hasText: 'Type' })).toHaveCount(1)
    } finally {
      await ws.close()
    }
  })

  test('a taken name says so and stays in the editor', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoSection(page, 'Properties')
      await page.locator('.outline-item-add-row').first().click()
      await page.waitForTimeout(500)
      await page.keyboard.type('status')
      await page.waitForTimeout(800)
      const r = focusedRow(page)
      await expect(r.locator('.chip--warning')).toHaveText('name taken')
      await page.keyboard.type('2')
      await page.waitForTimeout(800)
      await expect(page.locator('.chip--warning')).toHaveCount(0)
    } finally {
      await ws.close()
    }
  })

  // Your answer of 2026-11-13: a row left on a name another one has goes
  // back to the name it had, and its chip goes with it; a tag's row alike.
  for (const { section, made, taken } of [
    { section: 'Properties', made: 'stage', taken: 'status' },
    { section: 'Tags', made: 'label', taken: 'task' },
  ] as const) {
    test(`a ${section === 'Tags' ? "tag's" : "field's"} row left on a taken name goes back to its own`, async () => {
      const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
      const { page } = ws
      try {
        await gotoSection(page, section)
        await page.locator('.outline-item-add-row').first().click()
        await page.waitForTimeout(500)
        await page.keyboard.type(made)
        await page.waitForTimeout(800)
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
        await page.waitForTimeout(800)
        // Renamed, by the keys, onto a name another one has.
        await row(page, made).locator('.block-editor-input').click()
        await page.keyboard.press('Meta+a')
        await page.keyboard.type(taken)
        await page.waitForTimeout(800)
        await expect(focusedRow(page).locator('.chip--warning')).toHaveText('name taken')
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
        await page.waitForTimeout(800)
        await expect(row(page, made)).toBeVisible()
        await expect(page.locator('.chip--warning')).toHaveCount(0)
        await page.waitForTimeout(1500)
        const org = workspaceText(ws.dir)
        expect(org).toMatch(new RegExp(`\\* ${made}\n`))
        expect(org.match(new RegExp(`\\* ${taken}\n`, 'g')) ?? []).toHaveLength(1)
      } finally {
        await ws.close()
      }
    })
  }
})

test.describe('a row typed in Fields', () => {
  test('is a plain row until it binds', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoSection(page, 'Tags')
      const crumb = page.locator('.breadcrumb-bar .crumb', { hasText: 'Tags' }).first()
      if (await crumb.count() > 0) {
        await crumb.click()
        await page.waitForTimeout(500)
      }
      await row(page, 'task').locator('.outline-item-bullet').first().click()
      await page.waitForTimeout(400)
      await row(page, 'Fields').locator('.outline-item-bullet').first().dblclick()
      await page.waitForTimeout(700)
      await page.locator('.outline-item-add-row').first().click()
      await page.waitForTimeout(400)
      await page.keyboard.type('publisher')
      await page.waitForTimeout(500)

      // Not a definition yet: no halo, nothing to open.
      expect(await bulletHalo(focusedRow(page))).toBe(false)

      await page.locator('.hoist-title').first().click()
      await page.waitForTimeout(1200)
      // Bound: now it is the definition, and it opens onto its settings.
      const bound = row(page, 'publisher')
      expect(await bulletHalo(bound)).toBe(true)
    } finally {
      await ws.close()
    }
  })
})
