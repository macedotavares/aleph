// A clipping's row (MD2b, design-system D94): its page arrow before its
// tags, so they end where every row's tags end, and the guide of what is
// under it from under its bullet, beside its passage, however many lines
// the passage runs to (your Inbox, 2026-10-17).

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-17 Sat 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** a clip of a long passage that runs over two lines of text in the outline so the guide shows how it starts and where  :clip:
${drawer('cr000000-0000-4000-a000-000000000001', ':KIND: quote\n:NOTER_PAGE: 3\n')}**** under the clip
** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** clip
${drawer('cr000000-0000-4000-a000-0000000000c1', ':COLOR: red\n')}`

test('a clipping’s arrow comes before its tags, and its guide starts under its bullet', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    const clip = page.locator('.outline-item', { has: page.locator(':scope > .outline-item-row.is-quote-block') }).first()
    const row = clip.locator(':scope > .outline-item-row')
    // The arrow first in the tags' group, the tag after it.
    await expect(row.locator('.block-tags > .quote-page-mark')).toHaveCount(1)
    const order = await row.locator('.block-tags').evaluate((g) => [...g.children].map((c) => c.className.split(' ')[0]))
    expect(order[0]).toBe('quote-page-mark')
    // Opened, the guide runs from under the bullet, beside the passage.
    await clip.locator('.outline-item-bullet').first().click()
    await expect(page.locator('.block-editor-input', { hasText: /^under the clip$/ })).toBeVisible()
    const guide = await row.evaluate((r) => {
      const before = getComputedStyle(r, '::before')
      const bullet = r.querySelector('.outline-item-bullet')!.getBoundingClientRect()
      return { content: before.content, top: parseFloat(before.top), bulletCenter: bullet.top + bullet.height / 2 - r.getBoundingClientRect().top, height: r.getBoundingClientRect().height }
    })
    // Two lines tall, the guide starts in the first, just under the bullet.
    expect(guide.content).toBe('""')
    expect(guide.height).toBeGreaterThan(40)
    expect(guide.top).toBeGreaterThan(guide.bulletCenter)
    expect(guide.top).toBeLessThan(guide.bulletCenter + 12)
  } finally {
    await ws.close()
  }
})
