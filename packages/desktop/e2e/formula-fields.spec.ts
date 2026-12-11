// Formulas in properties, the window (FX4 step 8,
// docs/plans/fx4-formulas-in-fields.md 2.5 to 2.8, 2.18), in the packaged app.
//
// Set by · Formula writes the property's formula under its definition, `=`
// with the caret after it, one undo step with the setting; the settings are
// then Type, Set by and the formula. Set by · You hides the formula, kept, and
// Formula shows it again. A node with the property shows the value worked out
// for it, read only, on the line a time Aleph sets is drawn on, its digits on
// the stored values' baseline within 0.75 px in both themes; a typed value
// it reads changes it. `=` in an empty value of a Free or Number property
// makes the value a formula, from the + row too; a Date's takes `=` as text.
// A property's formula reading itself is `#REF!`, its words on hover.
// The property's formula stays its formula whatever its text (backlog
// #1555): Backspace on its `=` alone rings and keeps it, and emptied it
// takes its `=` back, neither a plain row nor put in the Trash. A node
// shows its value again after Set by · You and Formula again (backlog
// #1556).
//
// The picker inside a field's brackets (step 9, 2.15): `[@` lists the node's
// properties with their values, under Properties; Enter puts the highlighted
// one in with its `]`, and a `]` typed on a name puts that one in. In a
// property's own formula `[` alone lists the properties of the tags that
// have it, and the pick writes `[@…]` (backlog #1556); a click on a
// property's row, on one node's value of it, or `@` and its name, write
// `[@…]` there too, so each node works out its own value. `SUM(`
// and a word offer the tags it names, with their counts, and `[` after a
// tag lists the tag's properties. Each value stands on its title's capitals
// within 0.75 px in both themes.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { gotoSection, launchWith, openFieldFromTray, workspaceText, type Workspace } from './workspace.js'
import { textInk } from './ink.js'
import { heading } from '../test-support/org-headings.js'

const id = (n: number) => `f4e00000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const INVOICE = id(1)
const TAG = id(10)
const PRICE = id(20)
const QTY = id(21)
const TOTAL = id(22)
const NOTE = id(23)
const WHEN = id(24)
const AMOUNT = id(25)
const LOOP = id(26)

const SOURCE =
  heading(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  heading(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  heading(3, 'Invoice 1  :invoice:', INVOICE, ':price: 12\n:qty: 3\n') +
  heading(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  heading(3, 'invoice', TAG) +
  heading(4, 'Fields', id(11), ':KIND: fields\n') +
  (
    [
      [PRICE, 'price'],
      [QTY, 'qty'],
      [TOTAL, 'total'],
      [NOTE, 'note'],
      [WHEN, 'when'],
      [AMOUNT, 'amount'],
      [LOOP, 'loop'],
    ] as const
  )
    .map(([f, name]) => `***** [[ref:${f}][${name}]]\n`)
    .join('') +
  heading(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  heading(3, 'price', PRICE, ':TYPE: number\n:MULTI: false\n') +
  heading(3, 'qty', QTY, ':TYPE: number\n:MULTI: false\n') +
  heading(3, 'total', TOTAL, ':TYPE: number\n:MULTI: false\n:SET_BY: formula\n') +
  heading(4, `=[@[[id:${PRICE}][price]]]*[@[[id:${QTY}][qty]]]`, id(30), ':KIND: formula\n') +
  heading(3, 'note', NOTE, ':TYPE: free\n:MULTI: false\n') +
  heading(3, 'when', WHEN, ':TYPE: date\n:MULTI: false\n') +
  heading(3, 'amount', AMOUNT, ':TYPE: number\n:MULTI: false\n') +
  heading(3, 'loop', LOOP, ':TYPE: number\n:MULTI: false\n:SET_BY: formula\n') +
  heading(4, `=[@[[id:${LOOP}][loop]]]+1`, id(31), ':KIND: formula\n')

/** The workspace's text without the drawers' own lines. */
const file = (dir: string) =>
  workspaceText(dir)
    .split('\n')
    .filter((l) => !/^:(ID|CREATED|UPDATED|PROPERTIES|END):/.test(l))
    .join('\n')

/** A definition's drawer and the headings under it, up to the next definition. */
const definitionText = (ws: Workspace, defId: string) => {
  const text = workspaceText(ws.dir)
  const at = text.indexOf(`:ID: ${defId}`)
  const next = text.indexOf('\n*** ', at)
  return text.slice(at, next < 0 ? undefined : next)
}

/** A Number property's settings while the user sets it. */
const YOU_SET = ['Type', 'Set by', 'Multi', 'Values', 'Suggest saved', 'Fill from the parent', 'Default']

const settingRow = (page: Page, label: string) =>
  page
    .locator('.settings-row')
    .filter({ has: page.locator('.settings-row-label', { hasText: new RegExp(`^${label}$`) }) })
    .first()
const settingsLabels = (page: Page) => page.locator('.settings-rows:not(.settings-rows--tag) .settings-row-label').allInnerTexts()
/** A property's value worked out by its formula, on the open invoice. */
const computed = (page: Page, defId: string) =>
  page.locator(`.app-main .property-field-computed[data-field-property-id="${defId}"] .property-field-computed-value`).first()
/** A stored property's values on the open invoice. */
const values = (page: Page, defId: string) => page.locator(`.app-main .property-field-values[data-field-property-id="${defId}"]`).first()
const focusedText = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement).textContent)
/** The editor's text without the zero-width space it keeps after a pill. */
const typedText = async (page: Page) => (await focusedText(page)).replace(/\u200B/gu, '')
const options = (page: Page) => page.locator('.formula-picker [role="option"]')
/** The picker's row whose title is `title`. */
const option = (page: Page, title: string) => options(page).filter({ has: page.locator('.suggestion-row-title', { hasText: new RegExp(`^${title}\u200B?$`) }) })

async function withSource(fn: (page: Page, ws: Workspace) => Promise<void>) {
  const ws = await launchWith(SOURCE)
  try {
    await fn(ws.page, ws)
  } finally {
    await ws.close()
  }
}

/** A definition's settings, opened from the Properties page; a definition left open there stays open. */
async function openDefinition(page: Page, name: string): Promise<void> {
  await gotoSection(page, 'Properties')
  await page.waitForTimeout(300)
  if ((await page.locator('.app-main .settings-rows:not(.settings-rows--tag)').count()) > 0) return
  await page
    .locator('.app-main .outline-item-row')
    .filter({ has: page.locator('.block-editor-input', { hasText: new RegExp(`^${name}$`) }) })
    .first()
    .locator('.outline-item-bullet')
    .first()
    .click()
  await expect(settingRow(page, 'Type')).toBeVisible()
}

async function pickSetBy(page: Page, choice: string): Promise<void> {
  await settingRow(page, 'Set by').locator('.settings-row-value').click()
  await page.locator('.settings-popover .settings-popover-item', { hasText: new RegExp(`^${choice}$`) }).click()
}

/** A node on Home open, its Properties showing. */
async function openOnHome(page: Page, nodeId: string): Promise<void> {
  await gotoSection(page, 'Notebook')
  const row = page.locator(`.app-main .outline-item-row[data-row-block-id="${nodeId}"]`).first()
  await row.locator('.outline-item-bullet').first().click()
  await expect(page.locator(`.app-main .property-field-values[data-field-block-id="${nodeId}"]`).first()).toBeVisible()
}

/** The invoice open on Home, its Properties showing. */
async function openInvoice(page: Page): Promise<void> {
  await openOnHome(page, INVOICE)
  await expect(values(page, PRICE)).toContainText('12')
}

/** The pointer moves onto `el` and rests there until it is framed, as a hand passes over a row before pressing it (`formula-pointing.spec.ts`). */
async function pointAt(el: Locator, framed: Locator = el): Promise<void> {
  await el.hover()
  await expect(framed).toHaveClass(/(^| )is-pointing-target( |$)/)
}

test('Set by · Formula writes the formula with the caret after =, a node shows its value, and You hides it, kept', async () => {
  await withSource(async (page, ws) => {
    await openDefinition(page, 'amount')
    await expect.poll(() => settingsLabels(page)).toEqual(YOU_SET)
    await settingRow(page, 'Set by').locator('.settings-row-value').click()
    await expect(page.locator('.settings-popover .settings-popover-item')).toHaveText(['You', 'Formula'])
    await page.locator('.settings-popover .settings-popover-item', { hasText: /^Formula$/ }).click()

    // The settings are Type, Set by and the formula, the caret after its `=`.
    await expect.poll(() => settingsLabels(page)).toEqual(['Type', 'Set by'])
    await expect.poll(() => focusedText(page)).toBe('=')
    expect(await page.evaluate(() => window.getSelection()?.focusOffset)).toBe(1)
    await expect(page.locator('.block-editor-input:focus')).toHaveCount(1)
    await expect(page.locator('.settings-row-children .block-editor-input:focus')).toHaveCount(1)
    await expect.poll(() => definitionText(ws, AMOUNT)).toContain(':SET_BY: formula')
    await expect.poll(() => definitionText(ws, AMOUNT)).toMatch(/\*\*\*\* =\n[^*]*:KIND: formula/u)

    // Its text, kept as typed; at rest the text, with no value of its own.
    await page.keyboard.type('2*3')
    await page.keyboard.press('Escape')
    await expect.poll(() => file(ws.dir)).toContain('**** =2*3\n:KIND: formula\n')
    await expect(page.locator('.app-main .block-editor-input', { hasText: /^=2\*3/u })).toBeVisible()

    // A node with the property shows the value worked out for it.
    await openInvoice(page)
    await expect(computed(page, AMOUNT)).toHaveText('6')

    // You: what the user sets comes back, and the formula hides, kept.
    await openDefinition(page, 'amount')
    await pickSetBy(page, 'You')
    await expect.poll(() => settingsLabels(page)).toEqual(YOU_SET)
    await expect(page.locator('.app-main .block-editor-input', { hasText: /^=2\*3/u })).toHaveCount(0)
    await expect.poll(() => file(ws.dir)).toContain('**** =2*3\n:KIND: formula\n')
    // Formula again: the formula as it was, no second one made.
    await pickSetBy(page, 'Formula')
    await expect(page.locator('.settings-row-children .block-editor-input', { hasText: /^=2\*3/u })).toBeVisible()
    expect((definitionText(ws, AMOUNT).match(/:KIND: formula/gu) ?? []).length).toBe(1)
  })
})

test('undo takes Set by · Formula and its formula back in one step, and redo makes them again', async () => {
  await withSource(async (page, ws) => {
    await openDefinition(page, 'amount')
    await pickSetBy(page, 'Formula')
    await expect.poll(() => focusedText(page)).toBe('=')
    await expect.poll(() => definitionText(ws, AMOUNT)).toContain(':KIND: formula')
    await page.keyboard.press('Escape')

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => definitionText(ws, AMOUNT)).not.toContain(':SET_BY:')
    await expect.poll(() => definitionText(ws, AMOUNT)).not.toContain(':KIND: formula')
    await expect.poll(() => settingsLabels(page)).toEqual(YOU_SET)

    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect.poll(() => definitionText(ws, AMOUNT)).toContain(':SET_BY: formula')
    await expect.poll(() => definitionText(ws, AMOUNT)).toContain(':KIND: formula')
    await expect.poll(() => settingsLabels(page)).toEqual(['Type', 'Set by'])
  })
})

test('Backspace on the = of a property’s formula keeps it a formula, and so does emptying it: never a plain row, never in the Trash', async () => {
  await withSource(async (page, ws) => {
    await openDefinition(page, 'amount')
    await pickSetBy(page, 'Formula')
    await expect.poll(() => focusedText(page)).toBe('=')
    const formulaRows = page.locator('.app-main .settings-row-children .outline-item-row:has([data-glyph="formula"])')
    await expect(formulaRows).toHaveCount(1)
    await expect.poll(() => definitionText(ws, AMOUNT)).toMatch(/\*\*\*\* =\n[^*]*:KIND: formula/u)

    // Backspace on the `=` alone, the caret after it: the bell, and nothing changes.
    await page.keyboard.press('Backspace')
    await page.waitForTimeout(400)
    await expect.poll(() => focusedText(page)).toBe('=')
    await expect(formulaRows).toHaveCount(1)
    await page.keyboard.type('x')
    await page.waitForTimeout(600)
    await expect.poll(() => definitionText(ws, AMOUNT)).toMatch(/\*\*\*\* =x\n[^*]*:KIND: formula/u)

    // Its whole text deleted, and the caret taken away: still the formula, its `=` back.
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press('Backspace')
    await expect.poll(() => focusedText(page)).toBe('')
    await settingRow(page, 'Type').locator('.settings-row-label').click()
    await expect(formulaRows.locator('.block-editor-input')).toHaveText('=')
    await expect.poll(() => definitionText(ws, AMOUNT)).toMatch(/\*\*\*\* =\n[^*]*:KIND: formula/u)
    await expect.poll(() => definitionText(ws, AMOUNT)).toContain(':SET_BY: formula')
    expect((definitionText(ws, AMOUNT).match(/^\*\*\*\* /gmu) ?? []).length).toBe(1)
    await expect.poll(() => settingsLabels(page)).toEqual(['Type', 'Set by'])

    // Typed again, it works out for a node as ever.
    await formulaRows.locator('.block-editor-input').click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.type('2*3')
    await page.keyboard.press('Escape')
    await expect.poll(() => file(ws.dir)).toContain('**** =2*3\n:KIND: formula\n')
    await openInvoice(page)
    await expect(computed(page, AMOUNT)).toHaveText('6')
  })
})

test('a node shows its value again after Set by · You and Formula again', async () => {
  await withSource(async (page) => {
    await openInvoice(page)
    await expect(computed(page, TOTAL)).toHaveText('36')
    await openDefinition(page, 'total')
    await pickSetBy(page, 'You')
    await expect.poll(() => settingsLabels(page)).toEqual(YOU_SET)
    await pickSetBy(page, 'Formula')
    await expect.poll(() => settingsLabels(page)).toEqual(['Type', 'Set by'])
    await openInvoice(page)
    await expect(computed(page, TOTAL)).toHaveText('36')
  })
})

test('[ in a property’s own formula lists the properties of the tags that have it; Enter and ] put them in as [@…], and a node’s value works out', async () => {
  await withSource(async (page, ws) => {
    await openDefinition(page, 'amount')
    await pickSetBy(page, 'Formula')
    await expect.poll(() => focusedText(page)).toBe('=')
    await page.keyboard.type('[')
    // The properties #invoice has, the property itself left out, under Properties, with no value: the formula is every node's.
    await expect(option(page, 'Price')).toHaveCount(1)
    await expect(option(page, 'Qty')).toHaveCount(1)
    await expect(option(page, 'Amount')).toHaveCount(0)
    await expect(option(page, 'Price').locator('.suggestion-row-value')).toHaveCount(0)
    await expect(page.locator('.formula-picker .formula-picker-label')).toHaveText(['Properties'])
    await page.keyboard.press('Enter')
    await expect.poll(() => typedText(page)).toBe('=[@price]')
    await page.keyboard.type('*[qty')
    await expect(options(page)).toHaveCount(1)
    await page.keyboard.type(']')
    await expect.poll(() => typedText(page)).toBe('=[@price]*[@qty]')
    await page.keyboard.press('Escape')
    await expect.poll(() => file(ws.dir)).toContain(`**** =[@[[id:${PRICE}][price]]]*[@[[id:${QTY}][qty]]]\n:KIND: formula\n`)
    await openInvoice(page)
    await expect(computed(page, AMOUNT)).toHaveText('36')
  })
})

// The shape of backlog #1556: #invoice binding Total, Price and Quantity,
// Total set by You until a test sets it, and two invoices.
const SALE_TAG = id(50)
const SALE_TOTAL = id(51)
const SALE_PRICE = id(52)
const SALE_QTY = id(53)
const SALE_A = id(54)
const SALE_B = id(55)
const SALES =
  heading(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  heading(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  heading(3, 'Invoice A  :invoice:', SALE_A, ':price: 10\n:quantity: 2\n') +
  heading(3, 'Invoice B  :invoice:', SALE_B, ':price: 12\n:quantity: 3\n') +
  heading(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  heading(3, 'invoice', SALE_TAG) +
  heading(4, 'Fields', id(56), ':KIND: fields\n') +
  `***** [[ref:${SALE_TOTAL}][total]]\n***** [[ref:${SALE_PRICE}][price]]\n***** [[ref:${SALE_QTY}][quantity]]\n` +
  heading(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  heading(3, 'total', SALE_TOTAL, ':TYPE: number\n:MULTI: false\n') +
  heading(3, 'price', SALE_PRICE, ':TYPE: number\n:MULTI: false\n') +
  heading(3, 'quantity', SALE_QTY, ':TYPE: number\n:MULTI: false\n')
/** A property's value worked out by its formula on one node open on Home. */
const computedOn = (page: Page, nodeId: string, defId: string) =>
  page
    .locator(
      `.app-main .outline-item:has(> .outline-item-row[data-row-block-id="${nodeId}"]) .property-field-computed[data-field-property-id="${defId}"] .property-field-computed-value`,
    )
    .first()
const SALE_FORMULA = `=[@[[id:${SALE_PRICE}][price]]]*[@[[id:${SALE_QTY}][quantity]]]\n:KIND: formula\n`

test('in a property’s own formula a click on a property’s row, and @ then a property’s name, write [@…]: each invoice works out its own Total', async () => {
  const ws = await launchWith(SALES)
  try {
    const { page } = ws
    await openDefinition(page, 'total')
    await pickSetBy(page, 'Formula')
    await expect.poll(() => focusedText(page)).toBe('=')
    // A click on Price's row in the Properties: the price of each node.
    const price = page.locator(`.app-main .outline-item-row[data-row-block-id="${SALE_PRICE}"]`).first()
    await pointAt(price.locator('.block-editor-input'), price.locator('.block-title-cell'))
    await price.locator('.block-editor-input').click()
    await expect.poll(() => typedText(page)).toBe('=[@price]')
    // After `*` a number: `@` lists the tag's properties that hold one, first, under Properties, Total itself left out.
    await page.keyboard.type('*@')
    await expect(option(page, 'Quantity')).toHaveCount(1)
    await expect(option(page, 'Price')).toHaveCount(1)
    await expect(option(page, 'Total')).toHaveCount(0)
    await expect(page.locator('.formula-picker .formula-picker-label').first()).toHaveText('Properties')
    await page.keyboard.type('qua')
    await expect(options(page).first()).toContainText('Quantity')
    await page.keyboard.press('Enter')
    await expect.poll(() => typedText(page)).toBe('=[@price]*[@quantity]')
    await page.keyboard.press('Escape')
    await expect.poll(() => file(ws.dir)).toContain(`**** ${SALE_FORMULA}`)
    await openOnHome(page, SALE_A)
    await expect(computedOn(page, SALE_A, SALE_TOTAL)).toHaveText('20')
    await openOnHome(page, SALE_B)
    await expect(computedOn(page, SALE_B, SALE_TOTAL)).toHaveText('36')
  } finally {
    await ws.close()
  }
})

test('in a property’s own formula opened on a node, a click on that node’s value of a property writes [@…], so every node reads its own', async () => {
  // Invoice A holds a Total of its own, so Total has a row in its Properties.
  const ws = await launchWith(SALES.replace(':quantity: 2\n', ':quantity: 2\n:total: 0\n'))
  try {
    const { page } = ws
    await openOnHome(page, SALE_A)
    // Total's settings, from its row in the invoice's Properties.
    await page.locator(`.app-main .property-table-key .outline-item-row[data-row-block-id="${SALE_TOTAL}"] .outline-item-bullet`).first().click()
    await expect(settingRow(page, 'Type')).toBeVisible()
    await pickSetBy(page, 'Formula')
    await expect.poll(() => focusedText(page)).toBe('=')
    // Invoice A's 10, then its 2: the price and the quantity of each node.
    for (const [def, typed] of [
      [SALE_PRICE, '=[@price]'],
      [SALE_QTY, '=[@price]*[@quantity]'],
    ] as const) {
      const value = values(page, def).locator('.block-editor-input').first()
      await pointAt(value, values(page, def).locator('.block-title-cell').first())
      await value.click()
      await expect.poll(() => typedText(page)).toBe(typed)
      if (def === SALE_PRICE) await page.keyboard.type('*')
    }
    await page.keyboard.press('Escape')
    await expect.poll(() => file(ws.dir)).toContain(SALE_FORMULA)
    await expect(computedOn(page, SALE_A, SALE_TOTAL)).toHaveText('20')
    await openOnHome(page, SALE_B)
    await expect(computedOn(page, SALE_B, SALE_TOTAL)).toHaveText('36')
  } finally {
    await ws.close()
  }
})

test('a property’s settings open in one invoice’s Properties only, and stay as each was left over a reload (backlog #1560)', async () => {
  // Both invoices hold a Total, so Total has a row in each one's Properties.
  const ws = await launchWith(SALES.replace(':quantity: 2\n', ':quantity: 2\n:total: 0\n').replace(':quantity: 3\n', ':quantity: 3\n:total: 0\n'))
  try {
    const { page } = ws
    const invoice = (nodeId: string) => page.locator(`.app-main .outline-item:has(> .outline-item-row[data-row-block-id="${nodeId}"])`).first()
    const totalBullet = (nodeId: string) =>
      invoice(nodeId).locator(`.property-table-key .outline-item-row[data-row-block-id="${SALE_TOTAL}"] .outline-item-bullet`).first()
    const settingsIn = (nodeId: string) => invoice(nodeId).locator('.settings-rows:not(.settings-rows--tag) .settings-row-label', { hasText: /^Type$/ })
    await openOnHome(page, SALE_A)
    await openOnHome(page, SALE_B)
    await expect(totalBullet(SALE_A)).toBeVisible()
    await expect(totalBullet(SALE_B)).toBeVisible()
    await expect(settingsIn(SALE_A)).toHaveCount(0)
    await expect(settingsIn(SALE_B)).toHaveCount(0)

    // Total opened on Invoice A: Invoice B's stays closed.
    await totalBullet(SALE_A).click()
    await expect(settingsIn(SALE_A)).toHaveCount(1)
    await page.waitForTimeout(300)
    await expect(settingsIn(SALE_B)).toHaveCount(0)

    // Opened on B too, then closed on A: B's stays open.
    await totalBullet(SALE_B).click()
    await expect(settingsIn(SALE_B)).toHaveCount(1)
    await totalBullet(SALE_A).click()
    await expect(settingsIn(SALE_A)).toHaveCount(0)
    await page.waitForTimeout(300)
    await expect(settingsIn(SALE_B)).toHaveCount(1)

    // A reload keeps each as it was left, as a row's own fold is kept: in the
    // window, never in the file.
    await page.reload()
    await page.waitForSelector('.sidebar-item-label', { timeout: 30_000 })
    await expect(totalBullet(SALE_B)).toBeVisible()
    await expect(settingsIn(SALE_B)).toHaveCount(1)
    await expect(settingsIn(SALE_A)).toHaveCount(0)
    expect(workspaceText(ws.dir)).not.toContain('propdef')
  } finally {
    await ws.close()
  }
})

test('a value a formula reads, typed, changes the value worked out; a formula reading itself is #REF!; both read only', async () => {
  await withSource(async (page) => {
    await openInvoice(page)
    const total = computed(page, TOTAL)
    await expect(total).toHaveText('36')
    await expect(total).toHaveAttribute('aria-readonly', 'true')
    await expect(total).toHaveAttribute('aria-label', 'Total: 36. Set by a formula.')
    await expect(total).toHaveAttribute('title', 'Set by a formula')

    const qty = values(page, QTY).locator('.block-editor-input').first()
    await qty.click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('4')
    await expect(total).toHaveText('48')

    const loop = computed(page, LOOP)
    await expect(loop).toHaveText('#REF!')
    await expect(loop).toHaveAttribute('data-formula-state', 'error')
    const words = (await loop.getAttribute('title')) ?? ''
    expect(words).not.toBe('Set by a formula')
    expect(await loop.getAttribute('aria-label')).toBe(`Loop: #REF!. ${words} Set by a formula.`)
    // Nothing to type into: no editor in the cell.
    await expect(page.locator(`.app-main .property-field-computed[data-field-property-id="${TOTAL}"] .block-editor-input`)).toHaveCount(0)
  })
})

test('= on an empty value makes it a formula, from the + row too; Backspace on its = makes it plain; a Date takes = as text', async () => {
  await withSource(async (page, ws) => {
    await openInvoice(page)
    // The + row: the key makes the value, and the value takes it as a formula.
    await openFieldFromTray(page, 'Note')
    await page.keyboard.type('=')
    const note = values(page, NOTE)
    await expect(note.locator('[data-glyph="formula"]')).toHaveCount(1)
    await expect.poll(() => focusedText(page)).toBe('=')
    await expect.poll(() => file(ws.dir)).toMatch(/=\n:KIND: formula\n/u)
    await page.keyboard.type('2*21')
    await page.keyboard.press('Escape')
    await expect(note.locator('.formula-rest .formula-value')).toHaveText('42')
    // No mismatch chip on a formula's text.
    await expect(page.locator('.app-main .property-value-type-mismatch')).toHaveCount(0)

    // Backspace on its lone `=` makes the value plain, and `=` again a formula.
    await note.locator('.formula-rest').click()
    for (let i = 0; i < 4; i++) await page.keyboard.press('Backspace')
    await expect.poll(() => focusedText(page)).toBe('=')
    await page.keyboard.press('Backspace')
    await expect(note.locator('[data-glyph="formula"]')).toHaveCount(0)
    await page.keyboard.type('=')
    await expect(note.locator('[data-glyph="formula"]')).toHaveCount(1)
    await page.keyboard.press('Escape')

    // A Date's + row: the key goes to its picker as text, and no formula is made.
    await openFieldFromTray(page, 'When')
    await page.keyboard.type('=')
    await expect(page.locator('input[aria-label="Type a date"]')).toHaveValue('=')
    await page.keyboard.press('Escape')
    expect((file(ws.dir).match(/:KIND: formula/gu) ?? []).length).toBe(3)
  })
})

test('the value worked out stands on the stored values’ baseline within 0.75 px, in both themes', async () => {
  await withSource(async (page) => {
    await openInvoice(page)
    await expect(computed(page, TOTAL)).toHaveText('36')
    await page.waitForTimeout(300)
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t)
      }, theme)
      await page.waitForTimeout(200)
      // Each value against its own name, on one line: the stored Price's
      // digits and the worked-out Total's stand alike.
      const line = (defId: string) => page.locator('.app-main .property-table-row', { has: page.locator(`[data-field-property-id="${defId}"]`) }).first()
      const stored = (await textInk(page, values(page, PRICE), '12')).bottom - (await textInk(page, line(PRICE).locator('.property-table-key'), 'rice')).bottom
      const worked =
        (await textInk(page, computed(page, TOTAL), '36')).bottom - (await textInk(page, line(TOTAL).locator('.property-table-key'), 'tota')).bottom
      const dy = worked - stored
      console.log(`the computed value's baseline, ${theme}: ${dy.toFixed(2)} px`)
      expect(Math.abs(dy), `${theme}: ${dy.toFixed(2)} px`).toBeLessThanOrEqual(0.75)
    }
  })
})

test('[@ in a formula value lists its node’s properties with their values; Enter and ] put them in, and the value works out', async () => {
  await withSource(async (page, ws) => {
    await openInvoice(page)
    await openFieldFromTray(page, 'Note')
    await page.keyboard.type('=')
    // The value becomes a formula, and its editor the formula's, before the brackets are typed.
    await expect(values(page, NOTE).locator('[data-glyph="formula"]')).toHaveCount(1)
    await page.keyboard.type('[@')
    await expect(option(page, 'Price').locator('.suggestion-row-value')).toHaveText('12')
    await expect(option(page, 'Qty').locator('.suggestion-row-value')).toHaveText('3')
    await expect(option(page, 'Total').locator('.suggestion-row-value')).toHaveText('36')
    // The value's own property is left out; the list is headed Properties.
    await expect(option(page, 'Note')).toHaveCount(0)
    await expect(page.locator('.formula-picker .formula-picker-label')).toHaveText(['Properties'])
    // ARIA: the listbox, and the editor pointing at the highlighted row.
    const editor = page.locator('.app-main .block-editor-input:focus')
    await expect(page.locator('.formula-picker [role="listbox"]')).toHaveAttribute('aria-label', 'Formula suggestions')
    await expect(editor).toHaveAttribute('aria-expanded', 'true')
    await expect(editor).toHaveAttribute('aria-activedescendant', (await options(page).first().getAttribute('id')) ?? '')
    await expect(options(page).first()).toHaveAttribute('aria-selected', 'true')

    await page.keyboard.press('Enter')
    await expect.poll(() => typedText(page)).toBe('=[@price]')
    await expect(page.locator('.formula-picker')).toHaveCount(0)
    await page.keyboard.type('*[@qty')
    await expect(options(page)).toHaveCount(1)
    await page.keyboard.type(']')
    await expect.poll(() => typedText(page)).toBe('=[@price]*[@qty]')
    await page.keyboard.press('Escape')
    await expect(values(page, NOTE).locator('.formula-rest .formula-value')).toHaveText('36')
    await expect.poll(() => file(ws.dir)).toContain(`=[@[[id:${PRICE}][price]]]*[@[[id:${QTY}][qty]]]`)
  })
})

test('a word in SUM( offers the tag it names with its count, and [ after the tag lists the tag’s properties', async () => {
  await withSource(async (page, ws) => {
    await gotoSection(page, 'Notebook')
    await page.locator(`.app-main .outline-item-row[data-row-block-id="${INVOICE}"] .block-editor-input`).first().click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.press('Enter')
    await page.keyboard.type('=SUM(invo')
    const tag = option(page, '#invoice')
    await expect(tag.locator('.suggestion-row-value')).toHaveText('1 node')
    await page.keyboard.press('Enter')
    await expect.poll(() => typedText(page)).toBe('=SUM(invoice')
    await page.keyboard.type('[')
    await expect(option(page, 'Total')).toHaveCount(1)
    await expect(option(page, 'Price')).toHaveCount(1)
    // A list's rows have no one value to show.
    await expect(option(page, 'Total').locator('.suggestion-row-value')).toHaveCount(0)
    // A ] on a name the list holds picks it, once the list has answered for the name.
    await page.keyboard.type('Total')
    await expect(options(page)).toHaveCount(1)
    await page.keyboard.type('])')
    await expect.poll(() => typedText(page)).toBe('=SUM(invoice[total])')
    await page.keyboard.press('Escape')
    await expect.poll(() => file(ws.dir)).toContain(`=SUM([[id:${TAG}][invoice]][[[id:${TOTAL}][total]]])`)
    await expect(page.locator('.app-main .formula-rest .formula-value', { hasText: /^36$/u })).toHaveCount(1)
  })
})

test('a property’s value in the picker stands on its title’s capitals within 0.75 px, in both themes', async () => {
  await withSource(async (page) => {
    await openInvoice(page)
    await openFieldFromTray(page, 'Note')
    await page.keyboard.type('=')
    await expect(values(page, NOTE).locator('[data-glyph="formula"]')).toHaveCount(1)
    await page.keyboard.type('[@')
    const total = option(page, 'Total')
    await expect(total.locator('.suggestion-row-value')).toHaveText('36')
    const centre = (ink: { top: number; bottom: number }) => (ink.top + ink.bottom) / 2
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t)
      }, theme)
      await page.waitForTimeout(300)
      const dy =
        centre(await textInk(page, total.locator('.suggestion-row-value'), '36')) - centre(await textInk(page, total.locator('.suggestion-row-title'), 'T'))
      console.log(`a property’s value against its title, ${theme}: ${dy.toFixed(2)} px`)
      expect(Math.abs(dy), `${theme}: ${dy.toFixed(2)} px`).toBeLessThanOrEqual(0.75)
    }
  })
})

// Show on a list (step 10, 2.16): a property set by a formula shows the value
// worked out for each row, and a value that is a formula its result; Sort and
// Group leave a property set by a formula out. A value it reads, typed on a
// row's page, shows in the list on the way back.
const INVOICES_LIST = id(40)
const INVOICE_2 = id(41)
/** Invoice 2's properties as its Properties outline writes them: a price, a qty, and a Note that is a formula. */
const OUTLINED =
  '***** Properties\n:PROPERTIES:\n:KIND: properties\n:END:\n' +
  `****** [[id:${PRICE}][price]]\n` +
  heading(7, '10', id(42)) +
  `****** [[id:${QTY}][qty]]\n` +
  heading(7, '4', id(43)) +
  `****** [[id:${NOTE}][note]]\n` +
  heading(7, `=[@[[id:${PRICE}][price]]]*2`, id(44), ':KIND: formula\n')
const SHOW_SOURCE = SOURCE.replace(
  heading(3, 'Invoice 1  :invoice:', INVOICE, ':price: 12\n:qty: 3\n'),
  heading(3, 'Invoices', INVOICES_LIST, ':SHOW: field total, field note\n') +
    heading(4, 'Invoice 1  :invoice:', INVOICE, ':price: 12\n:qty: 3\n') +
    heading(4, 'Invoice 2  :invoice:', INVOICE_2) +
    OUTLINED,
)
const detailsOf = (page: Page, blockId: string) => page.locator(`.app-main .outline-item-row[data-row-block-id="${blockId}"] .row-details`).first()

test('Show on a list draws a computed value and a formula value’s result; Sort and Group leave a computed property out', async () => {
  const ws = await launchWith(SHOW_SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.locator(`.app-main .outline-item-row[data-row-block-id="${INVOICES_LIST}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText(['Invoices'])
    // Invoice 1: Total 12 × 3, no Note. Invoice 2: Total 10 × 4, its Note 10 × 2.
    await expect(detailsOf(page, INVOICE)).toHaveText('36')
    await expect(detailsOf(page, INVOICE_2)).toHaveText('40 · 20')
    await expect(detailsOf(page, INVOICE_2)).toHaveAttribute('title', 'total: 40 · note: 20')

    // View…: Show keeps Total; Sort and Group offer every property the rows have but the two set by a formula.
    const title = page.locator('.app-main:not(.app-main--side) .hoist-title-wrapper')
    await title.hover()
    await title.locator('.page-view-button').click()
    const panel = page.locator('.page-view-options .view-panel')
    await expect(panel.getByLabel('Sort by').locator('option')).toHaveText([
      'Your order',
      'Text',
      'Date created',
      'Date edited',
      'amount',
      'note',
      'price',
      'qty',
      'when',
    ])
    await expect(panel.getByLabel('Group by').locator('option')).toHaveText(['None', 'amount', 'note', 'price', 'qty', 'when'])
    await expect(panel.getByRole('button', { name: 'Stop showing total' })).toBeVisible()
    await page.keyboard.press('Escape')

    // A qty typed under Invoice 2, opened in the list: its row shows the new Total.
    await page.locator(`.app-main .outline-item-row[data-row-block-id="${INVOICE_2}"] .outline-item-bullet`).first().click()
    const qty = values(page, QTY).locator('.block-editor-input').first()
    await qty.click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('5')
    await expect(computed(page, TOTAL)).toHaveText('50')
    await page.keyboard.press('Escape')
    await expect(detailsOf(page, INVOICE_2)).toHaveText('50 · 20')
  } finally {
    await ws.close()
  }
})
