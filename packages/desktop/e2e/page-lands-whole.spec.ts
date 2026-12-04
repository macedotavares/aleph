// A page lands whole: its Properties section arrives with its outline, in the
// same frame. Filed 2026-10-06 with a recording: hoisting a node from the
// Library showed its rows for about 100 ms, then the "Properties" heading
// popped in above them and pushed them down. The children were read before
// the view flipped; the properties after.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const KICKOFF = 'pw000000-0000-4000-a000-000000000001'
const STATUS = 'pw000000-0000-4000-a000-000000000002'
const DONE = 'pw000000-0000-4000-a000-000000000003'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Kickoff Safira  :reuniao:
${drawer(KICKOFF, `:status: [[id:${DONE}][done]]\n`)}**** first child of the kickoff
**** second child of the kickoff
*** done
${drawer(DONE)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** reuniao
**** Fields
${drawer('pw000000-0000-4000-a000-000000000004', ':KIND: fields\n')}***** [[ref:${STATUS}][status]]
** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** status
${drawer(STATUS, ':TYPE: free\n:MULTI: false\n')}`

/**
 * The page after each DOM change for `ms`, read by a MutationObserver: whether
 * the hoisted Kickoff page shows its first child row, and whether it shows
 * its Properties section. Sampling animation frames missed the gap in a
 * workspace this small, where the read lands before the next frame; the
 * observer sees each update, so two updates are two samples however fast.
 */
function sampleUpdates(page: Page, ms: number): Promise<Array<{ row: boolean; properties: boolean }>> {
  return page.evaluate((duration) => new Promise((resolve) => {
    const samples: Array<{ row: boolean; properties: boolean }> = []
    const read = () => {
      const onPage = document.querySelector('.hoist-title')?.textContent?.includes('Kickoff Safira') === true
      const row = onPage && [...document.querySelectorAll('.block-editor-input')]
        .some((el) => el.textContent === 'first child of the kickoff')
      samples.push({ row, properties: document.querySelector('.block-properties-item') !== null })
    }
    const observer = new MutationObserver(read)
    observer.observe(document.body, { childList: true, subtree: true })
    setTimeout(() => { observer.disconnect(); resolve(samples) }, duration)
  }), ms)
}

const rowsWithoutProperties = (samples: Array<{ row: boolean; properties: boolean }>) =>
  samples.filter((f) => f.row && !f.properties).length

test('a node hoisted from the Library lands with its Properties section', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Library')
    const sampling = sampleUpdates(page, 800)
    await page.locator(`.outline-item-row[data-row-block-id="${KICKOFF}"] .outline-item-bullet`).first().dblclick()
    const samples = await sampling
    expect(samples.some((f) => f.row && f.properties)).toBe(true)
    expect(rowsWithoutProperties(samples)).toBe(0)
  } finally {
    await ws.close()
  }
})

test('a node Cmd+F opens lands with its Properties section', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.keyboard.press('ControlOrMeta+f')
    await page.locator('.global-search-input').fill('Kickoff')
    const result = page.locator('.global-search-item', { hasText: 'Kickoff Safira' }).first()
    await expect(result).toBeVisible()
    const sampling = sampleUpdates(page, 800)
    await result.click()
    const samples = await sampling
    expect(samples.some((f) => f.row && f.properties)).toBe(true)
    expect(rowsWithoutProperties(samples)).toBe(0)
  } finally {
    await ws.close()
  }
})
