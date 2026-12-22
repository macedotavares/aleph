// A tag's Text and the rows it builds, in the packaged app (backlog #31,
// docs/plans/built-text.md D1, D6, D8 and D11, stages 4 and 5).
//
// Text · Formula on a tag in use writes `:TEXT_BY: formula` and the tag's
// `=THIS` row, drawn under Text with the caret at its end, and changes no
// row; one undo takes both back. The formula edited builds each tagged row's
// text once the writing pauses, and the file holds it as the heading with the
// typed text in `:TEXT:`. The row's editor holds the typed text, and the rest
// of the built text is drawn beside it, outside it: the row's text at rest,
// muted while the caret is in the row, on the editor's line. A press on a
// part puts the caret at the typed text's nearer end; a keystroke edits what
// you typed, which the build wraps once ("Meet: Kickoffx", never "Meet: Meet:
// Kickoffx"). A formula that never shows the typed text reads as its built
// text, read only, and a press opens the row's fields; one that shows it
// twice reads its built text at rest and the typed text alone while edited.
// A failed build keeps the row's text with the error's token after it. Of
// two tags with formulas the first builds the row, and the other's chip says
// so. A heading edited outside Aleph stops the building, and the row's menu
// builds it again, as one undo step.

import { expect, test, type Locator } from '@playwright/test'
import type { Page } from 'playwright'
import { readFileSync, writeFileSync } from 'node:fs'
import { formatOrgLink } from '@aleph/shared'
import { fileHolding, gotoSection, launchWith, workspaceText, type Workspace } from './workspace.js'
import { textInk } from './ink.js'
import { rowOf, rowWithText } from './rows.js'
import { lineEndKey } from './line-keys.js'
import { heading } from '../test-support/org-headings.js'
import { file, focusedText, id, option, settingRow } from './formula-sales.js'

const KICKOFF = id(1)
const REVIEW = id(2)
const MEETING = id(10)
const STANDUP = id(12)

const ADA = id(3)
const BEN = id(4)
const PEOPLE = id(20)
const WHEN = id(21)

const ROOT = heading(1, 'Root', '00000000-0000-0000-0000-000000000001')
const HOME = heading(2, 'Home', '00000000-0000-0000-0000-000000000008')
const TAGS = heading(2, 'Tags', '00000000-0000-0000-0000-000000000004')
const PROPERTIES =
  heading(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  heading(3, 'people', PEOPLE, ':TYPE: free\n:MULTI: true\n:VALUES: nodes\n') +
  heading(3, 'when', WHEN, ':TYPE: date\n:MULTI: false\n')
const PEOPLE_VALUES = `:people: [[id:${ADA}][Ada Brook]]\n:people+: [[id:${BEN}][Ben Ortiz]]\n`
/** The tag's fields: people, and a date. */
const MEETING_FIELDS = heading(4, 'Fields', id(11), ':KIND: fields\n') + `***** [[ref:${PEOPLE}][people]]\n` + `***** [[ref:${WHEN}][when]]\n`

/** Kickoff with two people, its tag binding them. */
const WITH_PEOPLE =
  ROOT +
  HOME +
  heading(3, 'Ada Brook', ADA) +
  heading(3, 'Ben Ortiz', BEN) +
  heading(3, 'Kickoff  :meeting:', KICKOFF, PEOPLE_VALUES) +
  TAGS +
  heading(3, 'meeting', MEETING) +
  MEETING_FIELDS +
  PROPERTIES

const SOURCE = ROOT + HOME + heading(3, 'Kickoff  :meeting:', KICKOFF) + heading(3, 'Review  :meeting:', REVIEW) + TAGS + heading(3, 'meeting', MEETING)

/** A field read in the file's form, as the picker writes it. */
const own = (def: string, name: string) => `[@${formatOrgLink(def, name)}]`

/** The plan's example (D3): the typed text, the people, the date, each joined with its own separator. */
const EXAMPLE = `=TEXTJOIN(" — "; TRUE; THIS; TEXTJOIN(" · "; TRUE; TEXTJOIN(", "; TRUE; ${own(PEOPLE, 'people')}); TEXT(${own(WHEN, 'when')}; "d mmm")))`

/**
 * Kickoff with two people and a date, #meeting's Text set to Formula with
 * `formula` under it, as Text · Formula leaves a tag. `rows`, when given,
 * are Home's rows in Kickoff's place, and `more` follows the tag.
 */
const built = (formula: string, { rows, more = '' }: { rows?: string; more?: string } = {}) =>
  ROOT +
  HOME +
  heading(3, 'Ada Brook', ADA) +
  heading(3, 'Ben Ortiz', BEN) +
  (rows ?? heading(3, 'Kickoff  :meeting:', KICKOFF, `${PEOPLE_VALUES}:when: <2026-10-16 Fri>\n`)) +
  TAGS +
  heading(3, 'meeting', MEETING, ':TEXT_BY: formula\n') +
  MEETING_FIELDS +
  heading(4, formula, id(13), ':KIND: formula\n') +
  more +
  PROPERTIES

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

/** The row in the main pane. */
const mainRow = (page: Page, of: string) => page.locator(`.app-main .outline-item-row[data-row-block-id="${of}"]`).first()

/**
 * The text a row shows, its tags left out: its built text at rest where it
 * stands in the editor's place, else the parts beside its editor and the
 * editor's text, in order.
 */
const shown = (row: Locator) =>
  row
    .locator('.block-title-cell')
    .first()
    .evaluate((cell) => {
      const rest = cell.querySelector(':scope > [data-built-rest]')
      if (rest !== null) return rest.textContent
      return [...cell.querySelectorAll(':scope > [data-built-part], :scope > .block-editor-input')].map((el) => el.textContent).join('')
    })

/** A part of a row's built text beside its editor. */
const part = (within: Locator, side: 'before' | 'after') => within.locator(`[data-built-part="${side}"]`).first()

/** The colour `--ink-muted` resolves to, read where the row is. */
const mutedInk = (row: Locator) =>
  row.evaluate((el) => {
    const probe = document.createElement('span')
    probe.style.color = 'var(--ink-muted)'
    el.append(probe)
    const color = getComputedStyle(probe).color
    probe.remove()
    return color
  })

const colorOf = (el: Locator) => el.evaluate((e) => getComputedStyle(e).color)

const middle = (ink: { top: number; bottom: number }) => (ink.top + ink.bottom) / 2

/** Where the caret stands in the focused editor's text, in characters. */
const caretAt = (page: Page) =>
  page.evaluate(() => {
    const sel = window.getSelection()
    const node = sel?.focusNode
    const editor = document.activeElement
    if (sel === null || node === null || node === undefined || editor === null) return -1
    const range = document.createRange()
    range.selectNodeContents(editor)
    range.setEnd(node, sel.focusOffset)
    return range.toString().length
  })

async function setTheme(page: Page, theme: 'light' | 'dark'): Promise<void> {
  await page.evaluate((t) => {
    document.documentElement.setAttribute('data-theme', t)
  }, theme)
  await page.waitForTimeout(200)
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

test('the formula builds each row’s text once the writing pauses; the parts stand beside the typed text, and a keystroke edits what you typed', async () => {
  await withSource(async (page, ws) => {
    await openMeeting(page)
    await giveFormula(page, '="Meet: " & THIS')
    // Every row the tag builds, though the steps land while the formula's save flies.
    await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Meet: Kickoff  :meeting:')
    await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Meet: Review  :meeting:')
    expect(rowText(ws, KICKOFF)).toContain(':TEXT: Kickoff')

    // The editor holds the typed text, the part before it drawn beside it.
    await gotoSection(page, 'Notebook')
    const row = mainRow(page, KICKOFF)
    await expect(part(row, 'before')).toHaveText('Meet: ')
    await expect(row.locator('.block-editor-input')).toHaveText('Kickoff')
    await expect.poll(() => shown(row)).toBe('Meet: Kickoff')
    await expect(row.locator('[data-built-rest]')).toHaveCount(0)

    // A press on the part puts the caret at the typed text's start; the keys edit the typed text.
    await part(row, 'before').click()
    await expect.poll(() => focusedText(page)).toBe('Kickoff')
    expect(await caretAt(page)).toBe(0)
    await page.keyboard.press(lineEndKey)
    await page.keyboard.type('x')
    await page.keyboard.press('Escape')

    await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Meet: Kickoffx  :meeting:')
    expect(rowText(ws, KICKOFF)).toContain(':TEXT: Kickoffx')
    expect(file(ws.dir)).not.toContain('Meet: Meet:')
    await expect.poll(() => shown(row)).toBe('Meet: Kickoffx')

    // A press in the typed text lands where it is pressed, as in any row.
    await row.locator('.block-editor-input').click()
    await expect.poll(() => focusedText(page)).toBe('Kickoffx')
    await expect.poll(() => shown(row)).toBe('Meet: Kickoffx')
  })
})

test('the parts stand on the editor’s line within 0.75 px, in the row’s ink at rest and muted while edited, on a row and a page’s title, in both themes', async () => {
  await withSource(async (page, ws) => {
    await openMeeting(page)
    await giveFormula(page, '="Meet: " & THIS')
    await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Meet: Kickoff  :meeting:')
    await gotoSection(page, 'Notebook')
    const row = mainRow(page, KICKOFF)
    const editor = row.locator('.block-editor-input')
    for (const theme of ['light', 'dark'] as const) {
      await setTheme(page, theme)
      // At rest: the capitals M of the part and K of the typed text on one line, in one ink.
      expect(Math.abs(middle(await textInk(page, part(row, 'before'), 'M')) - middle(await textInk(page, editor, 'K')))).toBeLessThanOrEqual(0.75)
      expect(await colorOf(part(row, 'before'))).toBe(await colorOf(editor))
      // Edited: the part muted, in the frame the caret arrives, on the same line.
      await editor.click()
      await expect.poll(() => focusedText(page)).toBe('Kickoff')
      expect(await colorOf(part(row, 'before'))).toBe(await mutedInk(row))
      await page.waitForTimeout(100)
      expect(Math.abs(middle(await textInk(page, part(row, 'before'), 'M')) - middle(await textInk(page, editor, 'K')))).toBeLessThanOrEqual(0.75)
      await page.keyboard.press('Escape')
    }
    // And on the row's page, its title.
    await row.locator('.outline-item-bullet').first().dblclick()
    const run = page.locator('.app-main .hoist-title-run')
    const title = page.locator('.app-main .hoist-title')
    await expect(part(run, 'before')).toHaveText('Meet: ')
    await expect(title).toHaveText('Kickoff')
    for (const theme of ['light', 'dark'] as const) {
      await setTheme(page, theme)
      expect(Math.abs(middle(await textInk(page, part(run, 'before'), 'M')) - middle(await textInk(page, title, 'K')))).toBeLessThanOrEqual(0.75)
      await title.click()
      await expect.poll(() => focusedText(page)).toBe('Kickoff')
      expect(await colorOf(part(run, 'before'))).toBe(await mutedInk(run))
      expect(Math.abs(middle(await textInk(page, part(run, 'before'), 'M')) - middle(await textInk(page, title, 'K')))).toBeLessThanOrEqual(0.75)
      await title.evaluate((el) => {
        ;(el as HTMLElement).blur()
      })
    }
  })
})

test('a formula that shows the typed text twice reads its built text at rest and the typed text alone while edited, on the editor’s line', async () => {
  await withSource(async (page, ws) => {
    await openMeeting(page)
    await giveFormula(page, '=THIS & " / " & THIS')
    await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Kickoff / Kickoff  :meeting:')
    await gotoSection(page, 'Notebook')
    const row = mainRow(page, KICKOFF)
    const rest = row.locator('[data-built-rest]')
    for (const theme of ['light', 'dark'] as const) {
      await setTheme(page, theme)
      await expect(rest).toHaveText('Kickoff / Kickoff')
      const atRest = middle(await textInk(page, rest, 'K'))
      await rest.click()
      await expect.poll(() => focusedText(page)).toBe('Kickoff')
      await expect(rest).toHaveCount(0)
      await page.waitForTimeout(100)
      expect(Math.abs(atRest - middle(await textInk(page, row.locator('.block-editor-input'), 'K')))).toBeLessThanOrEqual(0.75)
      await page.keyboard.press('Escape')
    }
  })
})

test('a row typed “Kickoff” with two people and a date reads the built text on screen and in the file, its typed text in :TEXT:', async () => {
  await withSource(async (page, ws) => {
    await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Kickoff — Ada Brook, Ben Ortiz · 16 Oct  :meeting:')
    expect(rowText(ws, KICKOFF)).toContain(':TEXT: Kickoff')
    await gotoSection(page, 'Notebook')
    const row = mainRow(page, KICKOFF)
    await expect.poll(() => shown(row)).toBe('Kickoff — Ada Brook, Ben Ortiz · 16 Oct')
    // Edited: "Kickoff" in the editor, the part after it muted on its line, in both themes.
    for (const theme of ['light', 'dark'] as const) {
      await setTheme(page, theme)
      await row.locator('.block-editor-input').click()
      await expect.poll(() => focusedText(page)).toBe('Kickoff')
      await expect(part(row, 'after')).toHaveText(' — Ada Brook, Ben Ortiz · 16 Oct')
      expect(await colorOf(part(row, 'after'))).toBe(await mutedInk(row))
      await page.waitForTimeout(100)
      const after = middle(await textInk(page, part(row, 'after'), 'A'))
      expect(Math.abs(after - middle(await textInk(page, row.locator('.block-editor-input'), 'K')))).toBeLessThanOrEqual(0.75)
      await page.keyboard.press('Escape')
    }
    // A press on the part after the typed text puts the caret at its end.
    await part(row, 'after').click()
    await expect.poll(() => focusedText(page)).toBe('Kickoff')
    expect(await caretAt(page)).toBe('Kickoff'.length)
  }, built(EXAMPLE))
})

test('Enter in a built row splits its typed text, and the row the split makes carries no tag', async () => {
  await withSource(async (page, ws) => {
    await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Kickoff — Ada Brook, Ben Ortiz · 16 Oct  :meeting:')
    await gotoSection(page, 'Notebook')
    const row = mainRow(page, KICKOFF)
    await row.locator('.block-editor-input').click()
    await expect.poll(() => focusedText(page)).toBe('Kickoff')
    await page.evaluate(() => {
      const text = (document.activeElement as HTMLElement).firstChild
      if (text !== null) window.getSelection()?.collapse(text, 4)
    })
    await page.keyboard.press('Enter')
    await expect.poll(() => focusedText(page)).toBe('off')
    await page.keyboard.press('Escape')
    await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Kick — Ada Brook, Ben Ortiz · 16 Oct  :meeting:')
    expect(file(ws.dir)).toMatch(/^\*\*\* off\n/mu)
  }, built(EXAMPLE))
})

test('a formula that never shows the typed text reads as its built text, read only, and a press opens the row’s fields', async () => {
  await withSource(
    async (page, ws) => {
      await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Ada Brook, Ben Ortiz  :meeting:')
      await gotoSection(page, 'Notebook')
      const row = mainRow(page, KICKOFF)
      const rest = row.locator('[data-built-rest]')
      await expect(rest).toHaveText('Ada Brook, Ben Ortiz')
      await expect(rest).toHaveAttribute('data-built-place', 'none')
      expect(await rest.evaluate((el) => getComputedStyle(el).cursor)).toBe('pointer')

      // A press: the row opens onto its fields, and the caret is in it, the built text muted.
      const values = page.locator('.app-main .outline-item-row[data-property-value-id]')
      await expect(values).toHaveCount(0)
      await rest.click()
      await expect(values.first()).toBeVisible()
      await expect(row.locator('.block-editor-input')).toBeFocused()
      await expect(rest).toHaveText('Ada Brook, Ben Ortiz')
      expect(await colorOf(rest)).toBe(await mutedInk(row))
      // No caret: the hidden editor's would stand inside the built text, where no key types.
      await page.waitForTimeout(100)
      expect(await page.evaluate(() => [...document.querySelectorAll('.drawn-caret')].some((c) => getComputedStyle(c).display !== 'none'))).toBe(false)

      // A key that would change the text changes nothing.
      const before = file(ws.dir)
      await page.keyboard.type('xy')
      await page.keyboard.press('Backspace')
      await page.waitForTimeout(1500)
      expect(file(ws.dir)).toBe(before)
      await expect(rest).toHaveText('Ada Brook, Ben Ortiz')

      // Enter makes a row below it, the text left whole.
      await page.keyboard.press('Enter')
      await page.keyboard.type('Notes')
      await page.keyboard.press('Escape')
      await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toMatch(/^\*\*\* Notes\n/mu)
      expect(rowText(ws, KICKOFF)).toContain(':TEXT: Kickoff')
    },
    built(`=TEXTJOIN(", "; TRUE; ${own(PEOPLE, 'people')})`),
  )
})

test('a build that fails keeps the row’s text, with the error’s token after it on its line, its words on hover', async () => {
  await withSource(
    async (page, ws) => {
      await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Size 0.5  :meeting:')
      await gotoSection(page, 'Notebook')
      const row = mainRow(page, KICKOFF)
      const rest = row.locator('[data-built-rest]')
      await expect(rest).toHaveText('Size 0.5')
      await rest.click()
      await expect.poll(() => focusedText(page)).toBe('Hi')
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.press('Backspace')
      await page.keyboard.press('Escape')
      const token = row.locator('[data-built-error]')
      await expect(token).toHaveText('#DIV/0!')
      await expect(token).toHaveAttribute('title', 'This formula divides by zero.')
      await expect(rest).toHaveText('Size 0.5')
      for (const theme of ['light', 'dark'] as const) {
        await setTheme(page, theme)
        // Fainter than the text, and on its line: the capitals S and D.
        expect(await colorOf(token)).not.toBe(await colorOf(rest))
        expect(Math.abs(middle(await textInk(page, token, 'D')) - middle(await textInk(page, rest, 'S')))).toBeLessThanOrEqual(0.75)
      }
      // Text typed again builds it, and the token goes.
      await rest.click()
      await page.keyboard.type('Four')
      await page.keyboard.press('Escape')
      await expect(rest).toHaveText('Size 0.25')
      await expect(token).toHaveCount(0)
    },
    built('="Size " & 1/LEN(THIS)', { rows: heading(3, 'Hi  :meeting:', KICKOFF) }),
  )
})

test('of two tags with formulas the first builds the row, and the other’s chip says so on hover', async () => {
  await withSource(
    async (page, ws) => {
      await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Meet: Kickoff  :meeting:standup:')
      await gotoSection(page, 'Notebook')
      const row = mainRow(page, KICKOFF)
      await expect.poll(() => shown(row)).toBe('Meet: Kickoff')
      const chip = (name: string) => row.locator('.block-tag', { has: page.locator('.block-tag-name', { hasText: new RegExp(`^${name}$`) }) })
      await expect(chip('standup')).toHaveAttribute('title', '#standup’s text isn’t built here: #meeting builds it.')
      await expect(chip('meeting')).not.toHaveAttribute('title')
      await chip('standup').hover()
      await expect(page.getByText('#standup’s text isn’t built here: #meeting builds it.')).toBeVisible()
    },
    built('="Meet: " & THIS', {
      rows: heading(3, 'Kickoff  :meeting:standup:', KICKOFF),
      more: heading(3, 'standup', STANDUP, ':TEXT_BY: formula\n') + heading(4, '="Daily: " & THIS', id(14), ':KIND: formula\n'),
    }),
  )
})

test('a heading edited outside Aleph stops the building; the row’s menu builds it again, and one undo stops it again', async () => {
  await withSource(
    async (page, ws) => {
      await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Meet: Kickoff  :meeting:')
      // Edited outside Aleph while it is closed.
      const reopened = await ws.relaunch(async () => {
        const path = fileHolding(ws.dir, KICKOFF)
        // The row's own file holds its heading at its own level.
        const text = readFileSync(path, 'utf8')
        const edited = text.replace(/^(\*+) Meet: Kickoff(\s+:meeting:)$/mu, '$1 Kickoff, moved by hand$2')
        expect(edited).not.toBe(text)
        writeFileSync(path, edited)
      })
      await gotoSection(reopened, 'Notebook')
      const row = mainRow(reopened, KICKOFF)
      await expect(row.locator('.block-editor-input')).toHaveText('Kickoff, moved by hand')
      await expect(row.locator('[data-built-part]')).toHaveCount(0)

      await row.locator('.block-editor-input').click({ button: 'right' })
      await reopened.locator('.block-context-menu-item', { hasText: 'Build text from #meeting' }).click()
      await expect.poll(() => shown(row)).toBe('Meet: Kickoff')
      await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Meet: Kickoff  :meeting:')
      expect(rowText(ws, KICKOFF)).not.toContain(':TEXT_BY: typed')

      await reopened.keyboard.press('ControlOrMeta+z')
      await expect(row.locator('.block-editor-input')).toHaveText('Kickoff, moved by hand')
      await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Kickoff, moved by hand  :meeting:')
      expect(rowText(ws, KICKOFF)).toContain(':TEXT_BY: typed')
    },
    built('="Meet: " & THIS', { rows: heading(3, 'Kickoff  :meeting:', KICKOFF) }),
  )
})

/** The faint result after the tag's formula while the caret is in it, and its error at rest, under Text. */
const tagResult = (page: Page) => page.locator('.app-main .settings-row-children .formula-result').first()
const tagError = (page: Page) => page.locator('.app-main .settings-row-children .formula-error')

test('the tag’s formula shows its text at rest, and while edited what it builds for the newest of its rows; one that reads further keeps its error (#1748)', async () => {
  await withSource(async (page) => {
    await openMeeting(page)
    await giveFormula(page, '="Meet: " & THIS')
    // At rest: its formula, in its editor, and no error, since it works.
    await expect(tagFormula(page)).toBeVisible()
    await expect(tagFormula(page)).toHaveText('="Meet: " & THIS')
    await expect(tagError(page)).toHaveCount(0)

    // Edited: what it builds for Review, the newest of the tag's rows, and again after a pause in the typing.
    await tagFormula(page).click()
    await expect(tagResult(page)).toHaveText('→ Meet: Review')
    await page.keyboard.press(lineEndKey)
    await page.keyboard.type(' & "!"')
    await expect(tagResult(page)).toHaveText('→ Meet: Review!')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(tagResult(page)).toHaveCount(0)
    await expect(tagError(page)).toHaveCount(0)

    // A formula that reads beyond the row keeps its error and words at rest.
    await tagFormula(page).click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('=THIS & COUNTA(REFS(THIS))')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(tagError(page)).toHaveText('#VALUE!')
    await expect(page.locator('.app-main .settings-row-children .formula-error-words')).toContainText('REFS(…) reads beyond it')
  })
})

test('while no row has the tag, its formula builds a stand-in for the typed text while edited (#1748)', async () => {
  await withSource(
    async (page) => {
      await gotoSection(page, 'Tags')
      await rowWithText(page, 'standup').locator('.outline-item-bullet').first().click()
      await expect(settingRow(page, 'Text')).toBeVisible()
      await pickText(page, 'Formula')
      await expect.poll(() => focusedText(page)).toBe('=THIS')
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.type('="Daily: " & THIS')
      await expect(tagResult(page)).toHaveText('→ Daily: Typed text')
    },
    SOURCE + heading(3, 'standup', STANDUP),
  )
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
    const row = mainRow(page, KICKOFF)
    await expect.poll(() => shown(row)).toBe('Kickoff with Ada Brook, Ben Ortiz')

    // A person renamed: the heading follows.
    // Ada has two places, her row and Kickoff's value: her row is a pill, which a double press edits.
    const ada = rowOf(page, ADA)
    await ada.locator('.clone-pill').dblclick()
    await expect(ada.locator('.block-editor-input')).toBeFocused()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.type('e')
    await page.keyboard.press('Escape')
    await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Kickoff with Ada Brooke, Ben Ortiz  :meeting:')
    await expect.poll(() => shown(row)).toBe('Kickoff with Ada Brooke, Ben Ortiz')

    // The tag taken off: the typed text back as the row's, and one undo builds it again.
    const chip = row.locator('.block-tag').first()
    await chip.hover()
    await expect.poll(() => chip.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0)
    await row.getByLabel('Remove tag meeting').click({ force: true })
    await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toMatch(/^\*\*\* Kickoff\n/mu)
    expect(file(ws.dir)).not.toContain(':TEXT: Kickoff')
    await expect(row.locator('[data-built-part]')).toHaveCount(0)
    await expect(row.locator('.block-editor-input')).toHaveText('Kickoff')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => file(ws.dir), { timeout: 10_000 }).toContain('*** Kickoff with Ada Brooke, Ben Ortiz  :meeting:')
    // The undo puts the caret back in the row, whose editor holds the typed text, the built part beside it.
    await expect(row.locator('.block-editor-input')).toBeFocused()
    await expect.poll(() => focusedText(page)).toBe('Kickoff')
    await expect.poll(() => shown(row)).toBe('Kickoff with Ada Brooke, Ben Ortiz')
  }, WITH_PEOPLE)
})
