// A clipping's row (MD2b, design-system D94): its page arrow before its
// tags, so they end where every row's tags end, and the guide of what is
// under it from under its bullet, beside its passage, however many lines
// the passage runs to (your Inbox, 2026-10-17).

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { pdfOf } from './pdf-fixture.js'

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

test('a link to a clipping ends in a quote mark, outside its line; a link to anything else has none', async () => {
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** a passage worth keeping
${drawer('cr000000-0000-4000-a000-000000000002', ':KIND: quote\n:NOTER_PAGE: 3\n')}*** plain node
${drawer('cr000000-0000-4000-a000-000000000003')}*** see [[id:cr000000-0000-4000-a000-000000000002][a passage worth keeping]] beside [[id:cr000000-0000-4000-a000-000000000003][plain node]]
${drawer('cr000000-0000-4000-a000-000000000004')}`)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    const editor = page.locator('.block-editor-input', { hasText: /^see/ })
    await expect(editor).toBeVisible()
    const read = () => editor.evaluate((el) => {
      const links = [...el.querySelectorAll<HTMLElement>('.inline-link')]
      return links.map((a) => {
        const after = getComputedStyle(a, '::after')
        const range = document.createRange()
        range.selectNodeContents(a)
        return {
          text: a.textContent,
          content: after.content,
          mask: after.maskImage.includes('svg'),
          // The line is the link's border: it spans the text alone.
          lineWidth: a.getBoundingClientRect().width,
          textWidth: [...a.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).reduce((w, n) => {
            const r = document.createRange()
            r.selectNodeContents(n)
            return w + r.getBoundingClientRect().width
          }, 0),
          room: parseFloat(getComputedStyle(a).marginRight),
        }
      })
    })
    const [clip, plain] = await read()
    expect(clip!.text).toBe('a passage worth keeping')
    expect(clip!.content).toBe('""')
    expect(clip!.mask).toBe(true)
    expect(Math.abs(clip!.lineWidth - clip!.textWidth)).toBeLessThanOrEqual(1)
    expect(clip!.room).toBeGreaterThan(8)
    expect(plain!.content).toBe('none')
    expect(plain!.room).toBe(0)
    // The row saves the link alone: no mark in its text.
    await expect(editor).toHaveText('see a passage worth keeping beside plain node')
  } finally {
    await ws.close()
  }
})

test('a clipping’s own page holds the arrow to its place in the PDF, in the title’s corner', async () => {
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** [[file:assets/paper.pdf][paper.pdf]]
${drawer('cr000000-0000-4000-a000-000000000005')}*** Second page has more words
${drawer('cr000000-0000-4000-a000-000000000006', ':KIND: quote\n:NOTER_PAGE: (2 . 0.0707)\n:NOTER_DOCUMENT: assets/paper.pdf\n')}**** a thought under it
${drawer('cr000000-0000-4000-a000-000000000007')}`)
  const { page } = ws
  try {
    const assets = join(ws.dir, 'assets')
    mkdirSync(assets, { recursive: true })
    writeFileSync(join(assets, 'paper.pdf'), pdfOf([['Hello from the first page'], ['Second page has more words']]))
    await gotoSection(page, 'Home')
    const clip = page.locator('.outline-item-row.is-quote-block').first()
    await expect(clip).toBeVisible()
    await clip.locator('.outline-item-bullet').first().dblclick()
    const wrapper = page.locator('.hoist-title-wrapper')
    const arrow = wrapper.locator(':scope > .quote-page-mark--title')
    await expect(arrow).toBeVisible()
    await expect(arrow).toHaveAttribute('aria-label', 'Open paper.pdf at page 2')
    // The corner is the arrow's: no View button beside it, and the title keeps clear of it.
    await expect(wrapper.locator(':scope > .page-view-button')).toHaveCount(0)
    const [a, w] = [(await arrow.boundingBox())!, (await wrapper.boundingBox())!]
    expect(Math.abs(a.x + a.width - (w.x + w.width))).toBeLessThanOrEqual(1)
    expect(a.width).toBe(32)
    // A press opens the viewer at the passage's page.
    await page.mouse.click(a.x + a.width / 2, a.y + a.height / 2)
    await expect(page.locator('.pdf-viewer')).toBeVisible()
    await expect(page.locator('.pdf-viewer-page-input')).toHaveValue('2')
    await expect(page.locator('.page[data-page-number="2"] .pdf-clip-box.is-current').first()).toBeAttached({ timeout: 20_000 })
  } finally {
    await ws.close()
  }
})
