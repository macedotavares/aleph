// The file nodes kept in the index (E106, migration v50,
// docs/plans/e105-e106-graph-send-and-file-nodes.md): a mention of a file
// node shows its chip, after a relaunch on the kept index too, and once an
// edit leaves the node no file link, the kept index shows it with none.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'
import { editorOf } from './rows.js'

const FILE = 'fk000000-0000-4000-a000-000000000001'
const TEXT = 'fk000000-0000-4000-a000-000000000002'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** [[file:assets/harbour.pdf][harbour.pdf]]
${drawer(FILE)}*** Read the [[id:${FILE}][harbour.pdf]] first
${drawer(TEXT)}`

test('a mention of a file node keeps its chip across a relaunch, and loses it when the node holds no file', async () => {
  const ws = await launchWith(SOURCE)
  try {
    await gotoSection(ws.page, 'Notebook')
    await expect(editorOf(ws.page, TEXT).locator('.file-chip')).toHaveAttribute('data-link-id', FILE)

    const page = await ws.relaunch()
    await gotoSection(page, 'Notebook')
    const chip = editorOf(page, TEXT).locator('.file-chip')
    await expect(chip).toHaveAttribute('data-link-id', FILE)
    await expect(chip).toHaveAttribute('data-file-path', 'assets/harbour.pdf')

    // The node's text made plain words: the kept list leaves it out, and the mention shows no chip.
    await editorOf(page, FILE).click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('Harbour notes')
    await page.keyboard.press('Escape')
    await expect.poll(() => workspaceText(ws.dir)).toContain('*** Harbour notes')
    const again = await ws.relaunch()
    await gotoSection(again, 'Notebook')
    await expect(editorOf(again, TEXT)).toContainText('Read the Harbour notes first')
    await expect(editorOf(again, TEXT).locator('.file-chip')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test("a mention of a file node loses its chip at once when the node's text becomes plain words, with no relaunch", async () => {
  const ws = await launchWith(SOURCE)
  try {
    await gotoSection(ws.page, 'Notebook')
    await expect(editorOf(ws.page, TEXT).locator('.file-chip')).toHaveAttribute('data-link-id', FILE)

    await editorOf(ws.page, FILE).click()
    await ws.page.keyboard.press('ControlOrMeta+a')
    await ws.page.keyboard.type('Harbour notes')
    await ws.page.keyboard.press('Escape')
    await expect.poll(() => workspaceText(ws.dir)).toContain('*** Harbour notes')
    await expect(editorOf(ws.page, TEXT).locator('.file-chip')).toHaveCount(0)
    await expect(editorOf(ws.page, TEXT)).toContainText('Read the Harbour notes first')
  } finally {
    await ws.close()
  }
})
