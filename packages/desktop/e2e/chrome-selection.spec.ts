// Chrome is not text (filed 2026-09-28): Cmd+A with nothing focused lit up
// the workspace name, the breadcrumbs, the References heading and every
// label around the rows. Now nothing but what a person types into selects,
// and text in a row, the title or a field still does.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { madeAt } from '../test-support/org-headings.js'

const STAMP = '[2026-09-28 Mon 09:00]'
const { drawer } = madeAt(STAMP)
const GAMMA = 'fb000000-0000-4000-a000-000000000001'
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha project
**** Beta [[id:${GAMMA}][Gamma]]
*** Gamma
${drawer(GAMMA)}**** first child row
`

test('chrome takes no selection; rows, the title and fields do', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    const gamma = page.locator('.outline-item-row').filter({ has: page.getByText('Gamma', { exact: true }) }).last()
    await gamma.locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText(['Gamma'])

    const userSelect = (selector: string) =>
      page.locator(selector).first().evaluate((el) => getComputedStyle(el).userSelect)
    for (const chrome of [
      '.sidebar-workspace-trigger-name',
      '.breadcrumb-bar .crumb',
      '.crumbs--compact .crumb',
      '.sidebar-item-label',
    ]) {
      expect(await userSelect(chrome), chrome).toBe('none')
    }
    expect(await page.getByText('References', { exact: true }).first().evaluate((el) => getComputedStyle(el).userSelect)).toBe('none')
    expect(await userSelect('.hoist-title')).toBe('text')

    const row = page.locator('.block-editor-input', { hasText: 'first child row' }).first()
    await row.click()
    await page.keyboard.press('ControlOrMeta+a')
    expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('first child row')
  } finally {
    await ws.close()
  }
})
