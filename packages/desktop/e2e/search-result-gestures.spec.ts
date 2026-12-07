// A search node's results are the nodes themselves, shown by the query;
// their places in the tree are elsewhere. So a tree gesture on a result is
// refused with the bell, and the file is left as it was. Before
// (2026-10-04): Enter wrote an empty row under the search node that nothing
// showed, Tab moved the real node under the result above, Backspace at the
// start merged two nodes into one, and the rows beside the results could
// merge into them.

import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Locator, Page } from 'playwright'
import { gotoSection, launchWith, workspaceText } from './workspace.js'

const STAMP = '[2026-10-04 Sun 10:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n${extra}:END:\n`
const SEARCH = 'ab000000-0000-4000-a000-000000000c01'
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Finder
${drawer(SEARCH, ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[{"kind":"text","text":"apple"}]}}\n')}*** apple one
${drawer('ab000000-0000-4000-a000-000000000c02')}*** apple two
${drawer('ab000000-0000-4000-a000-000000000c03')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}`

const headings = (dir: string) =>
  workspaceText(dir).split('\n').filter((l) => l.startsWith('*')).join('\n')

async function caret(page: Page, editor: Locator, at: 'start' | 'end' | number) {
  await editor.click()
  await page.evaluate((where) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const el = document.activeElement as HTMLElement
    const text = el.firstChild ?? el
    const r = document.createRange()
    if (where === 'start' || where === 'end') {
      r.selectNodeContents(el)
      r.collapse(where === 'start')
    } else {
      r.setStart(text, where)
      r.collapse(true)
    }
    const s = inPage(window.getSelection())
    s.removeAllRanges()
    s.addRange(r)
  }, at)
}

/** Presses `key` and says whether a row rang the bell. */
async function rings(page: Page, key: string): Promise<boolean> {
  await page.evaluate(() => {
    const w = window as unknown as { bell: boolean }
    w.bell = false
    new MutationObserver((recs, obs) => {
      for (const r of recs) {
        if ((r.target as Element).hasAttribute('data-bell')) {
          w.bell = true
          obs.disconnect()
        }
      }
    }).observe(document.body, { attributes: true, subtree: true, attributeFilter: ['data-bell'] })
  })
  await page.keyboard.press(key)
  await page.waitForTimeout(600)
  return page.evaluate(() => (window as unknown as { bell: boolean }).bell)
}

test('a tree gesture on a search result rings the bell and changes nothing', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const finder = page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: /^Finder$/ }) }).first()
    await finder.locator('.outline-item-toggle').first().click()
    const results = finder.locator('.outline-item-children .block-editor-input')
    // Written the same minute: the later row first, as a search lists rows
    // changed together (EA5, the order its index gives).
    await expect(results).toHaveText(['apple two', 'apple one'])
    await page.waitForTimeout(1500)
    const before = headings(ws.dir)

    const cases: Array<[string, () => Locator, 'start' | 'end' | number]> = [
      ['Enter', () => results.last(), 'end'],
      ['Enter', () => results.last(), 3],
      ['Tab', () => results.last(), 'end'],
      ['Shift+Tab', () => results.last(), 'end'],
      ['Backspace', () => results.last(), 'start'],
      ['Delete', () => results.first(), 'end'],
      ['ControlOrMeta+Shift+ArrowUp', () => results.last(), 'end'],
      ['ControlOrMeta+Shift+ArrowDown', () => results.first(), 'end'],
    ]
    for (const [key, target, at] of cases) {
      await caret(page, target(), at)
      expect(await rings(page, key), `${key} at ${at}`).toBe(true)
      await expect(results).toHaveText(['apple two', 'apple one'])
    }

    // The row below the expanded search node can't merge up into its last
    // result.
    const below = page.locator('.outline-item-row:not([data-not-tree-position]) .block-editor-input', { hasText: /^apple one$/ })
    await caret(page, below.first(), 'start')
    expect(await rings(page, 'Backspace')).toBe(true)

    await page.waitForTimeout(1500)
    expect(headings(ws.dir)).toBe(before)
  } finally {
    await ws.close()
  }
})
