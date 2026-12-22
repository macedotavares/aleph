// Every `title` shows in the app's own tooltip (design-system D26): after a
// rest, below the element, and the native one never shows, since the
// attribute is off while the pointer is on the element and back once it
// leaves.

import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'
import { drawer } from '../test-support/org-headings.js'

const LIST = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha
`

/** The words on the tooltip's last line, read from where each word draws. */
async function lastLineWords(page: Page): Promise<string[]> {
  return page.locator('.app-tooltip').evaluate((el) => {
    const words: Array<{ word: string; top: number }> = []
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
      for (const m of (n.textContent ?? '').matchAll(/\S+/g)) {
        const range = document.createRange()
        range.setStart(n, m.index)
        range.setEnd(n, m.index + m[0].length)
        words.push({ word: m[0], top: Math.round(range.getClientRects()[0]?.top ?? 0) })
      }
    }
    const last = Math.max(...words.map((w) => w.top))
    return words.filter((w) => w.top === last).map((w) => w.word)
  })
}

test('a tooltip that wraps never leaves its last word alone on a line', async () => {
  // Your screenshot of 2026-12-22: the update button's sentence, at the default
  // size, wrapped with "it." alone. Without the rule this sentence still does.
  const ws = await launchWith(LIST)
  try {
    const { page } = ws
    const button = page.getByRole('button', { name: 'Hide sidebar' })
    await button.evaluate((el) => { el.setAttribute('title', 'Version 0.1.78 is ready. Aleph restarts to install it.') })
    await button.hover()
    const tip = page.locator('.app-tooltip')
    await expect(tip).toHaveText('Version 0.1.78 is ready. Aleph restarts to install it.')
    const last = await lastLineWords(page)
    expect(last.length, `the last line: ${last.join(' ')}`).toBeGreaterThan(1)
  } finally {
    await ws.close()
  }
})

test('a title shows in the app tooltip, and the native one stays off', async () => {
  const ws = await launchWith(LIST)
  try {
    const { page } = ws
    const button = page.getByRole('button', { name: 'Hide sidebar' })
    const text = await button.getAttribute('title')
    expect(text).toBeTruthy()

    await button.hover()
    await expect(button).not.toHaveAttribute('title', /.*/)
    const tip = page.locator('.app-tooltip')
    await expect(tip).toHaveText(present(text))
    const [b, t] = [present(await button.boundingBox()), present(await tip.boundingBox())]
    expect(t.y).toBeGreaterThan(b.y + b.height - 1)

    await page.mouse.move(600, 400)
    await expect(tip).toHaveCount(0)
    await expect(button).toHaveAttribute('title', present(text))
  } finally {
    await ws.close()
  }
})

// A crumb shown in full has nothing to add in a tooltip; a crumb cut short
// shows its whole label.
const LONG = 'A heading much longer than thirty characters'
const TRAIL = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha
**** ${LONG}
***** Leaf
`

test('a title that repeats text shown in full stays off', async () => {
  const ws = await launchWith(TRAIL)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    // Rows start collapsed: hoist one level at a time.
    for (const name of ['Alpha', LONG, 'Leaf']) {
      const row = page.locator('.outline-item-row').filter({ has: page.getByText(name, { exact: true }) }).first()
      await row.locator('.outline-item-bullet').first().dblclick()
      await expect(page.locator('.hoist-title')).toHaveText([name])
    }

    const tip = page.locator('.app-tooltip')
    const short = page.locator('.breadcrumb-bar .crumb', { hasText: 'Alpha' })
    await expect(short).toHaveAttribute('title', 'Alpha')
    await short.hover()
    await page.waitForTimeout(900)
    await expect(tip).toHaveCount(0)

    await page.mouse.move(600, 400)
    const cut = page.locator('.breadcrumb-bar .crumb', { hasText: 'A heading' })
    await cut.hover()
    await expect(tip).toHaveText(LONG)
  } finally {
    await ws.close()
  }
})
