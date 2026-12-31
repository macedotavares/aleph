// References' Unlinked mentions (spec §11.14): a row naming the page in
// plain text is listed, and "Link this" turns the words into a link to it.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'

const PAGE = 'um000000-0000-4000-a000-000000000001'
const ROW = 'um000000-0000-4000-a000-000000000002'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Marenor
${drawer(PAGE)}*** Reunião com a Marenor sobre a loja online
${drawer(ROW)}`

test('Link this turns a plain mention of the page into a link', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page.locator(`.outline-item-row[data-row-block-id="${PAGE}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText(['Marenor'])
    const unlinked = page.locator('.references-subsection', { hasText: 'Unlinked mentions' })
    await unlinked.locator('.disclosure-toggle, button').first().click()
    await unlinked
      .locator('.references-entry', { has: page.locator(`.outline-item-row[data-row-block-id="${ROW}"]`) })
      .locator('.references-entry-link-button', { hasText: 'Link this' })
      .click()
    await expect.poll(() => workspaceText(ws.dir)).toContain(`Reunião com a [[id:${PAGE}][Marenor]] sobre a loja online`)
  } finally {
    await ws.close()
  }
})

test('Link this that cannot link says so and changes nothing', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page.locator(`.outline-item-row[data-row-block-id="${PAGE}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText(['Marenor'])
    const unlinked = page.locator('.references-subsection', { hasText: 'Unlinked mentions' })
    await unlinked.locator('.disclosure-toggle, button').first().click()
    const row = unlinked.locator(`.outline-item-row[data-row-block-id="${ROW}"]`)
    await expect(row).toBeVisible()
    // The row's words change under the list: the main process finds none to link.
    await ws.app.evaluate(({ ipcMain }) => {
      // Electron keeps its invoke handlers in this map; wrap the one the renderer calls.
      const handlers: unknown = Reflect.get(ipcMain, '_invokeHandlers')
      const real: unknown = handlers instanceof Map ? handlers.get('aleph:invoke') : undefined
      if (typeof real !== 'function') throw new Error('no invoke handler')
      ipcMain.removeHandler('aleph:invoke')
      ipcMain.handle('aleph:invoke', (e, channel: string, args: unknown) => {
        if (channel === 'link_unlinked_mention') throw new Error('no unlinked mention found in source block')
        const out: unknown = Reflect.apply(real, undefined, [e, channel, args])
        return out
      })
    })
    await unlinked
      .locator('.references-entry', { has: page.locator(`.outline-item-row[data-row-block-id="${ROW}"]`) })
      .locator('.references-entry-link-button', { hasText: 'Link this' })
      .click()
    await expect(page.locator('.toast')).toContainText('wasn’t linked')
    expect(workspaceText(ws.dir)).not.toContain(`[[id:${PAGE}]`)
  } finally {
    await ws.close()
  }
})

// A name inside a web address is no mention (01a1fe44-a): "Link this" would
// have broken the address.
const PORTO = 'um000000-0000-4000-a000-000000000011'
const ADDRESS_ROW = 'um000000-0000-4000-a000-000000000012'
const ADDRESS_ONLY = 'um000000-0000-4000-a000-000000000013'

const PORTO_ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Porto
${drawer(PORTO)}*** see https://porto.example/guide and Porto
${drawer(ADDRESS_ROW)}*** only https://porto.example/guide
${drawer(ADDRESS_ONLY)}`

test('Link this skips a name inside a web address and leaves the address as written', async () => {
  const ws = await launchWith(PORTO_ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page.locator(`.outline-item-row[data-row-block-id="${PORTO}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText(['Porto'])
    const unlinked = page.locator('.references-subsection', { hasText: 'Unlinked mentions' })
    await unlinked.locator('.disclosure-toggle, button').first().click()
    await expect(unlinked.locator(`.outline-item-row[data-row-block-id="${ADDRESS_ONLY}"]`)).toHaveCount(0)
    const buttons = unlinked.locator('.references-entry-link-button', { hasText: 'Link this' })
    await expect(buttons).toHaveCount(1)
    await buttons.click()
    await expect
      .poll(() => workspaceText(ws.dir))
      .toContain(`see https://porto.example/guide and [[id:${PORTO}][Porto]]`)
    expect(workspaceText(ws.dir)).toContain('only https://porto.example/guide')
  } finally {
    await ws.close()
  }
})
