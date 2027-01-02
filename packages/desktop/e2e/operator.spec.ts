// Looking after an instance from Settings (docs/plans/operator.md): Ana claims a scratch
// instance with the code its server printed, Settings gains the Instance page, and what she
// changes there holds for the next person at once, with no restart. Every name is invented.

import { expect, test } from '@playwright/test'
import { present } from '@aleph/shared'
import { startScratchInstance, type ScratchInstance } from '../test-support/scratch-instance.js'
import { elementInk } from './ink.js'
import {
  READING_LIST,
  WITHIN,
  buttonOf,
  choose,
  confirmInstance,
  dialogOf,
  envFor,
  refusalOf,
  setUpIdentity,
  titleOf,
  toNotebook,
  toastOf,
} from './publishing.js'
import { launchWith, type Workspace } from './workspace.js'

let instance: ScratchInstance

test.beforeAll(async () => {
  instance = await startScratchInstance({ registration: 'listed' })
})
test.afterAll(async () => {
  await instance.stop()
})

const mode = process.platform === 'darwin' ? 'Meta' : 'Control'

/** Settings, at the page named. */
async function settingsAt(ws: Workspace, name: string): Promise<void> {
  const pane = ws.page.getByRole('dialog', { name: 'Settings' })
  if (!(await pane.isVisible())) await ws.page.keyboard.press(`${mode}+,`)
  await pane.getByRole('button', { name, exact: true }).click()
}

test('claims an instance and opens it to anyone, with no restart', async () => {
  const ws = await launchWith(READING_LIST, { env: envFor(instance) })
  const { page } = ws
  try {
    await toNotebook(page)
    await choose(page, 'Publish…')
    await setUpIdentity(page)
    await confirmInstance(page, instance.domain)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(dialogOf(page)).toHaveCount(0)

    await settingsAt(ws, 'Sharing')
    const rail = page.getByRole('navigation', { name: 'Settings sections' })
    await expect(rail.getByRole('button', { name: 'Instance' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Claim an instance…' }).click()
    await expect(titleOf(page)).toHaveText('Claim your instance')
    await dialogOf(page).getByRole('textbox', { name: 'Instance' }).fill(instance.domain)
    await dialogOf(page).getByRole('textbox', { name: 'Code' }).fill('0'.repeat(32))
    await buttonOf(page, 'Claim instance').click()
    await expect(refusalOf(page)).toContainText('copy the latest from the log', { timeout: WITHIN })
    const code = /[0-9a-f]{32}/.exec(instance.order('claim-code'))?.[0] ?? ''
    await dialogOf(page).getByRole('textbox', { name: 'Code' }).fill(code)
    await buttonOf(page, 'Claim instance').click()
    await expect(toastOf(page)).toContainText(`You now look after ${instance.domain}`, { timeout: WITHIN })

    await settingsAt(ws, 'Instance')
    const handles = page.getByRole('region', { name: 'Handles' })
    await expect(handles.getByText('Your key')).toBeVisible({ timeout: WITHIN })
    await handles.getByRole('textbox', { name: 'Add a person' }).fill('b2'.repeat(32))
    await handles.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(handles.getByText('b2b2 b2b2 b2b2 b2b2')).toBeVisible({ timeout: WITHIN })
    expect(instance.order('rules')).toContain('keys listed for handles: 2')

    // The trash icon stands on its row's centre line, and Add on its field's, in both themes.
    for (const theme of ['light', 'dark']) {
      await page.evaluate((to) => {
        document.documentElement.dataset['theme'] = to
      }, theme)
      await page.screenshot({ path: test.info().outputPath(`instance-${theme}.png`) })
      const row = handles.locator('.settings-item').filter({ hasText: 'b2b2 b2b2' })
      const icon = await elementInk(page, row.getByRole('button').locator('svg'))
      const text = present(await row.locator('.settings-item-text').boundingBox())
      expect(Math.abs((icon.top + icon.bottom) / 2 - (text.y + text.height / 2))).toBeLessThan(0.75)
      const field = present(await handles.getByRole('textbox', { name: 'Add a person' }).boundingBox())
      const add = present(await handles.getByRole('button', { name: 'Add', exact: true }).boundingBox())
      expect(Math.abs(field.y + field.height / 2 - (add.y + add.height / 2))).toBeLessThan(0.75)
    }

    await handles.getByRole('radio', { name: 'Anyone' }).click()
    await expect(handles.getByRole('textbox', { name: 'Add a person' })).toBeHidden({ timeout: WITHIN })
    const told = (await (await fetch(`${instance.origin}/v1/instance`)).json()) as { registration: string }
    expect(told.registration).toBe('open')
  } finally {
    await ws.close()
  }
})
