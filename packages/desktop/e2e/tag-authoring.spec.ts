// A tag's Fields and Template can be made from inside the app.
//
// Reported 2026-09-24: "it's easy enough to create a new tag, simply by
// adding it to the Tags outline […] however, the same isn't true for adding
// properties to it. even if i add a "Fields" node, nothing in there allows
// me to configure its properties." docs/plans/tag-property-creation.md, S3.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'
import type { Page } from 'playwright'
import { withoutPropertyDrawers } from '../test-support/org-text.js'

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

async function gotoTagsRoot(page: Page) {
  await gotoSection(page, 'Tags')
  const crumb = page.locator('.breadcrumb-bar .crumb', { hasText: 'Tags' }).first()
  if (await crumb.count() > 0) {
    await crumb.click()
    await page.waitForTimeout(500)
  }
}

async function blurEditor(page: Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.waitForTimeout(1200)
}

function orgText(dir: string): string {
  return readFileSync(join(dir, 'workspace.org'), 'utf8')
}

test.describe('a new tag, given fields from its page', () => {
  test('the Tags outline canonicalises the name, and + Add field makes Fields', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoTagsRoot(page)
      await page.locator('.outline-item-add-row').first().click()
      await page.waitForTimeout(400)
      await page.keyboard.type('Recipe Book')
      await blurEditor(page)
      await expect(row(page, 'recipe book')).toBeVisible()

      // Its page: a hoisted tag, offering the two places a row can go.
      await row(page, 'recipe book').locator('.outline-item-bullet').first().dblclick()
      await page.waitForTimeout(700)
      await expect(page.locator('.outline-item-add-label')).toHaveText(['Add field', 'Add template content'])

      await page.locator('.outline-item-add-row', { hasText: 'Add field' }).click()
      await page.waitForTimeout(500)
      await page.keyboard.type('servings')
      await blurEditor(page)

      await expect(row(page, 'servings').locator('.binding-required-word')).toHaveText('optional')
      expect(withoutPropertyDrawers(orgText(ws.dir))).toMatch(/\*\*\*\* recipe_book\n\*\*\*\*\* Fields\n/)
      expect(orgText(ws.dir)).toMatch(/\*\*\*\*\* Fields\n:PROPERTIES:\n[^*]*:KIND: fields\n/)
    } finally {
      await ws.close()
    }
  })
})

test.describe('a new tag, and "Fields" typed under it', () => {
  test('the tag has its Fields at once; a row typed "Fields" is template content; rows typed in Fields bind', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoTagsRoot(page)
      // A new tag: its Fields comes with it (Miguel's answer of 2026-10-13).
      await page.locator('.outline-item-add-row').first().click()
      await page.waitForTimeout(400)
      await page.keyboard.type('film')
      await page.keyboard.press('Enter')
      await page.waitForTimeout(400)
      await expect.poll(() => orgText(ws.dir)).toMatch(/\*\*\*\* film\n(?:.*\n)*?\*\*\*\*\* Fields\n:PROPERTIES:\n[^*]*:KIND: fields\n/)

      // A row typed "Fields" under it goes into Template, as any other.
      await page.keyboard.press('Tab')
      await page.waitForTimeout(400)
      await page.keyboard.type('Fields')
      await blurEditor(page)
      await expect.poll(() => withoutPropertyDrawers(orgText(ws.dir))).toMatch(/\*\*\*\*\* Template\n\*\*\*\*\*\* Fields\n/)
      expect(orgText(ws.dir).match(/:KIND: fields/g)?.length).toBe(2)

      // The tag's own Fields, first under it: a row typed in it is a field.
      const fieldsEditor = row(page, 'Fields').locator('.block-editor-input').first()
      await fieldsEditor.click()
      await page.keyboard.press('End')
      await page.keyboard.press('Enter')
      await page.waitForTimeout(400)
      await page.keyboard.press('Tab')
      await page.waitForTimeout(400)
      await page.keyboard.type('director')
      await blurEditor(page)
      await expect.poll(() => orgText(ws.dir)).toMatch(/:KIND: fields\n:END:\n\*+ \[\[ref:[0-9a-f-]+\]\[director\]\]/)
    } finally {
      await ws.close()
    }
  })
})

test.describe('renaming a tag row', () => {
  test('renames the tag on the blocks carrying it', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoTagsRoot(page)
      const editor = row(page, 'task').locator('.block-editor-input').first()
      await editor.click()
      await page.keyboard.press('End')
      await page.keyboard.type('s')
      await blurEditor(page)

      await gotoSection(page, 'Library')
      await expect(page.locator('.block-tag', { hasText: 'tasks' }).first()).toBeVisible()
      expect(orgText(ws.dir)).toContain('Write the thing  :tasks:')
    } finally {
      await ws.close()
    }
  })
})
