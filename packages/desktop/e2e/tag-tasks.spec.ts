// Tag-driven tasks, end to end (T9, docs/plans/t9-tag-driven-tasks.md).
//
// The roadmap's verification: `#task` with `status` options Todo, Doing and
// Done is made task-making on its page; a tagged block gets a box; a tick
// sets `status` to Done, in the file too; an untick sets Todo; undo puts
// Done back. Picking Done in the field ticks the box. Taking one block's box
// off keeps its tag, across a reopen. A status that is none of the options
// goes to the Trash with a tick, and stays when the keyword is changed in the
// file (backlog #1858 and #2089).

import { readFileSync, writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { fileHolding, gotoSection, launchWith, openFieldFromTray, type Workspace, workspaceText } from './workspace.js'
import type { Page } from 'playwright'
import { propertyTexts, writtenValues } from '../test-support/org-text.js'
import { drawer } from '../test-support/org-headings.js'

const DOCS = 'ed000000-0000-4000-a000-000000000001'
const TASK = 'ed000000-0000-4000-a000-0000000000a1'
const STATUS = 'ed000000-0000-4000-a000-0000000000b1'
const TODO = 'ed000000-0000-4000-a000-0000000000c1'
const DOING = 'ed000000-0000-4000-a000-0000000000c2'
const DONE = 'ed000000-0000-4000-a000-0000000000c3'
const WAITING = 'ed000000-0000-4000-a000-0000000000e1'

/** `typed`: the row's status holds a text that is none of its options, as an edit of the file leaves it. */
function workspace(opts: { mapped?: boolean; typed?: string } = {}): string {
  const properties =
    opts.typed === undefined
      ? ''
      : `**** Properties\n:PROPERTIES:\n:KIND: properties\n:END:\n***** [[id:${STATUS}][status]]\n****** ${opts.typed}\n${drawer(WAITING)}`
  const taskKeys = opts.mapped
    ? `:TASK: on\n:TASK_FIELD: [[id:${STATUS}][status]]\n:TASK_DONE: [[id:${DONE}][Done]]\n:TASK_TODO: [[id:${TODO}][Todo]]\n`
    : ''
  return `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** ${opts.mapped ? 'TODO ' : ''}Write docs  :task:
${drawer(DOCS)}${properties}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** task
${drawer(TASK, `:COLOR: teal\n${taskKeys}`)}**** Fields
${drawer('ed000000-0000-4000-a000-0000000000d1', ':KIND: fields\n')}***** [[ref:${STATUS}][status]]
** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** status
${drawer(STATUS, ':TYPE: free\n:MULTI: false\n:VALUES: fixed\n')}**** Options
${drawer('ed000000-0000-4000-a000-0000000000d2', ':KIND: options\n')}***** Todo
${drawer(TODO)}***** Doing
${drawer(DOING)}***** Done
${drawer(DONE)}`
}

const org = (ws: Workspace) => workspaceText(ws.dir)

function row(page: Page, blockId: string) {
  return page
    .locator('.outline-item-row')
    .filter({ has: page.locator(`.block-editor-input[data-block-id="${blockId}"]`) })
    .first()
}

const setting = (page: Page, label: string) =>
  page.locator('.settings-row').filter({ has: page.locator('.settings-row-label', { hasText: new RegExp(`^${label}$`) }) }).first()

async function pick(page: Page, label: string, choice: string) {
  await setting(page, label).locator('.settings-row-value').click()
  // A short list opens as a menu, one that grows with the workspace as the
  // searchable picker (Checkbox sets, Done, Not done).
  await page
    .locator('.settings-popover .settings-popover-item, .picker-popover .picker-item', { hasText: new RegExp(`^${choice}$`) })
    .click()
}

const statusRow = (page: Page) =>
  page
    .locator('.property-table-row')
    .filter({ has: page.locator('.property-table-key .clone-pill', { hasText: /^status$/ }) })
    .first()

const statusPill = (page: Page) => statusRow(page).locator('.property-field-values .clone-pill')

async function openDocs(page: Page) {
  await gotoSection(page, 'Notebook')
  await row(page, DOCS).locator('.outline-item-bullet').first().click()
  await page.waitForTimeout(500)
}

test('a tag made task-making gives its blocks a box that sets status, in the file too, and undo puts it back', async () => {
  const ws = await launchWith(workspace())
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await expect(row(page, DOCS).locator('.task-checkbox')).toHaveCount(0)

    await row(page, DOCS).locator('.block-tag', { hasText: 'task' }).click()
    await expect(page.locator('.hoist-title')).toHaveText(['task'])
    await expect(setting(page, 'Task').locator('.settings-row-value')).toHaveText('Off')
    await pick(page, 'Task', 'On')
    await pick(page, 'Checkbox sets', 'status')
    await expect(setting(page, 'Done').locator('.settings-row-value')).toHaveText('Done')
    await expect(setting(page, 'Not done').locator('.settings-row-value')).toHaveText('Todo')
    // The two values are written as they resolve now, so an option added
    // later can't move them (TASKS.md, 2026-10-09).
    await expect
      .poll(() => org(ws))
      .toContain(`:TASK: on\n:TASK_FIELD: [[id:${STATUS}][status]]\n:TASK_DONE: [[id:${DONE}][Done]]\n:TASK_TODO: [[id:${TODO}][Todo]]\n`)

    await openDocs(page)
    const box = row(page, DOCS).locator('.task-checkbox')
    await expect(box).toBeVisible()
    await box.click()
    await expect(box).toHaveClass(/is-done/)
    await expect(statusPill(page)).toHaveText('Done')
    await expect.poll(() => org(ws)).toMatch(/\*\*\* DONE Write docs\s+:task:/)
    await expect.poll(() => propertyTexts(org(ws), 'status')).toContain(`[[id:${DONE}][Done]]`)

    await box.click()
    await expect(box).not.toHaveClass(/is-done/)
    await expect(statusPill(page)).toHaveText('Todo')
    await expect.poll(() => propertyTexts(org(ws), 'status')).toContain(`[[id:${TODO}][Todo]]`)

    await page.keyboard.press('ControlOrMeta+z')
    await expect(box).toHaveClass(/is-done/)
    await expect(statusPill(page)).toHaveText('Done')
  } finally {
    await ws.close()
  }
})

test('picking Done in the field ticks the box', async () => {
  const ws = await launchWith(workspace({ mapped: true }))
  try {
    const { page } = ws
    await openDocs(page)
    const box = row(page, DOCS).locator('.task-checkbox')
    await expect(box).not.toHaveClass(/is-done/)
    await openFieldFromTray(page, 'Status')
    await statusRow(page).locator('.outline-item-add-row').first().click()
    await page.waitForTimeout(400)
    await page.keyboard.type('don')
    await page.keyboard.press('Enter')
    await expect(statusPill(page)).toHaveText('Done')
    await expect(box).toHaveClass(/is-done/)
    await expect.poll(() => org(ws)).toMatch(/\*\*\* DONE Write docs\s+:task:/)
  } finally {
    await ws.close()
  }
})

test('taking one block\'s box off keeps its tag, across a reopen', async () => {
  const ws = await launchWith(workspace({ mapped: true }))
  try {
    let page = ws.page
    await gotoSection(page, 'Notebook')
    await row(page, DOCS).click({ button: 'right' })
    await page.locator('.block-context-menu-label', { hasText: 'Remove checkbox' }).click()
    await expect(row(page, DOCS).locator('.task-checkbox')).toHaveCount(0)
    await expect(row(page, DOCS).locator('.block-tag', { hasText: 'task' })).toBeVisible()
    await expect.poll(() => org(ws)).toMatch(/\*\*\* Write docs\s+:task:/)

    page = await ws.reopen()
    await gotoSection(page, 'Notebook')
    await expect(row(page, DOCS).locator('.block-tag', { hasText: 'task' })).toBeVisible()
    await expect(row(page, DOCS).locator('.task-checkbox')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

const TYPED = 'Waiting on the bank'
const statusValues = (page: Page) => statusRow(page).locator('.property-field-values')
/** The row's fields on screen: a launch can find it open or shut. */
async function showStatus(page: Page) {
  await gotoSection(page, 'Notebook')
  await expect(row(page, DOCS)).toBeVisible()
  await page.waitForTimeout(500)
  if ((await statusRow(page).count()) === 0) await row(page, DOCS).locator('.outline-item-bullet').first().click()
  await expect(statusRow(page)).toBeVisible()
}
const statusTitles = (ws: Workspace) => writtenValues(org(ws), DOCS).map((v) => v.title)

test('a tick sends a status that is none of the options to the Trash, with the field it was in, and undo brings it back', async () => {
  const ws = await launchWith(workspace({ mapped: true, typed: TYPED }))
  try {
    let page = ws.page
    const entry = (p: Page) => p.locator('.trash-entry').filter({ has: p.locator('.block-editor-input', { hasText: TYPED }) })
    await showStatus(page)
    await expect(statusValues(page)).toContainText(TYPED)

    await row(page, DOCS).locator('.task-checkbox').click()
    await expect(row(page, DOCS).locator('.task-checkbox')).toHaveClass(/is-done/)
    await expect(statusPill(page)).toHaveText('Done')
    await expect.poll(() => statusTitles(ws)).toEqual([`[[id:${DONE}][Done]]`])

    await gotoSection(page, 'Trash')
    await expect(entry(page)).toHaveCount(1)
    const crumbs = entry(page).locator('.trash-entry-line .crumb')
    await expect(crumbs.last()).toHaveText('status')
    await expect(crumbs.filter({ hasText: 'Write docs' })).toHaveCount(1)

    await page.keyboard.press('ControlOrMeta+z')
    await expect(page.locator('.trash-entry')).toHaveCount(0)
    await expect.poll(() => statusTitles(ws)).toEqual([TYPED])
    await expect.poll(() => org(ws)).toMatch(/\*\*\* TODO Write docs\s+:task:/)

    page = await ws.relaunch()
    await showStatus(page)
    await expect(row(page, DOCS).locator('.task-checkbox')).not.toHaveClass(/is-done/)
    await expect(statusValues(page)).toContainText(TYPED)
    await gotoSection(page, 'Trash')
    await expect(page.locator('.trash-empty')).toBeVisible()
  } finally {
    await ws.close()
  }
})

test('a task made DONE in the file keeps a status that is none of the options, and stays done', async () => {
  const ws = await launchWith(workspace({ mapped: true, typed: TYPED }))
  try {
    let page = ws.page
    const holds = async (p: Page) => {
      await expect(row(p, DOCS).locator('.task-checkbox')).toHaveClass(/is-done/)
      await expect(statusValues(p)).toContainText(TYPED)
      await expect(statusValues(p)).not.toContainText('Done')
    }
    await showStatus(page)
    await expect(row(page, DOCS).locator('.task-checkbox')).not.toHaveClass(/is-done/)
    await expect(statusValues(page)).toContainText(TYPED)

    const file = fileHolding(ws.dir, DOCS)
    const text = readFileSync(file, 'utf8')
    const edited = text.replace(/^(\*+) TODO Write docs/mu, '$1 DONE Write docs')
    expect(edited).not.toBe(text)
    writeFileSync(file, edited)
    await holds(page)

    // With the index kept, and with it built again from the files.
    page = await ws.relaunch()
    await showStatus(page)
    await holds(page)
    page = await ws.reopen()
    await showStatus(page)
    await holds(page)
    expect(statusTitles(ws)).toEqual([TYPED])
    expect(org(ws)).toMatch(/\*\*\* DONE Write docs\s+:task:/)
    await gotoSection(page, 'Trash')
    await expect(page.locator('.trash-empty')).toBeVisible()
  } finally {
    await ws.close()
  }
})
