// A value that is already a node offers nothing new (01a1f9f8). Moving the
// caret up from a row under the value to the value's own row used to show
// "+ New "<name>"" for a frame or two: the options read started only once the
// row had focus, so the first focused render saw no choices and offered the
// typed name as new. The spec samples every animation frame after the move.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-11-21 Sat 09:00]'
const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const KICK = 'sf000000-0000-4000-a000-000000000001'
const IVO = 'sf000000-0000-4000-a000-000000000002'
const AJUDA = 'sf000000-0000-4000-a000-000000000003'
const PART = 'sf000000-0000-4000-a000-000000000010'

const SEED =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  h(3, 'Kick-Off  :reuniao:', KICK, `:participantes: [[id:${IVO}][Ian Kowalk]]\n`) +
  h(2, 'Library', '00000000-0000-0000-0000-000000000002') +
  h(3, 'Ian Kowalk  :colega:', IVO) +
  h(4, 'Ajuda Ian Kowalk', AJUDA) +
  h(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  h(3, 'reuniao', 'sf000000-0000-4000-a000-000000000030') +
  h(4, 'Fields', 'sf000000-0000-4000-a000-000000000031', ':KIND: fields\n') +
  `***** [[ref:${PART}][participantes]]\n` +
  h(3, 'colega', 'sf000000-0000-4000-a000-000000000032') +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'participantes', PART, ':TYPE: search-result\n:MULTI: true\n') +
  h(4, 'Nodes tagged colega', 'sf000000-0000-4000-a000-000000000011', ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[{"kind":"tag","op":"has-any","tags":["colega"]}]}}\n')

const valueRow = (page: Page) =>
  page.locator(`.property-field-values .outline-item-row[data-row-block-id="${IVO}"]`).first()

/** Starts a per-frame recorder of the suggestion list's "+ New" row. */
async function startRecorder(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __frames: { t: number; shown: boolean }[]; __stop: boolean }
    w.__frames = []
    w.__stop = false
    const t0 = performance.now()
    const tick = () => {
      const shown = document.querySelector('.mention-autocomplete .property-name-suggestion') !== null
      w.__frames.push({ t: performance.now() - t0, shown })
      if (!w.__stop) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}

async function stopRecorder(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as { __frames: { t: number; shown: boolean }[]; __stop: boolean }
    w.__stop = true
    return w.__frames
  })
}

async function openValue(page: Page) {
  await gotoSection(page, 'Home')
  await page
    .locator('.outline-item-row')
    .filter({ has: page.locator('.block-editor-input', { hasText: /^Kick-Off$/ }) })
    .first()
    .locator('.outline-item-bullet')
    .first()
    .click()
  await expect(valueRow(page)).toBeVisible()
  // Its child shows once the value is open.
  await valueRow(page).locator('.outline-item-bullet').first().click()
  const child = page.locator('.property-field-values .block-editor-input', { hasText: /^Ajuda Ian Kowalk$/ })
  await expect(child).toBeVisible()
  return child
}

test("the caret moving up to a value that is already a node shows no '+ New' in any frame", async () => {
  const ws = await launchWith(SEED)
  const { page } = ws
  try {
    const child = await openValue(page)
    await child.click()
    await page.keyboard.press('Home')
    await startRecorder(page)
    await page.keyboard.press('ArrowUp')
    await expect(valueRow(page).locator('.block-editor-input').first()).toBeFocused()
    await page.waitForTimeout(400)
    const frames = await stopRecorder(page)
    const shown = frames.filter(f => f.shown)
    console.log(`frames ${frames.length}, showing "+ New": ${shown.length}`)
    expect(shown).toHaveLength(0)
  } finally {
    await ws.close()
  }
})

test("a typed name that is no node yet still offers '+ New'", async () => {
  const ws = await launchWith(SEED)
  const { page } = ws
  try {
    const child = await openValue(page)
    await child.click()
    await page.keyboard.press('Home')
    await page.keyboard.press('ArrowUp')
    const editor = valueRow(page).locator('.block-editor-input').first()
    await expect(editor).toBeFocused()
    await page.keyboard.press('End')
    await page.keyboard.type(' Nova')
    await expect(page.locator('.mention-autocomplete .property-name-suggestion')).toContainText('New "Ian Kowalk Nova"')
  } finally {
    await ws.close()
  }
})
