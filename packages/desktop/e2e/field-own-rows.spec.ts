// A field's own rows sit under the setting they belong to
// (docs/plans/one-field-type-for-writing.md, section 7; the words of
// 2026-11-24: "nest the search node under the type row because the two are
// closely connected (no need to make that row collapsible. bullets stay the
// same)", and "both, the Options list under Values too. One rule: a
// setting's own rows sit under it."). Its search under Values while Values
// is Nodes, its Options under Values while Values is Fixed options; on the
// field's row under Properties and on its page alike. The arrows walk them
// where they are drawn, the visible-rows model lists them there, and each
// bullet stands where a row's bullet stands a level in.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'
import { lineEndKey, lineStartKey } from './line-keys.js'
import { centreBelow, elementInk, inkIn, textInk, type Ink } from './ink.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-09-26 Sat 09:00]'
const d = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `fo000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const PROJECT = id(1)
const STAGE = id(2)
const PROJECT_NOTE = id(10)
const PROJECT_SEARCH = id(11)
const PROJECT_LATER = id(12)
const STAGE_NOTE = id(20)
const STAGE_OPTIONS = id(21)
const STAGE_SEARCH = id(22)
const query = (clause: string) => `:KIND: search\n:QUERY: {"filter":{"kind":"all","children":[${clause}]}}\n`
const TAG_PROJECT = '{"kind":"tag","op":"has-any","tags":["project"]}'

// Each field's rows in the file: a row of the user's first, then its own.
// `stage` keeps a search from a time it was Nodes, hidden while it is Fixed
// options.
const ORG = `* Root
${d('00000000-0000-0000-0000-000000000001')}** Home
${d('00000000-0000-0000-0000-000000000008')}*** Launch  :task:
${d(id(30))}** Library
${d('00000000-0000-0000-0000-000000000002')}*** Apollo  :project:
${d(id(31))}** Tags
${d('00000000-0000-0000-0000-000000000004')}*** task
**** Fields
${d(id(32), ':KIND: fields\n')}***** [[ref:${PROJECT}][project]]
***** [[ref:${STAGE}][stage]]
*** project
** Properties
${d('00000000-0000-0000-0000-000000000005')}*** project
${d(PROJECT, ':TYPE: free\n:MULTI: false\n:VALUES: nodes\n')}**** Why a project is a node
${d(PROJECT_NOTE)}**** Nodes tagged project
${d(PROJECT_SEARCH, query(TAG_PROJECT))}**** Where projects come from
${d(PROJECT_LATER)}*** stage
${d(STAGE, ':TYPE: free\n:MULTI: false\n:VALUES: fixed\n')}**** Why stages are fixed
${d(STAGE_NOTE)}**** Options
${d(STAGE_OPTIONS, ':KIND: options\n')}***** Draft
${d(id(23))}***** Final
${d(id(24))}**** Nodes tagged stage
${d(STAGE_SEARCH, query('{"kind":"tag","op":"has-any","tags":["stage"]}'))}`

const main = (page: Page) => page.locator('.app-main')
const rowOf = (page: Page, blockId: string) => main(page).locator(`.outline-item-row[data-row-block-id="${blockId}"]`).first()
const valuesRow = (page: Page) =>
  main(page).locator('.settings-row').filter({ has: page.locator('.settings-row-label', { hasText: /^Values$/ }) }).first()
/** What sits right under the Values row: its own rows' list. */
const underValues = (page: Page) => valuesRow(page).locator('xpath=following-sibling::*[1]')

async function expandRow(page: Page, blockId: string) {
  await rowOf(page, blockId).locator('.outline-item-bullet').first().click()
  await page.waitForTimeout(400)
}

async function openPage(page: Page, blockId: string, name: string) {
  await rowOf(page, blockId).locator('.outline-item-bullet').first().dblclick()
  await expect(page.locator('.hoist-title')).toHaveText([name])
  await page.waitForTimeout(400)
}

/** The rows the page draws, in order, by key: what the arrows walk. */
const drawnKeys = (page: Page) =>
  page.evaluate(() =>
    { const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; return [...document.querySelectorAll<HTMLElement>('.app-main .outline-item-row[data-row-key]')]
      .filter((el) => el.closest('.search-setup-panel, .property-table-key') === null && el.getBoundingClientRect().height > 0)
      .map((el) => inPage(el.dataset['rowKey'])) },
  )

/** The visible-rows model's order (`__rows`), and the rows no list reaches. */
const modelKeys = (page: Page) =>
  page.evaluate(() => {
    const host = [...document.querySelectorAll('.app-main *')].find((el) => (el as unknown as { __rows?: unknown }).__rows !== undefined) as unknown as {
      __rows: { visible: () => Array<{ key: string }>; unlisted: () => unknown[] }
    }
    return { visible: host.__rows.visible().map((r) => r.key), unlisted: host.__rows.unlisted().length }
  })

/** The row the caret is in, by key, or `title` on the page's title. */
const focusedKey = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement
    if (el?.classList.contains('hoist-title')) return 'title'
    return el?.closest<HTMLElement>('.outline-item-row')?.dataset['rowKey'] ?? null
  })

const keyOf = (page: Page, blockId: string) => rowOf(page, blockId).getAttribute('data-row-key')

/** Presses `key` once a step, and the row the caret lands in each time. */
async function walk(page: Page, key: 'ArrowDown' | 'ArrowUp', steps: number): Promise<Array<string | null>> {
  const out: Array<string | null> = []
  for (let i = 0; i < steps; i++) {
    await page.keyboard.press(key)
    await page.waitForTimeout(120)
    out.push(await focusedKey(page))
  }
  return out
}

/** The caret at the end of a row's text. */
async function caretIn(page: Page, blockId: string) {
  await rowOf(page, blockId).locator('.block-editor-input').first().click()
  await page.keyboard.press(lineEndKey)
}

const cx = (ink: Ink) => (ink.left + ink.right) / 2

/** A row's bullet, its ink. */
const bulletInk = (page: Page, row: Locator) => elementInk(page, row.locator('.outline-item-bullet').first(), 0)

/**
 * Where a row's bullet stands against its text: the bullet's middle below
 * the middle of the text's first capital.
 */
async function bulletOnText(page: Page, row: Locator, capital: string): Promise<number> {
  return centreBelow(await bulletInk(page, row), await textInk(page, row.locator('.block-editor-input').first(), capital))
}

/** The guide's ink in a strip `below` a mark's middle, from `top` down 4px. */
async function guideAt(page: Page, x: number, top: number): Promise<Ink | null> {
  return inkIn(page, { x: x - 4, y: top, width: 8, height: 4 }, 12)
}

/**
 * A field's own row, nested under Values, against its neighbours, in both
 * themes: its bullet a level in from the setting's `◦` (the step the field's
 * rows take from its bullet), the `◦` on its sibling rows' bullets, the
 * bullet on its text as a row's is, and the setting's guide under its `◦` as
 * a row's is under its bullet. `field` is the field's row, null on its page;
 * `sibling` a row of the field's drawn below its settings.
 */
async function measureNesting(page: Page, nested: Locator, nestedCapital: string, sibling: Locator, siblingCapital: string, step: number, rowGuide: number) {
  const out: string[] = []
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    await page.waitForTimeout(300)
    const dot = await elementInk(page, valuesRow(page).locator('.settings-row-bullet'), 0)
    const own = await bulletInk(page, nested)
    const next = await bulletInk(page, sibling)
    // The `◦` stands on its sibling rows' bullets.
    expect(Math.abs(cx(dot) - cx(next)), `the Values ◦ ${(cx(dot) - cx(next)).toFixed(2)}px right of the rows' bullets (${scheme})`).toBeLessThanOrEqual(0.75)
    // A level in from it, as a row's child from the row.
    const inset = cx(own) - cx(dot)
    expect(Math.abs(inset - step), `the nested bullet ${inset.toFixed(2)}px right of the ◦, ${step.toFixed(2)} a level (${scheme})`).toBeLessThanOrEqual(0.75)
    // On its text, as the row's below is on its own.
    const onText = await bulletOnText(page, nested, nestedCapital)
    const reference = await bulletOnText(page, sibling, siblingCapital)
    expect(Math.abs(onText - reference), `the nested bullet ${onText.toFixed(2)}px below its text's middle, a row's ${reference.toFixed(2)} (${scheme})`).toBeLessThanOrEqual(0.75)
    // The guide down from the ◦, on its middle.
    const valuesBox = present(await valuesRow(page).boundingBox())
    const guide = await guideAt(page, cx(dot), valuesBox.y + valuesBox.height)
    expect(guide, `a guide under the Values ◦ (${scheme})`).not.toBeNull()
    const guideOff = cx(present(guide)) - cx(dot)
    expect(Math.abs(guideOff - rowGuide), `the guide ${guideOff.toFixed(2)}px right of the ◦'s middle, a row's ${rowGuide.toFixed(2)} (${scheme})`).toBeLessThanOrEqual(0.75)
    out.push(`${scheme}: ◦ vs rows' bullets ${(cx(dot) - cx(next)).toFixed(2)}, nested bullet ${inset.toFixed(2)} in (level ${step.toFixed(2)}), on text ${onText.toFixed(2)} vs ${reference.toFixed(2)}, guide ${guideOff.toFixed(2)} vs ${rowGuide.toFixed(2)}`)
  }
  await page.emulateMedia({ colorScheme: 'light' })
  console.log(out.join('\n'))
}

/** The step a field's rows take in from its bullet, a level; and its guide's place against its bullet. */
async function levelStep(page: Page, field: string, child: string): Promise<{ step: number; rowGuide: number }> {
  const bullet = await bulletInk(page, rowOf(page, field))
  const box = present(await rowOf(page, field).boundingBox())
  const guide = await guideAt(page, cx(bullet), box.y + box.height)
  expect(guide, 'a guide under the field\'s bullet').not.toBeNull()
  return { step: cx(await bulletInk(page, rowOf(page, child))) - cx(bullet), rowGuide: cx(present(guide)) - cx(bullet) }
}

test('a field\'s search sits under Values · Nodes, on its row and on its page, walked and listed where it is drawn', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    // ---- the field's row, under Properties --------------------------------
    await gotoSection(page, 'Properties')
    await expandRow(page, PROJECT)
    await expect(valuesRow(page).locator('.settings-row-value')).toHaveText(['Nodes'])
    // The search, right under Values, a level in; the field's other row
    // below the settings, where it was.
    await expect(underValues(page)).toHaveClass(/settings-row-children/)
    await expect(underValues(page).locator(`.outline-item-row[data-row-block-id="${PROJECT_SEARCH}"]`)).toHaveCount(1)
    await expect(main(page).locator(`.settings-rows .outline-item-row[data-row-block-id="${PROJECT_NOTE}"]`)).toHaveCount(0)
    await expect(rowOf(page, PROJECT_NOTE)).toBeVisible()
    // Drawn once, and no fold on the setting; the search keeps its bullet.
    await expect(main(page).locator(`.outline-item-row[data-row-block-id="${PROJECT_SEARCH}"]`)).toHaveCount(1)
    await expect(valuesRow(page).locator('.outline-item-toggle, .disclosure-toggle, [aria-expanded]')).toHaveCount(0)
    await expect(rowOf(page, PROJECT_SEARCH).locator('.outline-item-bullet')).toHaveCount(1)

    // The model lists the rows in the order they are drawn, every one.
    const drawn = await drawnKeys(page)
    expect(drawn.indexOf(present(await keyOf(page, PROJECT_SEARCH)))).toBeLessThan(drawn.indexOf(present(await keyOf(page, PROJECT_NOTE))))
    expect(await modelKeys(page)).toEqual({ visible: drawn, unlisted: 0 })

    // The arrows: the field, its search under Values, then its row below.
    const field = await keyOf(page, PROJECT)
    const search = await keyOf(page, PROJECT_SEARCH)
    const note = await keyOf(page, PROJECT_NOTE)
    await caretIn(page, PROJECT_SEARCH)
    expect(await walk(page, 'ArrowDown', 1)).toEqual([note])
    expect(await walk(page, 'ArrowUp', 2)).toEqual([search, field])

    // Each mark where its neighbours' are, in both themes.
    const { step, rowGuide } = await levelStep(page, PROJECT, PROJECT_NOTE)
    expect(Math.abs(step - 24)).toBeLessThanOrEqual(0.75)
    await measureNesting(page, rowOf(page, PROJECT_SEARCH), 'N', rowOf(page, PROJECT_NOTE), 'W', step, rowGuide)

    // ---- the field's page -------------------------------------------------
    await openPage(page, PROJECT, 'project')
    await expect(valuesRow(page).locator('.settings-row-value')).toHaveText(['Nodes'])
    await expect(underValues(page).locator(`.outline-item-row[data-row-block-id="${PROJECT_SEARCH}"]`)).toHaveCount(1)
    await expect(page.locator(`.hoist-title-wrapper .outline-item-row[data-row-block-id="${PROJECT_NOTE}"]`)).toHaveCount(0)
    await expect(main(page).locator(`.outline-item-row[data-row-block-id="${PROJECT_SEARCH}"]`)).toHaveCount(1)
    await expect(rowOf(page, PROJECT_NOTE)).toBeVisible()
    await expect(valuesRow(page).locator('.outline-item-toggle, .disclosure-toggle, [aria-expanded]')).toHaveCount(0)
    // The page's rows: the search, the field's row, then what points at
    // the field (its References).
    const pageDrawn = await drawnKeys(page)
    expect(pageDrawn.slice(0, 2)).toEqual([await keyOf(page, PROJECT_SEARCH), await keyOf(page, PROJECT_NOTE)])
    expect(await modelKeys(page)).toEqual({ visible: pageDrawn, unlisted: 0 })

    // From the title down: the search, then the row below; and back.
    await page.locator('.hoist-title').click()
    await page.keyboard.press(lineEndKey)
    expect(await walk(page, 'ArrowDown', 2)).toEqual(pageDrawn.slice(0, 2))
    expect(await walk(page, 'ArrowUp', 2)).toEqual([pageDrawn[0], 'title'])

    await measureNesting(page, rowOf(page, PROJECT_SEARCH), 'N', rowOf(page, PROJECT_NOTE), 'W', step, rowGuide)
  } finally {
    await ws.close()
  }
})

test('a field\'s Options sit under Values · Fixed options, its kept search hidden, on its row and on its page', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    // ---- the field's row, under Properties --------------------------------
    await gotoSection(page, 'Properties')
    await expandRow(page, STAGE)
    await expect(valuesRow(page).locator('.settings-row-value')).toHaveText(['Fixed options'])
    await expect(underValues(page)).toHaveClass(/settings-row-children/)
    await expect(underValues(page).locator(`.outline-item-row[data-row-block-id="${STAGE_OPTIONS}"]`)).toHaveCount(1)
    await expect(valuesRow(page).locator('.outline-item-toggle, .disclosure-toggle, [aria-expanded]')).toHaveCount(0)
    // The search Nodes made stays in the file, and hidden.
    await expect(main(page).locator(`.outline-item-row[data-row-block-id="${STAGE_SEARCH}"]`)).toHaveCount(0)
    await expect(rowOf(page, STAGE_NOTE)).toBeVisible()
    await expect(main(page).locator(`.settings-rows .outline-item-row[data-row-block-id="${STAGE_NOTE}"]`)).toHaveCount(0)

    // Open, the options show under it, inside Values' rows.
    await expandRow(page, STAGE_OPTIONS)
    await expect(underValues(page).locator('.outline-item-row .block-editor-input')).toHaveText(['Options', 'Draft', 'Final'])
    const drawn = await drawnKeys(page)
    expect(await modelKeys(page)).toEqual({ visible: drawn, unlisted: 0 })
    const options = present(await keyOf(page, STAGE_OPTIONS))
    const at = drawn.indexOf(options)
    // Options, its two, then the field's row below.
    expect(drawn.slice(at, at + 4)).toEqual([options, drawn[at + 1], drawn[at + 2], await keyOf(page, STAGE_NOTE)])
    await caretIn(page, STAGE_OPTIONS)
    expect(await walk(page, 'ArrowDown', 3)).toEqual(drawn.slice(at + 1, at + 4))
    expect(await walk(page, 'ArrowUp', 4)).toEqual([drawn[at + 2], drawn[at + 1], options, await keyOf(page, STAGE)])

    const { step, rowGuide } = await levelStep(page, STAGE, STAGE_NOTE)
    await measureNesting(page, rowOf(page, STAGE_OPTIONS), 'O', rowOf(page, STAGE_NOTE), 'W', step, rowGuide)

    // ---- the field's page -------------------------------------------------
    await openPage(page, STAGE, 'stage')
    await expect(underValues(page).locator(`.outline-item-row[data-row-block-id="${STAGE_OPTIONS}"]`)).toHaveCount(1)
    await expect(main(page).locator(`.outline-item-row[data-row-block-id="${STAGE_SEARCH}"]`)).toHaveCount(0)
    await expect(underValues(page).locator('.outline-item-row .block-editor-input')).toHaveText(['Options', 'Draft', 'Final'])
    const pageDrawn = await drawnKeys(page)
    expect(pageDrawn[3]).toBe(await keyOf(page, STAGE_NOTE))
    expect(await modelKeys(page)).toEqual({ visible: pageDrawn, unlisted: 0 })
    await page.locator('.hoist-title').click()
    await page.keyboard.press(lineEndKey)
    expect(await walk(page, 'ArrowDown', 4)).toEqual(pageDrawn.slice(0, 4))
    expect(await walk(page, 'ArrowUp', 4)).toEqual([pageDrawn[2], pageDrawn[1], pageDrawn[0], 'title'])

    await measureNesting(page, rowOf(page, STAGE_OPTIONS), 'O', rowOf(page, STAGE_NOTE), 'W', step, rowGuide)
  } finally {
    await ws.close()
  }
})

/** The field's children in the file, in order, each by its first words or its kind. */
async function fileOrder(ws: Workspace, field: string): Promise<string[]> {
  const text = workspaceText(ws.dir)
  const at = text.indexOf(`:ID: ${field}\n`)
  const head = text.lastIndexOf('\n*', at)
  const level = present(present(/^\n(\*+)/.exec(text.slice(head)))[1]).length
  const out: string[] = []
  for (const m of text.slice(at).matchAll(/^(\*+) (.*)\n:PROPERTIES:\n(?:.*\n)*?:END:\n/gm)) {
    if (present(m[1]).length <= level) break
    if (present(m[1]).length === level + 1) out.push(/:KIND: (\w+)/.exec(m[0])?.[1] ?? present(m[2]))
  }
  return out
}

// A move swapped a row with the field's own row the file held beside it,
// drawn under Values or hidden, and the row stood still on screen. It steps
// over them: each press moves the row one drawn place, and the file agrees.
test('a field\'s row moves past the row drawn beside it, over the rows drawn under Values or hidden', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  const listed = () => page.evaluate((field) =>
    [...document.querySelectorAll<HTMLElement>(`.app-main .outline-item-row[data-parent-block-id="${field}"]`)]
      .filter((el) => el.closest('.settings-row-children') === null)
      .map((el) => el.dataset['rowBlockId']), PROJECT)
  try {
    for (const surface of ['row', 'page'] as const) {
      await gotoSection(page, 'Properties')
      if (surface === 'row') await expandRow(page, PROJECT)
      else await openPage(page, PROJECT, 'project')
      await expect.poll(listed).toEqual([PROJECT_NOTE, PROJECT_LATER])
      // Up: past the row above, over the search under Values.
      await caretIn(page, PROJECT_LATER)
      await page.keyboard.press('ControlOrMeta+Shift+ArrowUp')
      await expect.poll(listed).toEqual([PROJECT_LATER, PROJECT_NOTE])
      await expect.poll(() => fileOrder(ws, PROJECT)).toEqual(['Where projects come from', 'Why a project is a node', 'search'])
      // Down again: past it, right after it.
      await page.keyboard.press('ControlOrMeta+Shift+ArrowDown')
      await expect.poll(listed).toEqual([PROJECT_NOTE, PROJECT_LATER])
      await expect.poll(() => fileOrder(ws, PROJECT)).toEqual(['Why a project is a node', 'Where projects come from', 'search'])
      // At the drawn list's end it goes no further: the search after it is drawn under Values.
      await page.keyboard.press('ControlOrMeta+Shift+ArrowDown')
      await page.waitForTimeout(300)
      expect(await fileOrder(ws, PROJECT)).toEqual(['Why a project is a node', 'Where projects come from', 'search'])
      await page.keyboard.press('Escape')
    }

    // Fixed options: the field's one row drawn below its settings has
    // nowhere to go; the Options and the hidden search stay where they are.
    await gotoSection(page, 'Properties')
    await expandRow(page, STAGE)
    await caretIn(page, STAGE_NOTE)
    await page.keyboard.press('ControlOrMeta+Shift+ArrowDown')
    await page.waitForTimeout(300)
    expect(await fileOrder(ws, STAGE)).toEqual(['Why stages are fixed', 'options', 'search'])
  } finally {
    await ws.close()
  }
})

// A row dropped beside a field's own row under Values would land below the
// field's settings, where the line didn't stand: the line says it can't.
test('a row dragged beside a field\'s own row under Values is refused', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Properties')
    await expandRow(page, PROJECT)
    const bullet = present(await rowOf(page, PROJECT_LATER).locator('.outline-item-bullet').first().boundingBox())
    const search = rowOf(page, PROJECT_SEARCH)
    const box = present(await search.boundingBox())
    const searchBullet = present(await search.locator('.outline-item-bullet').first().boundingBox())
    await page.mouse.move(bullet.x + bullet.width / 2, bullet.y + bullet.height / 2)
    await page.mouse.down()
    await page.mouse.move(searchBullet.x + searchBullet.width / 2, box.y + box.height - 2, { steps: 10 })
    await expect(page.locator('.outliner-dnd-indicator.is-invalid')).toHaveCount(1)
    await page.mouse.up()
    await page.waitForTimeout(300)
    expect(await fileOrder(ws, PROJECT)).toEqual(['Why a project is a node', 'search', 'Where projects come from'])
  } finally {
    await ws.close()
  }
})

/** Opens the Options list under Values when it is folded. */
async function openOptions(page: Page) {
  await expect(underValues(page).locator('.outline-item-row .block-editor-input').first()).toBeVisible()
  await page.waitForTimeout(700)
  if ((await underValues(page).locator('.outline-item-row .block-editor-input').count()) === 1) await expandRow(page, STAGE_OPTIONS)
  await expect(underValues(page).locator('.outline-item-row .block-editor-input')).not.toHaveCount(1)
}

// The answer of 2026-11-26: a field's Options list hides while Values isn't
// Fixed options, kept in the file, as its search does while Values isn't
// Nodes, and comes back under Values as it was.
test('a field\'s Options hide while Values is Freeform or Nodes, stay in the file, and come back with Fixed options, on its row and on its page', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  const pick = async (choice: string) => {
    await valuesRow(page).locator('.settings-row-value').first().click()
    await page.locator('.settings-popover').getByText(choice, { exact: true }).click()
    await expect(valuesRow(page).locator('.settings-row-value')).toHaveText([choice])
  }
  const optionsRow = () => main(page).locator(`.outline-item-row[data-row-block-id="${STAGE_OPTIONS}"]`)
  const optionsInFile = () => {
    const text = workspaceText(ws.dir)
    return text.includes(`:ID: ${STAGE_OPTIONS}\n`) && text.includes('Draft') && text.includes('Final')
  }
  const hidden = async (what: string) => {
    await expect(optionsRow(), what).toHaveCount(0)
    expect(optionsInFile(), `${what}: the file keeps the Options`).toBe(true)
    // The rows the page draws are the rows the model lists, none left out of both.
    const drawn = await drawnKeys(page)
    expect((await modelKeys(page)).visible).toEqual(drawn)
  }
  try {
    for (const surface of ['row', 'page'] as const) {
      await gotoSection(page, 'Properties')
      if (surface === 'row') await expandRow(page, STAGE)
      else await openPage(page, STAGE, 'stage')
      await expect(optionsRow()).toHaveCount(1)
      await expect(underValues(page).locator(`.outline-item-row[data-row-block-id="${STAGE_OPTIONS}"]`)).toHaveCount(1)

      await pick('Freeform')
      await hidden(`${surface}: Freeform`)
      // The field's one row below the settings is first and last drawn: the arrows and the move have nowhere past the hidden list.
      await caretIn(page, STAGE_NOTE)
      const up = await walk(page, 'ArrowUp', 1)
      expect(up[0]).toBe(surface === 'row' ? await keyOf(page, STAGE) : 'title')
      await caretIn(page, STAGE_NOTE)
      await page.keyboard.press('ControlOrMeta+Shift+ArrowUp')
      await page.waitForTimeout(300)
      expect(await fileOrder(ws, STAGE)).toEqual(['Why stages are fixed', 'options', 'search'])

      await pick('Nodes')
      await hidden(`${surface}: Nodes`)

      await pick('Fixed options')
      await expect(optionsRow()).toHaveCount(1)
      await expect(underValues(page).locator(`.outline-item-row[data-row-block-id="${STAGE_OPTIONS}"]`)).toHaveCount(1)
      // As it was: its two options, intact.
      await openOptions(page)
      await expect(underValues(page).locator('.outline-item-row .block-editor-input')).toHaveText(['Options', 'Draft', 'Final'])
      expect(await fileOrder(ws, STAGE)).toEqual(['Why stages are fixed', 'options', 'search'])
      await page.keyboard.press('Escape')
    }
  } finally {
    await ws.close()
  }
})

// The answer of 2026-11-26: Enter in a row drawn under Values makes no row.
// It would land below the settings, past the rows between.
test('Enter in a field\'s search or Options row under Values rings and makes no row; Enter on an option still makes the next', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  const watchBells = () => page.evaluate(() => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const w = window as unknown as { __bells: string[] }
    w.__bells = []
    new MutationObserver((records) => {
      for (const r of records) {
        const el = r.target as HTMLElement
        if (r.attributeName === 'data-bell' && el.hasAttribute('data-bell')) w.__bells.push(el.dataset['rowBlockId'] ?? '')
      }
    }).observe(inPage(document.querySelector('.app-main')), { attributes: true, subtree: true, attributeFilter: ['data-bell'] })
  })
  const bells = () => page.evaluate(() => (window as unknown as { __bells: string[] }).__bells)
  const rowCount = () => main(page).locator('.outline-item-row').count()
  const refused = async (blockId: string, steps: string[]) => {
    for (const step of steps) {
      await caretIn(page, blockId)
      if (step !== 'End') await page.keyboard.press(step === 'Home' ? lineStartKey : step)
      const before = { rows: await rowCount(), file: workspaceText(ws.dir), caret: await focusedKey(page) }
      const rung = (await bells()).length
      await page.keyboard.press('Enter')
      await expect.poll(async () => (await bells()).length).toBeGreaterThan(rung)
      expect((await bells()).at(-1)).toBe(blockId)
      await page.waitForTimeout(400)
      expect(await rowCount(), `${step}: no row in the DOM`).toBe(before.rows)
      expect(workspaceText(ws.dir), `${step}: the file unchanged`).toBe(before.file)
      expect(await focusedKey(page), `${step}: the caret stays`).toBe(before.caret)
    }
  }
  try {
    for (const surface of ['row', 'page'] as const) {
      await gotoSection(page, 'Properties')
      if (surface === 'row') await expandRow(page, PROJECT)
      else await openPage(page, PROJECT, 'project')
      await watchBells()
      // The search: at its end, in the middle of its text, at its start.
      await refused(PROJECT_SEARCH, ['End', 'Home', 'ArrowRight'])
      await page.keyboard.press('Escape')
      // Fold it again: the first Values row on screen is the next field's.
      if (surface === 'row') await expandRow(page, PROJECT)
      await gotoSection(page, 'Properties')
      if (surface === 'row') await expandRow(page, STAGE)
      else await openPage(page, STAGE, 'stage')
      await watchBells()
      await openOptions(page)
      await refused(STAGE_OPTIONS, ['End'])
      // An option's Enter makes the next option, inside the list.
      const before = (await fileOrder(ws, STAGE)).length
      await caretIn(page, id(23))
      await page.keyboard.press('Enter')
      await expect(underValues(page).locator('.outline-item-row .block-editor-input')).toHaveCount(4)
      await expect.poll(() => present(workspaceText(ws.dir).split(`:KIND: options\n`)[1]).split(/\n\*+ .*\n:PROPERTIES:/).length).toBeGreaterThan(3)
      expect((await fileOrder(ws, STAGE)).length).toBe(before)
      await page.keyboard.press('Escape')
      // Take the option back out for the next surface.
      await page.keyboard.press('Backspace')
      await page.waitForTimeout(200)
    }
  } finally {
    await ws.close()
  }
})

/** One frame of a Values choice: where the rows around Values' own rows stand. */
interface ArrivalFrame {
  /** Milliseconds since the recording started. */
  t: number
  /** The space between the Values row and the settings row after it: the arrivals' own. */
  space: number
  /** The top of the first row below the settings. */
  below: number
  /** Values' own rows are drawn. */
  shown: boolean
  /** Their list's opacity, 0 while not drawn. */
  opacity: number
  /** The visible-rows model lists the rows drawn, in their order. */
  model: boolean
}

/**
 * Records, on every frame for `ms` from before `gesture`, the space under
 * Values and the row `below` the settings. Read on requestAnimationFrame,
 * before the frame's paint: motion's and the Web Animations' values are
 * the frame's, and a box's rect says where it is drawn.
 */
async function recordArrival(page: Page, below: string, ms: number, gesture: () => Promise<void>): Promise<ArrivalFrame[]> {
  const frames = page.evaluate(({ below, ms }) => { const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; return new Promise<ArrivalFrame[]>((resolve) => {
    const out: ArrivalFrame[] = []
    const start = performance.now()
    const host = [...document.querySelectorAll('.app-main *')].find((el) => (el as unknown as { __rows?: unknown }).__rows !== undefined) as unknown as {
      __rows: { visible: () => Array<{ key: string }> }
    }
    const tick = () => {
      const values = inPage([...document.querySelectorAll<HTMLElement>('.app-main .settings-row')]
        .find((r) => r.querySelector('.settings-row-label')?.textContent === 'Values'))
      const own = values.nextElementSibling?.classList.contains('settings-row-children') === true ? values.nextElementSibling as HTMLElement : null
      let next = values.nextElementSibling
      while (next !== null && !next.classList.contains('settings-row')) next = next.nextElementSibling
      const row = inPage(document.querySelector<HTMLElement>(`.app-main .outline-item-row[data-row-block-id="${below}"]`))
      const drawn = [...document.querySelectorAll<HTMLElement>('.app-main .outline-item-row[data-row-key]')]
        .filter((el) => el.closest('.search-setup-panel, .property-table-key') === null && el.getBoundingClientRect().height > 0)
        .map((el) => inPage(el.dataset['rowKey']))
      const model = host.__rows.visible().map((r) => r.key)
      const r2 = (n: number) => Math.round(n * 100) / 100
      out.push({
        t: r2(performance.now() - start),
        space: r2(inPage(next).getBoundingClientRect().top - values.getBoundingClientRect().bottom),
        below: r2(row.getBoundingClientRect().top),
        shown: own !== null,
        opacity: own === null ? 0 : r2(parseFloat(getComputedStyle(own).opacity)),
        model: JSON.stringify(model) === JSON.stringify(drawn),
      })
      if (performance.now() - start < ms) requestAnimationFrame(tick)
      else resolve(out)
    }
    requestAnimationFrame(tick)
  }) }, { below, ms })
  await page.waitForTimeout(30)
  await gesture()
  return frames
}

/** The values a series takes in order, each once. */
const steps = (xs: number[]) => xs.filter((x, i) => i === 0 || Math.abs(x - present(xs[i - 1])) > 0.05)

// The user's answer of 2026-11-26: a field's search or Options list brought
// under Values by a choice opens its space on the row spring, pushing the
// settings after Values and every row below down, while it fades in at
// `base` (motion rule 4, D43); under reduced motion the space opens at once
// and the fade runs at `quick`. Before, the rows below jumped in one frame.
test('a field\'s search or Options brought under Values open their space on the row spring, the rows below pushed down, at once under reduced motion', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  const pick = async (choice: string) => {
    await valuesRow(page).locator('.settings-row-value').first().click()
    await page.locator('.settings-popover').getByText(choice, { exact: true }).click()
    await expect(valuesRow(page).locator('.settings-row-value')).toHaveText([choice])
  }
  /** Takes the rows away, then brings them back with `choice`, recorded. */
  const bring = async (below: string, choice: string) => {
    await pick('Freeform')
    await page.waitForTimeout(800)
    await valuesRow(page).locator('.settings-row-value').first().click()
    await expect(page.locator('.settings-popover')).toBeVisible()
    const frames = await recordArrival(page, below, 900, () => page.locator('.settings-popover').getByText(choice, { exact: true }).click())
    await expect(valuesRow(page).locator('.settings-row-value')).toHaveText([choice])
    await page.waitForTimeout(300)
    const rest = present((await recordArrival(page, below, 60, async () => {})).at(-1))
    return { frames, rest }
  }
  const log: string[] = []
  try {
    for (const surface of ['row', 'page'] as const) {
      for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'no-preference' })
        for (const [field, below, choice, name] of [[STAGE, STAGE_NOTE, 'Fixed options', 'stage'], [PROJECT, PROJECT_NOTE, 'Nodes', 'project']] as const) {
          await gotoSection(page, 'Properties')
          // One field open at a time, so its Values row is the one on screen.
          if (surface === 'row') await expandRow(page, field)
          else await openPage(page, field, name)
          await expect(rowOf(page, below)).toBeVisible()
          const { frames, rest } = await bring(below, choice)
          const what = `${surface}, ${scheme}, ${choice}`
          const shown = frames.filter((f) => f.shown)
          expect(shown.length, `${what}: the rows arrive`).toBeGreaterThan(0)
          const spaces = shown.map((f) => f.space)
          const final = rest.space
          expect(final, `${what}: their space at rest`).toBeGreaterThan(10)
          // Opening from nothing: no frame shows the rows below at their place
          // before the spring runs.
          expect(present(spaces[0]), `${what}: the space in the rows' first frame, ${spaces.join(', ')}`).toBeLessThanOrEqual(final * 0.35)
          // Over several frames, never back, and to its place at rest.
          for (let i = 1; i < spaces.length; i++) expect(present(spaces[i]), `${what}: ${spaces.join(', ')}`).toBeGreaterThanOrEqual(present(spaces[i - 1]) - 0.5)
          expect(spaces.filter((s) => s > 1 && s < final - 1).length, `${what}: ${spaces.join(', ')}`).toBeGreaterThanOrEqual(4)
          expect(Math.abs(present(spaces.at(-1)) - final), `${what}: ends at rest`).toBeLessThanOrEqual(0.5)
          // It settles without an edge: its last change is a small one.
          const changes = steps(spaces)
          expect(present(changes.at(-1)) - present(changes.at(-2)), `${what}: the last change, ${changes.join(', ')}`).toBeLessThanOrEqual(0.5)
          // The rows fade in at base.
          expect(present(shown[0]).opacity, `${what}: the first frame's fade`).toBeLessThan(0.6)
          expect(present(shown.at(-1)).opacity).toBe(1)
          // The model lists what is drawn on every frame of it.
          expect(shown.every((f) => f.model), `${what}: the visible rows' model`).toBe(true)
          // Fixed options changes no other setting: the row below the
          // settings moves with the space, frame by frame, to its place.
          if (choice === 'Fixed options') {
            const tops = frames.map((f) => f.below)
            for (let i = 1; i < tops.length; i++) expect(present(tops[i]), `${what}: the row below, ${steps(tops).join(', ')}`).toBeGreaterThanOrEqual(present(tops[i - 1]) - 0.5)
            expect(steps(tops).length, `${what}: the row below, ${steps(tops).join(', ')}`).toBeGreaterThanOrEqual(5)
            expect(Math.abs(present(tops.at(-1)) - rest.below)).toBeLessThanOrEqual(0.5)
          }
          const rested = shown.findIndex((f) => Math.abs(f.space - final) <= 0.05)
          log.push(`${what}: space ${steps(spaces).join(', ')} px, whole ${Math.round(present(shown[rested]).t - present(shown[0]).t)} ms after the first frame; opacity ${steps(shown.map((f) => f.opacity)).join(', ')}; row below ${steps(frames.map((f) => f.below)).join(', ')}`)
          // The arrows walk the rows where they are drawn once at rest.
          const drawn = await drawnKeys(page)
          expect((await modelKeys(page)).visible).toEqual(drawn)
          await page.keyboard.press('Escape')
          if (surface === 'row') await expandRow(page, field)
        }
      }
    }

    // Reduced motion: the space opens at once, the fade stays at quick.
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await gotoSection(page, 'Properties')
    await expandRow(page, STAGE)
    const { frames, rest } = await bring(STAGE_NOTE, 'Fixed options')
    const shown = frames.filter((f) => f.shown)
    expect(Math.abs(present(shown[0]).space - rest.space), `reduced: ${steps(shown.map((f) => f.space)).join(', ')}`).toBeLessThanOrEqual(0.5)
    expect(Math.abs(present(shown[0]).below - rest.below), 'reduced: the row below in place in the first frame').toBeLessThanOrEqual(0.5)
    expect(present(shown[0]).opacity).toBeLessThan(1)
    expect(present(shown.at(-1)).opacity).toBe(1)
    const faded = shown.findIndex((f) => f.opacity === 1)
    log.push(`reduced: space ${steps(shown.map((f) => f.space)).join(', ')}; opacity ${steps(shown.map((f) => f.opacity)).join(', ')} (1 ${Math.round(present(shown[faded]).t - present(shown[0]).t)} ms after the first frame)`)
  } finally {
    console.log(log.join('\n'))
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await ws.close()
  }
})
