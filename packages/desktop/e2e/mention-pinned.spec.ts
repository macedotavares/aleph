// An @-mention suggestion shows a pinned node where it lives, never at its
// pin in Favorites (TASKS.md, 2026-09-30).

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-09-30 Wed 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const PESSOAS = 'af000000-0000-4000-a000-000000000001'

// Favorites first in the file: loaded together, its placement used to win
// the tie.
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}*** [[id:${PESSOAS}][Pessoas]]
** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Pessoas
${drawer(PESSOAS, ':KIND: search\n')}*** Notas
${drawer('af000000-0000-4000-a000-000000000002')}`

test('the suggestion for a pinned search node reads Notebook, not Favorites', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.locator('.block-editor-input', { hasText: /^Notas$/ }).click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.type(' @Pesso', { delay: 40 })
    const item = page.locator('.mention-autocomplete-item', { hasText: 'Pessoas' }).first()
    await expect(item).toBeVisible()
    await expect(item).not.toContainText('Favorites')
    await expect(item).toContainText('Notebook')
  } finally {
    await ws.close()
  }
})
