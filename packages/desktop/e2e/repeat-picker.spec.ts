// DT4 (docs/plans/datetime.md): a repeat set in Aleph. A task's Date value
// offers "+ Repeat" in its picker, every N days, weeks, months or years,
// written into the stamp as Emacs keeps it; an icon beside the pill says so,
// the words in its tooltip; a tick moves the date on (DT3) and the repeat
// stays; one undo each. A value that isn't a task's offers none, and its
// words say a repeat needs a task. A `++` set in Emacs shows as it is and
// survives a new pick.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'
import { writtenValues } from '../test-support/org-text.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const MEETING = 'rp000000-0000-4000-a000-000000000001'
const NOTE = 'rp000000-0000-4000-a000-000000000002'
const GYM = 'rp000000-0000-4000-a000-000000000003'
const WHEN = 'rp000000-0000-4000-a000-000000000010'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** TODO Meeting
${drawer(MEETING, ':when: <2026-09-24 Thu>\n')}*** Note
${drawer(NOTE, ':when: <2026-09-25 Fri>\n')}*** TODO Gym
${drawer(GYM, ':when: <2026-09-26 Sat ++1w>\n')}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** when
${drawer(WHEN, ':TYPE: date\n:MULTI: false\n')}`

const org = (ws: Workspace) => workspaceText(ws.dir)
/** A block's Date value, its stamp: its Properties outline's (docs/plans/fields-as-rows.md), or its drawer's in a file not saved since. */
const whenOf = (ws: Workspace, id: string) => {
  const text = org(ws)
  const outlined = writtenValues(text, id).find(v => v.property === 'when')
  if (outlined !== undefined) return outlined.title
  const at = text.indexOf(`:ID: ${id}`)
  return /:when: (.*)\n/.exec(text.slice(at, text.indexOf(':END:', at)))?.[1] ?? ''
}

/** The row's Date value, its Properties opened. */
async function valueOf(page: Page, title: string) {
  const item = page.locator('.outline-item', { has: page.locator(':scope > .outline-item-row .block-editor-input', { hasText: new RegExp(`^${title}$`) }) }).first()
  const value = item.locator('.outline-item-row[data-property-value-id]').first()
  if (!(await value.isVisible())) await item.locator('.outline-item-bullet').first().click()
  await expect(value).toBeVisible()
  return value
}

async function openPicker(page: Page, title: string) {
  const value = await valueOf(page, title)
  await value.locator('.date-property-trigger').first().click()
  const picker = page.locator('.calendar-date-picker')
  await expect(picker).toBeVisible()
  return { value, picker }
}

test("a task's Date value repeats every 2 weeks: the stamp, the icon, a tick, and undo", async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    const { value, picker } = await openPicker(page, 'Meeting')
    await picker.getByRole('button', { name: '+ Repeat' }).click()
    const count = picker.getByLabel('Repeat every')
    await expect(count).toHaveValue('1')
    await expect(picker.getByLabel('Repeat unit')).toHaveValue('w')
    await count.fill('2')
    await picker.getByRole('button', { name: 'Done' }).click()
    await expect.poll(() => whenOf(ws, MEETING)).toBe('<2026-09-24 Thu +2w>')
    const icon = value.locator('.date-property-repeat')
    await expect(icon).toHaveAttribute('title', 'Every 2 weeks (+2w)')

    // A tick moves it on, and the repeat stays (DT3).
    await page.locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: /^Meeting$/ }) }).first().locator('.task-checkbox').click()
    await expect.poll(() => whenOf(ws, MEETING)).toBe('<2026-10-08 Thu +2w>')
    await expect(icon).toBeVisible()

    // One undo each: the tick, then the repeat.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => whenOf(ws, MEETING)).toBe('<2026-09-24 Thu +2w>')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => whenOf(ws, MEETING)).toBe('<2026-09-24 Thu>')
    await expect(icon).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('words fill the Repeat row; a value that is no task offers none, and its words say so', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    let { picker } = await openPicker(page, 'Meeting')
    await picker.getByLabel('Type a date').fill('every week')
    await expect(picker.locator('.date-value-picker-guess')).toContainText('· every week')
    await expect(picker.getByLabel('Repeat every')).toHaveValue('1')
    await page.keyboard.press('Enter')
    await expect.poll(() => whenOf(ws, MEETING)).toMatch(/^<\d{4}-\d{2}-\d{2} \w{3} \+1w>$/)

    ;({ picker } = await openPicker(page, 'Note'))
    await expect(picker.getByRole('button', { name: '+ Repeat' })).toHaveCount(0)
    await picker.getByLabel('Type a date').fill('tomorrow every 2 weeks')
    await expect(picker.locator('.date-value-picker-guess')).toContainText('every 2 weeks: tasks only')
    await page.keyboard.press('Enter')
    await expect.poll(() => whenOf(ws, NOTE)).toMatch(/^<\d{4}-\d{2}-\d{2} \w{3}>$/)

    // Given its checkbox, the row is a task, and its value offers a repeat.
    await page.locator('.block-editor-input', { hasText: /^Note$/ }).first().click()
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(page.locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: /^Note$/ }) }).first().locator('.task-checkbox')).toBeVisible()
    ;({ picker } = await openPicker(page, 'Note'))
    await expect(picker.getByRole('button', { name: '+ Repeat' })).toBeVisible()
  } finally {
    await ws.close()
  }
})

test('a ++ repeat set in Emacs shows as it is and survives a new pick', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    const { value, picker } = await openPicker(page, 'Gym')
    await expect(value.locator('.date-property-repeat')).toHaveAttribute('title', 'Every week, skipping missed ones (++1w)')
    await expect(picker.locator('.date-value-picker-repeat')).toContainText('++1w')
    await expect(picker.getByLabel('Repeat every')).toHaveCount(0)
    await picker.locator('.calendar-date-picker-cell', { hasText: /^27$/ }).first().click()
    await picker.getByRole('button', { name: 'Done' }).click()
    await expect.poll(() => whenOf(ws, GYM)).toBe('<2026-09-27 Sun ++1w>')
  } finally {
    await ws.close()
  }
})
