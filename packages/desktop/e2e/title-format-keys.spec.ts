// The hoisted title's format keys (docs/plans/split-outliner.md, step 1):
// Cmd+B wraps the selection and is an undo step of its own after the typing,
// Cmd+E makes code, Clear formatting from the toolbar takes both off, and on
// a tag's page each key is refused, rings the bell on the title, and leaves the
// name as it was.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG, type Workspace, workspaceText } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Garden plan
${drawer('fk000000-0000-4000-a000-000000000001')}**** Water the ferns
`

const readOrg = (ws: Workspace) => workspaceText(ws.dir)
const title = (page: Page) => page.locator('.hoist-title')
const toolbar = (page: Page) => page.locator('.floating-toolbar[aria-label="Format"]')

/** Selects the last `count` characters before the caret with the keyboard. */
async function selectBack(page: Page, count: number): Promise<void> {
  for (let i = 0; i < count; i++) await page.keyboard.press('Shift+ArrowLeft')
}

/** A drag across all of `el`'s text, the way a mouse selection brings the toolbar. */
async function dragAcross(page: Page, el: Locator): Promise<void> {
  const { a, b } = await el.evaluate((root) => {
    const range = document.createRange()
    range.selectNodeContents(root)
    const rects = range.getClientRects()
    const first = rects[0]
    const last = rects[rects.length - 1]
    if (first === undefined || last === undefined) throw new Error('no text to drag across')
    return { a: { x: first.left + 1, y: first.top + first.height / 2 }, b: { x: last.right - 1, y: last.top + last.height / 2 } }
  })
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move(b.x, b.y, { steps: 6 })
  await page.mouse.up()
}

test('in a hoisted title Cmd+B and Cmd+E style the selection, and Clear formatting takes both off', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page
      .locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: /^Garden plan$/ }) })
      .first()
      .locator('.outline-item-bullet')
      .first()
      .dblclick()
    await expect(title(page)).toHaveText('Garden plan')
    await page.waitForTimeout(400)

    // Typing at the end of the title, then bold on the last word.
    await title(page).click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.type(' for spring', { delay: 30 })
    await expect(title(page)).toHaveText('Garden plan for spring')
    await selectBack(page, 6)
    await page.keyboard.press('ControlOrMeta+b')
    await expect(title(page).locator('.em-bold')).toHaveText('spring')
    await expect.poll(() => readOrg(ws)).toContain('*** Garden plan for *spring*\n')

    // The bold is a step of its own: one undo takes it off and keeps the typing.
    await page.keyboard.press('ControlOrMeta+z')
    await expect(title(page).locator('.em-bold')).toHaveCount(0)
    await expect(title(page)).toHaveText('Garden plan for spring')
    await expect.poll(() => readOrg(ws)).toContain('*** Garden plan for spring\n')

    // Redo puts it back, then Cmd+E makes the word before it code.
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect(title(page).locator('.em-bold')).toHaveText('spring')
    await page.waitForTimeout(400)
    await title(page).click()
    await page.keyboard.press('ControlOrMeta+ArrowLeft')
    for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowRight')
    await page.keyboard.press('ControlOrMeta+e')
    await expect(title(page).locator('.inline-code')).toContainText('Garden')
    await expect.poll(() => readOrg(ws)).toContain('~Garden~')

    // Clear formatting from the toolbar over the whole title.
    await dragAcross(page, title(page))
    await expect(toolbar(page)).toBeVisible()
    await toolbar(page).locator('[data-action="text.clear"]').click()
    await expect(title(page).locator('.em-bold')).toHaveCount(0)
    await expect(title(page).locator('.inline-code')).toHaveCount(0)
    await expect(title(page)).toHaveText('Garden plan for spring')
    await expect.poll(() => readOrg(ws)).toContain('*** Garden plan for spring\n')
  } finally {
    await ws.close()
  }
})

test('on a tag’s page Cmd+B and Cmd+E are refused and leave the name as it was', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    await gotoSection(page, 'Tags')
    await page
      .locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: /^task$/ }) })
      .first()
      .locator('.outline-item-bullet')
      .first()
      .dblclick()
    await expect(title(page)).toHaveText('task')
    await page.waitForTimeout(400)

    await title(page).click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await selectBack(page, 4)
    // The bell is a data attribute on the title's wrapper for 320 ms: count the times it is set, on the body.
    await page.evaluate(() => {
      const wrapper = document.querySelector('.hoist-title-wrapper')
      if (wrapper === null) return
      document.body.dataset.rang = '0'
      new MutationObserver((records) => {
        for (const r of records) {
          if (r.attributeName === 'data-bell' && r.target instanceof Element && r.target.hasAttribute('data-bell')) {
            document.body.dataset.rang = String(Number(document.body.dataset.rang) + 1)
          }
        }
      }).observe(wrapper, { attributes: true })
    })
    for (const key of ['ControlOrMeta+b', 'ControlOrMeta+e']) {
      await page.keyboard.press(key)
      await page.waitForTimeout(500)
      const rang = Number(await page.evaluate(() => document.body.dataset.rang))
      expect(rang, `${key} rings the bell`).toBeGreaterThan(0)
      await page.evaluate(() => {
        document.body.dataset.rang = '0'
      })
      await expect(title(page)).toHaveText('task')
      await expect(title(page).locator('.em, .inline-code')).toHaveCount(0)
      expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('task')
    }
    await page.waitForTimeout(800)
    expect(readOrg(ws)).not.toMatch(/\*{2,} (\*task\*|~task~)/)
    expect(readOrg(ws)).toMatch(/\*{2,} task\n/)
  } finally {
    await ws.close()
  }
})
