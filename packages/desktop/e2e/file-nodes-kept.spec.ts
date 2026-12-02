// The file nodes kept in the index (E106, migration v50,
// docs/plans/e105-e106-graph-send-and-file-nodes.md): a mention of a file
// node shows its chip, after a relaunch on the kept index too, and once an
// edit leaves the node no file link, the kept index shows it with none.

import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const FILE = 'fk000000-0000-4000-a000-000000000001'
const TEXT = 'fk000000-0000-4000-a000-000000000002'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** [[file:assets/harbour.pdf][harbour.pdf]]
${drawer(FILE)}*** Read the [[id:${FILE}][harbour.pdf]] first
${drawer(TEXT)}`

const editor = (page: Page, id: string) => page.locator(`.block-editor-input[data-block-id="${id}"]`).first()

test('a mention of a file node keeps its chip across a relaunch, and loses it when the node holds no file', async () => {
  const ws = await launchWith(SOURCE)
  try {
    await gotoSection(ws.page, 'Notebook')
    await expect(editor(ws.page, TEXT).locator('.file-chip')).toHaveAttribute('data-link-id', FILE)

    const page = await ws.relaunch()
    await gotoSection(page, 'Notebook')
    const chip = editor(page, TEXT).locator('.file-chip')
    await expect(chip).toHaveAttribute('data-link-id', FILE)
    await expect(chip).toHaveAttribute('data-file-path', 'assets/harbour.pdf')

    // The node's text made plain words: the kept list leaves it out, and the mention shows no chip.
    await editor(page, FILE).click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('Harbour notes')
    await page.keyboard.press('Escape')
    await expect.poll(() => workspaceText(ws.dir)).toContain('*** Harbour notes')
    const again = await ws.relaunch()
    await gotoSection(again, 'Notebook')
    await expect(editor(again, TEXT)).toContainText('Read the Harbour notes first')
    await expect(editor(again, TEXT).locator('.file-chip')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})
