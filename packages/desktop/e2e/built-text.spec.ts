// A tag's Text, in the packaged app (backlog #31, docs/plans/built-text.md
// D1 and D11, stage 4).
//
// Text · Formula on a tag in use writes `:TEXT_BY: formula` and the tag's
// `=THIS` row, drawn under Text with the caret at its end, and changes no
// row; one undo takes both back. The formula edited builds each tagged row's
// text once the writing pauses: the row reads the built text at rest, and the
// file holds it as the heading with the typed text in `:TEXT:`. A press on a
// built row gives its editor the typed text, so a keystroke edits what you
// typed and the build wraps it once ("Meet: Kickoffx", never "Meet: Meet:
// Kickoffx"). Text · Typed gives the rows their typed text back and keeps the
// formula, hidden, which Formula finds again. In the tag's formula `[` lists
// the tag's fields and no node; the row's people build its text, a person
// renamed moves the heading, and the tag taken off gives the row its typed
// text back, which one undo builds again.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith, workspaceText, type Workspace } from './workspace.js'
import { textInk } from './ink.js'
import { rowWithText } from './rows.js'
import { lineEndKey } from './line-keys.js'
import { heading } from '../test-support/org-headings.js'
import { file, focusedText, id, option, settingRow } from './formula-sales.js'

const KICKOFF = id(1)
const REVIEW = id(2)
const MEETING = id(10)

const ADA = id(3)
const BEN = id(4)
const PEOPLE = id(20)

/** Kickoff with two people, its tag binding them. */
const WITH_PEOPLE =
  heading(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  heading(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  heading(3, 'Ada Brook', ADA) +
  heading(3, 'Ben Ortiz', BEN) +
  heading(3, 'Kickoff  :meeting:', KICKOFF, `:people: [[id:${ADA}][Ada Brook]]\n:people+: [[id:${BEN}][Ben Ortiz]]\n`) +
  heading(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  heading(3, 'meeting', MEETING) +
  heading(4, 'Fields', id(11), ':KIND: fields\n') +
  `***** [[ref:${PEOPLE}][people]]\n` +
  heading(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  heading(3, 'people', PEOPLE, ':TYPE: free\n:MULTI: true\n:VALUES: nodes\n')

const SOURCE =
  heading(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  heading(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  heading(3, 'Kickoff  :meeting:', KICKOFF) +
  heading(3, 'Review  :meeting:', REVIEW) +
  heading(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  heading(3, 'meeting', MEETING)

async function withSource(fn: (page: Page, ws: Workspace) => Promise<void>, source = SOURCE) {
  const ws = await launchWith(source)
  try {
    await fn(ws.page, ws)
  } finally {
    await ws.close()
  }
}

/** The tag's page, its settings under its title. */
async function openMeeting(page: Page): Promise<void> {
  await gotoSection(page, 'Tags')
  await rowWithText(page, 'meeting').locator('.outline-item-bullet').first().click()
  await expect(settingRow(page, 'Text')).toBeVisible()
}

async function pickText(page: Page, choice: 'Typed' | 'Formula'): Promise<void> {
  await settingRow(page, 'Text').locator('.settings-row-value').click()
  await page.locator('.settings-popover .settings-popover-item', { hasText: new RegExp(`^${choice}$`) }).click()
}

/** The tag's formula, under Text. */
const tagFormula = (page: Page) => page.locator('.app-main .settings-row-children .block-editor-input').first()

/** Text · Formula, the formula's text typed over `=THIS`, and the row left. */
async function giveFormula(page: Page, formula: string): Promise<void> {
  await pickText(page, 'Formula')
  await expect.poll(() => focusedText(page)).toBe('=THIS')
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type(formula)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
}

/** A row's drawer in the file, up to the next heading. */
const rowText = (ws: Workspace, of: string) => {
  const text = workspaceText(ws.dir)
  const at = text.indexOf(`:ID: ${of}`)
  const next = text.indexOf('\n*', at)
  return at < 0 ? '' : text.slice(at, next < 0 ? undefined : next)
}

test('Text · Formula writes =THIS under Text with the caret at its end, changes no row, and one undo takes both back', async () => {
  await withSource(async (page, ws) => {
    await openMeeting(page)
    await expect(settingRow(page, 'Text').locator('.settings-row-value')).toHaveText('Typed')
    await settingRow(page, 'Text').locator('.settings-row-value').click()
    await expect(page.locator('.settings-popover .settings-popover-item')).toHaveText(['Typed', 'Formula'])
    await page.locator('.settings-popover .settings-popover-item', { hasText: /^Formula$/u }).click()

    await expect.poll(() => focusedText(page)).toBe('=THIS')
    expect(await page.evaluate(() => window.getSelection()?.focusOffset)).toBe(5)
    await expect(page.locator('.settings-row-children .block-editor-input:focus')).toHaveCount(1)
    await expect(settingRow(page, 'Text').locator('.settings-row-value')).toHaveText('Formula')
    await expect.poll(() => file(ws.dir)).toContain(':TEXT_BY: formula')
    await expect.poll(() => file(ws.dir)).toMatch(/\*\*\*\* =THIS\n[^*]*:KIND: formula/u)
    // `=THIS` gives each row the text it has.
    await page.waitForTimeout(1500)
    expect(file(ws.dir)).toContain('*** Kickoff  :meeting:')
    expect(file(ws.dir)).toContain('*** Review  :meeting:')

    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => file(ws.dir)).not.toContain(':TEXT_BY: formula')
    await expect.poll(() => file(ws.dir)).not.toContain(':KIND: formula')
    await expect(settingRow(page, 'Text').locator('.settings-row-value')).toHaveText('Typed')
  })
})

test('the formula builds each row’s text once the writing pauses, and a keystroke in a built row edits its typed text', async () => {
  await withSource(async (page, ws) => {
    await openMeeting(page)
    await giveFormula(page, '="Meet: " & THIS')
    // Every row the tag builds, though the steps land while the formula's save flies.
    await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Meet: Kickoff  :meeting:')
    await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Meet: Review  :meeting:')
    expect(rowText(ws, KICKOFF)).toContain(':TEXT: Kickoff')

    // At rest the built text; the editor, out of sight, holds the typed text.
    await gotoSection(page, 'Notebook')
    const row = page.locator(`.app-main .outline-item-row[data-row-block-id="${KICKOFF}"]`).first()
    await expect(row.locator('.built-rest')).toHaveText('Meet: Kickoff')
    await row.locator('.built-rest').click()
    await expect.poll(() => focusedText(page)).toBe('Kickoff')
    await expect(row.locator('.built-rest')).toHaveCount(0)
    await page.keyboard.type('x')
    await page.keyboard.press('Escape')

    await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Meet: Kickoffx  :meeting:')
    expect(rowText(ws, KICKOFF)).toContain(':TEXT: Kickoffx')
    expect(file(ws.dir)).not.toContain('Meet: Meet:')
    await expect(row.locator('.built-rest')).toHaveText('Meet: Kickoffx')

    // A second press and keystroke: still the typed text under the caret.
    await row.locator('.built-rest').click()
    await expect.poll(() => focusedText(page)).toBe('Kickoffx')
  })
})

test('the built text at rest stands on the line the editor’s text stands on, within 0.75 px, in both themes', async () => {
  await withSource(async (page, ws) => {
    await openMeeting(page)
    await giveFormula(page, '="Meet: " & THIS')
    await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Meet: Kickoff  :meeting:')
    await gotoSection(page, 'Notebook')
    const row = page.locator(`.app-main .outline-item-row[data-row-block-id="${KICKOFF}"]`).first()
    const middle = (ink: { top: number; bottom: number }) => (ink.top + ink.bottom) / 2
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t)
      }, theme)
      await page.waitForTimeout(200)
      // The capital K of "Kickoff", at rest in the built text and in the editor under the caret.
      const rest = middle(await textInk(page, row.locator('.built-rest'), 'K'))
      await row.locator('.built-rest').click()
      await expect.poll(() => focusedText(page)).toBe('Kickoff')
      await page.waitForTimeout(100)
      const editing = middle(await textInk(page, row.locator('.block-editor-input'), 'K'))
      expect(Math.abs(rest - editing)).toBeLessThanOrEqual(0.75)
      await page.keyboard.press('Escape')
      await expect(row.locator('.built-rest')).toHaveText('Meet: Kickoff')
    }
    // And on the row's page, its title.
    await row.locator('.outline-item-bullet').first().dblclick()
    const title = page.locator('.app-main .hoist-title-rest')
    await expect(title).toHaveText('Meet: Kickoff')
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t)
      }, theme)
      await page.waitForTimeout(200)
      const rest = middle(await textInk(page, title, 'K'))
      await title.click()
      await expect.poll(() => focusedText(page)).toBe('Kickoff')
      await page.waitForTimeout(100)
      const editing = middle(await textInk(page, page.locator('.app-main .hoist-title'), 'K'))
      expect(Math.abs(rest - editing)).toBeLessThanOrEqual(0.75)
      // A title keeps the caret on Escape: the focus leaving it, as a press elsewhere takes it, brings the rest back.
      await page.locator('.app-main .hoist-title').evaluate((el) => {
        ;(el as HTMLElement).blur()
      })
      await expect(title).toHaveText('Meet: Kickoff')
    }
  })
})

test('Text · Typed gives the rows their typed text back and keeps the formula, hidden, which Formula finds again', async () => {
  await withSource(async (page, ws) => {
    await openMeeting(page)
    await giveFormula(page, '="Meet: " & THIS')
    await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Meet: Review  :meeting:')

    await pickText(page, 'Typed')
    await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Review  :meeting:')
    expect(file(ws.dir)).toContain('*** Kickoff  :meeting:')
    expect(file(ws.dir)).not.toContain(':TEXT_BY: formula')
    expect(file(ws.dir)).toContain(':KIND: formula')
    await expect(tagFormula(page)).toHaveCount(0)

    await pickText(page, 'Formula')
    await expect(tagFormula(page)).toHaveText(/Meet: /u)
    expect((file(ws.dir).match(/:KIND: formula/gu) ?? []).length).toBe(1)
  })
})

test('the formula reads the row’s fields through the picker, a rename follows, and the tag taken off gives the typed text back with one undo', async () => {
  await withSource(async (page, ws) => {
    await openMeeting(page)
    await pickText(page, 'Formula')
    await expect.poll(() => focusedText(page)).toBe('=THIS')
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('=THIS & " with " & TEXTJOIN(", "; TRUE; [')
    // `[` lists the tag's fields; THIS stands for the row's typed text.
    await expect(option(page, 'People')).toBeVisible()
    await option(page, 'People').click()
    await page.keyboard.type(')')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')

    await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Kickoff with Ada Brook, Ben Ortiz  :meeting:')
    expect(rowText(ws, KICKOFF)).toContain(':TEXT: Kickoff')
    await gotoSection(page, 'Notebook')
    const row = page.locator(`.app-main .outline-item-row[data-row-block-id="${KICKOFF}"]`).first()
    await expect(row.locator('.built-rest')).toHaveText('Kickoff with Ada Brook, Ben Ortiz')

    // A person renamed: the heading follows.
    // Ada has two places, her row and Kickoff's value: her row is a pill, which a double press edits.
    const ada = page.locator(`.app-main .outline-item-row[data-row-block-id="${ADA}"]`).first()
    await ada.locator('.clone-pill').dblclick()
    await expect(ada.locator('.block-editor-input')).toBeFocused()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.type('e')
    await page.keyboard.press('Escape')
    await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Kickoff with Ada Brooke, Ben Ortiz  :meeting:')
    await expect(row.locator('.built-rest')).toHaveText('Kickoff with Ada Brooke, Ben Ortiz')

    // The tag taken off: the typed text back as the row's, and one undo builds it again.
    const chip = row.locator('.block-tag').first()
    await chip.hover()
    await expect.poll(() => chip.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0)
    await row.getByLabel('Remove tag meeting').click({ force: true })
    await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toMatch(/^\*\*\* Kickoff\n/mu)
    expect(file(ws.dir)).not.toContain(':TEXT: Kickoff')
    await expect(row.locator('.built-rest')).toHaveCount(0)
    await expect(row.locator('.block-editor-input')).toHaveText('Kickoff')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Kickoff with Ada Brooke, Ben Ortiz  :meeting:')
    // The undo puts the caret back in the row, whose editor holds the typed text; left, the row reads the built text.
    await expect(row.locator('.block-editor-input')).toBeFocused()
    await expect.poll(() => focusedText(page)).toBe('Kickoff')
    await page.keyboard.press('Escape')
    await expect(row.locator('.built-rest')).toHaveText('Kickoff with Ada Brooke, Ben Ortiz')
  }, WITH_PEOPLE)
})
