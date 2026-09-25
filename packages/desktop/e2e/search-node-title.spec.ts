// A new search node's title starts empty, with "Untitled search" drawn in
// grey where it would be. The first key typed replaces the words.
//
// Reported 2026-09-25: "the placeholder title "(Untitled Search)" should be
// grey, and immediately overwritten by whatever the user types after "? "."

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'
import type { Page } from 'playwright'

async function placeholderOf(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null
    if (!el) return null
    const before = getComputedStyle(el, '::before')
    return {
      text: el.textContent,
      content: before.content,
      color: before.color,
      ink: getComputedStyle(el).color,
    }
  })
}

test('"? " makes a search node whose title is typed straight in', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    await page.locator('.outline-item-add-row').first().click()
    await page.waitForTimeout(400)

    await page.keyboard.type('?')
    await page.waitForTimeout(500)
    await expect(page.locator('.search-setup-panel').first()).toBeVisible()

    // Empty title, grey placeholder.
    const empty = await placeholderOf(page)
    expect(empty?.text).toBe('')
    expect(empty?.content).toBe('"Untitled search"')
    expect(empty?.color).not.toBe(empty?.ink)

    // The space after `?` is dropped; the rest is the title.
    await page.keyboard.type(' Books to read')
    await page.waitForTimeout(300)
    const typed = await placeholderOf(page)
    expect(typed?.text).toBe('Books to read')
    expect(typed?.content).toBe('none')

    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.waitForTimeout(1500)
    const org = readFileSync(join(ws.dir, 'workspace.org'), 'utf8')
    expect(org).toMatch(/\*\*\* Books to read\n:PROPERTIES:[\s\S]*?:KIND: search/)
    expect(org).not.toContain('Untitled')
  } finally {
    await ws.close()
  }
})

test('a search node left untitled saves an empty headline and reloads with the placeholder', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    await page.locator('.outline-item-add-row').first().click()
    await page.waitForTimeout(400)
    await page.keyboard.type('?')
    await page.waitForTimeout(500)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.waitForTimeout(1500)

    const org = readFileSync(join(ws.dir, 'workspace.org'), 'utf8')
    expect(org).toMatch(/\*\*\* \n:PROPERTIES:[\s\S]*?:KIND: search/)

    const next = await ws.reopen()
    await gotoSection(next, 'Library')
    const untitled = next.locator('.block-editor-input[data-placeholder="Untitled search"]')
    await expect(untitled).toHaveCount(1)
    await expect(untitled).toHaveText('')
  } finally {
    await ws.close()
  }
})
