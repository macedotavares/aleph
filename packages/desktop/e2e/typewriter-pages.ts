// The pages and steps the typewriter scroll's cases share (writing-mode.spec.ts,
// writing-mode-glide.spec.ts): a page of forty rows, a page of many rows behind
// a link, the caret put at a row's end with the mode started from the palette,
// and twenty Enters read frame by frame.

import { expect } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, type Workspace } from './workspace.js'
import { glideOf, offNow, PAGE, startLineFrames, stopLineFrames, type Glide } from './line-frames.js'
import { clickAtEnd } from './rows.js'
import { drawer } from '../test-support/org-headings.js'

export const MODE = '.app-layout[data-writing-mode="on"]'

/** Runs `name` from the palette. */
export async function runAction(page: Page, name: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  const palette = page.getByRole('dialog', { name: 'Actions' })
  await expect(palette).toBeVisible()
  await page.keyboard.type(name)
  await expect(palette.locator('.palette-item', { hasText: name }).first()).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(palette).toHaveCount(0)
}

export const ROWS = 40
export const rowId = (i: number) => `wm130000-0000-4000-b000-${String(i).padStart(12, '0')}`
export const PAGE_OF_ROWS = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}${Array.from({ length: ROWS }, (_, i) => `*** Mooring ${i + 1}\n${drawer(rowId(i + 1))}`).join('')}`

export const LONG = 'wm130000-0000-4000-c000-000000000001'
export const longId = (i: number) => `wm130000-0000-4000-d000-${String(i).padStart(12, '0')}`
export function longPage(n: number): string {
  let out = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}`
  out += `*** See [[id:${LONG}][The long page]]\n${drawer(longId(0))}*** The long page\n${drawer(LONG)}`
  for (let i = 1; i <= n; i++) out += `**** Row ${i}\n${drawer(longId(i))}`
  return out
}

export const PARAGRAPH =
  'The tide came in over the flats while the boats swung on their chains, and the harbour master walked the quay counting hulls against the list he kept in his coat, '.repeat(
    3,
  )

/** A click at the end of `text`'s row, where the caret goes. */
export async function clickEnd(page: Page, text: string): Promise<void> {
  const row = page.locator(`${PAGE} .block-editor-input`, { hasText: new RegExp(`^${text}$`) }).first()
  await clickAtEnd(row)
  await expect(row).toBeFocused()
}

/** In the mode, from the caret at the end of `text`'s row, its line brought to its height. */
export async function writeFrom(page: Page, text: string): Promise<void> {
  await clickEnd(page, text)
  await runAction(page, 'Start writing mode')
  await expect(page.locator(MODE)).toHaveCount(1)
  await expect.poll(() => offNow(page)).toBeLessThanOrEqual(1)
}

/** Twenty Enters, each with a word typed after it, every frame read until the page rests. */
export async function twentyEnters(page: Page): Promise<Glide> {
  await startLineFrames(page)
  for (let i = 1; i <= 20; i++) {
    await page.keyboard.press('Enter')
    await page.keyboard.type(`Line ${i}`, { delay: 15 })
  }
  await page.waitForTimeout(600)
  return glideOf(await stopLineFrames(page))
}

/** A long page opened from Home's link. */
export async function openLongPage(ws: Workspace): Promise<void> {
  await gotoSection(ws.page, 'Notebook')
  await ws.page.locator('.inline-link', { hasText: 'The long page' }).click()
  await expect(ws.page.locator(`${PAGE} .hoist-title`)).toHaveText(['The long page'])
  await expect(ws.page.locator(`${PAGE} .block-editor-input`, { hasText: /^Row 1$/ })).toBeVisible()
}

/** `text`'s row brought into view: the page scrolled from its top, or from its end, a few rows at a time as their reads land. */
export async function reach(page: Page, text: string, from: 'top' | 'end'): Promise<void> {
  await page.locator(PAGE).evaluate(
    async (el, [want, fromEnd]) => {
      const settle = () => new Promise((resolve) => setTimeout(resolve, 60))
      const find = () => [...el.querySelectorAll('.block-editor-input')].find((e) => e.textContent === want)
      el.dispatchEvent(new WheelEvent('wheel', { bubbles: true })) // a hand takes over: a page just out of the mode holds its line
      el.scrollTo({ top: fromEnd ? el.scrollHeight : 0 })
      for (let i = 0; i < 600 && find() === undefined; i++) {
        await settle()
        if (fromEnd) el.scrollTo({ top: el.scrollHeight })
        else el.scrollBy({ top: 300 })
      }
      find()?.scrollIntoView({ block: 'center' })
    },
    [text, from === 'end'] as const,
  )
  await expect(page.locator(`${PAGE} .block-editor-input`, { hasText: new RegExp(`^${text}$`) }).first()).toBeVisible()
}
