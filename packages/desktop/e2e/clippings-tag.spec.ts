// Settings › PDFs (TASKS.md, App & settings, your answers of 2026-10-16 and
// 18): a default tag every clipping takes once it is chosen, kept on the
// tag in the file as `:CLIPPINGS: on`; the clippings made before keep their
// tags.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { clip, pdfOf } from './pdf-fixture.js'
import { withoutPropertyDrawers } from '../test-support/org-text.js'

const STAMP = '[2026-10-18 Sun 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** [[file:assets/paper.pdf][paper.pdf]]
${drawer('ct000000-0000-4000-a000-000000000001')}`

const fileText = (dir: string) => readFileSync(join(dir, 'workspace.org'), 'utf8')

test('a clipping made after the default tag is chosen takes it; one made before keeps none', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    mkdirSync(join(ws.dir, 'assets'), { recursive: true })
    writeFileSync(join(ws.dir, 'assets', 'paper.pdf'), pdfOf([['Made before the choice', 'Made after the choice']]))
    await gotoSection(page, 'Home')
    const openViewer = async () => {
      await page.locator('.file-chip[data-file-path="assets/paper.pdf"]').first().click()
      const figure = page.locator('.attachment-figure--pdf canvas').first()
      await expect(figure).toBeVisible()
      await figure.click()
      await expect(page.locator('.pdf-viewer')).toBeVisible()
    }
    await openViewer()
    await clip(page, 1, 'Made before the choice')
    await page.keyboard.press('Escape')
    await expect(page.locator('.pdf-viewer')).toHaveCount(0)

    // Settings › PDFs › Clippings: a new tag, typed.
    await page.keyboard.press('Meta+,')
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'PDFs' }).click()
    await expect(page.locator('.settings-group-title')).toHaveText('Clippings')
    const button = page.locator('.settings-default-tag')
    await expect(button).toHaveText('None')
    await button.click()
    await expect(page.locator('.picker-search')).toBeFocused()
    await page.keyboard.type('quote')
    await page.locator('.picker-item', { hasText: 'Create #quote' }).click()
    await expect(button.locator('.block-tag')).toHaveText(/quote/)
    await expect.poll(() => fileText(ws.dir)).toContain(':CLIPPINGS: on\n')
    await page.keyboard.press('Escape')
    await expect(page.locator('.settings-pane')).toHaveCount(0)

    await openViewer()
    await clip(page, 1, 'Made after the choice')
    await expect.poll(() => withoutPropertyDrawers(fileText(ws.dir))).toMatch(/#\+begin_quote\nMade after the choice\n#\+end_quote\n/)
    const org = withoutPropertyDrawers(fileText(ws.dir))
    // Tagged, it files in the Library as any tagged node does, its row under
    // the PDF a link to it.
    expect(org).toMatch(/\*\*\* +:quote:\n#\+begin_quote\nMade after the choice\n/)
    expect(org).toMatch(/\*\*\*\* +\n#\+begin_quote\nMade before the choice\n/)
  } finally {
    await ws.close()
  }
})
