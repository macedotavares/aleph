// A listed entry's path (TASKS.md, the answers of 2026-11-13, with the
// Trash open): it sits on its row's text edge, its first crumb over the
// text's first letter; it ends at its last crumb, no chevron after it; and a
// path that is a section alone names it beside its icon. In References as in
// the Trash (trash-view.spec.ts).

import { expect, test } from '@playwright/test'
import { elementInk, textInk } from './ink.js'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-10-17 Sat 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const TARGET = 'ep000000-0000-4000-a000-000000000001'
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Target
${drawer(TARGET)}*** Projects
${drawer('ep000000-0000-4000-a000-000000000002')}**** Writing about [[id:${TARGET}][Target]] here
${drawer('ep000000-0000-4000-a000-000000000003')}*** Beside [[id:${TARGET}][Target]] at home
${drawer('ep000000-0000-4000-a000-000000000004')}`

test('a References entry’s path starts over its row’s first letter, ends at its last crumb, and names a section alone', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  const before = await page.evaluate(() => document.documentElement.getAttribute('data-theme'))
  try {
    await gotoSection(page, 'Notebook')
    await page.locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: /^Target$/ }) }).first().locator('.outline-item-bullet').first().dblclick()
    const entries = page.locator('.references-entry')
    await expect(entries).toHaveCount(2)
    const lone = entries.filter({ hasText: 'Beside' })
    const deep = entries.filter({ hasText: 'Writing about' })
    await expect(lone.locator('.crumb--named')).toHaveText('Notebook')
    await expect(lone.locator('.crumbs--compact .crumb-sep:visible')).toHaveCount(0)
    await expect(deep.locator('.crumbs--compact .crumb-sep:visible')).toHaveCount(1)
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => { document.documentElement.setAttribute('data-theme', t) }, theme)
      for (const entry of [lone, deep]) {
        const editor = entry.locator('.block-editor-input').first()
        const first = present(((await editor.textContent()) ?? '').trim()[0])
        const letter = await textInk(page, editor, first)
        const icon = await elementInk(page, entry.locator('.crumbs--compact .crumb-slot').first().locator('.icon').first(), 0)
        expect(Math.abs(icon.left - letter.left), `${theme}, ${first}: ${icon.left} ${letter.left}`).toBeLessThanOrEqual(0.75)
      }
    }
  } finally {
    await page.evaluate((t) => {
      if (t === null) document.documentElement.removeAttribute('data-theme')
      else document.documentElement.setAttribute('data-theme', t)
    }, before)
    await ws.close()
  }
})
