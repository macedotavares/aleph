// Titles as rows (O4, [243–244]): the hoisted title is reachable with the
// arrow keys, and its right-click menu is the row's menu — the same
// component, acting on the block's row in the parent view.

import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG, workspaceText } from './workspace.js'
import type { Page } from 'playwright'
import { withoutPropertyDrawers } from '../test-support/org-text.js'
import { present } from '@aleph/shared'
import { drawer } from '../test-support/org-headings.js'
import { rowWithText } from './rows.js'

const SHELF = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Reading list
**** Dune
**** Hyperion
*** Ideas
*** Lonely
**** Only child
`

const org = (dir: string) => workspaceText(dir)

const text = (page: Page, title: string) => rowWithText(page, title).locator('.block-editor-input').first()
const title = (page: Page) => page.locator('.hoist-title')

async function hoist(page: Page, name: string) {
  await rowWithText(page, name).locator('.outline-item-bullet').first().dblclick()
  await expect(title(page)).toHaveText(name)
  await page.waitForTimeout(400)
}

/** Ideas hoisted by Cmd+. from its row in the Notebook, the caret in its title. */
async function hoistIdeasByKey(page: Page) {
  await gotoSection(page, 'Notebook')
  await text(page, 'Ideas').click()
  await page.keyboard.press('ControlOrMeta+.')
  await expect(title(page)).toHaveText('Ideas')
  await expect.poll(() => focused(page)).toBe('title:Ideas')
}

/** The node titled `node` hoisted from the Notebook, and `item` picked from its title's menu. */
async function fromTheTitlesMenu(page: Page, node: string, item: string) {
  await gotoSection(page, 'Notebook')
  await hoist(page, node)
  await title(page).click({ button: 'right' })
  await page.locator('.block-context-menu-item', { hasText: item }).click()
}

/** What the focused element is: the title, a row's text, or something else. */
async function focused(page: Page): Promise<string> {
  return page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null
    if (!a || a === document.body) return 'body'
    if (a.classList.contains('hoist-title')) return `title:${a.textContent}`
    if (a.classList.contains('block-editor-input')) return `row:${a.textContent}`
    if (a.classList.contains('outline-item-add-row')) return 'add-row'
    return a.tagName
  })
}

/** The caret's x, from the character after it (or before it, at the end). */
async function caretX(page: Page): Promise<number> {
  return page.evaluate(() => {
    const inPage = <T>(v: T | null | undefined): T => {
      if (v === null || v === undefined) throw new Error('expected a value')
      return v
    }
    const sel = inPage(window.getSelection())
    const node = inPage(sel.focusNode)
    const r = document.createRange()
    if (node.nodeType === Node.TEXT_NODE && sel.focusOffset < (node as Text).length) {
      r.setStart(node, sel.focusOffset)
      r.setEnd(node, sel.focusOffset + 1)
      return inPage(r.getClientRects()[0]).left
    }
    r.setStart(node, sel.focusOffset)
    return r.getClientRects()[0]?.left ?? -1
  })
}

async function menuEntries(page: Page): Promise<string[]> {
  await expect(page.locator('.block-context-menu')).toBeVisible()
  const entries = await page.locator('.block-context-menu-item').allInnerTexts()
  await page.keyboard.press('Escape')
  await expect(page.locator('.block-context-menu')).toHaveCount(0)
  return entries.map((e) => e.trim())
}

test('ArrowUp from the first row reaches the title, and ArrowDown comes back', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await hoist(page, 'Reading list')

    // A click right of the text leaves the caret at the end of "Dune".
    await text(page, 'Dune').click()
    const from = await caretX(page)
    await page.keyboard.press('ArrowUp')
    expect(await focused(page)).toBe('title:Reading list')

    // The title is an editor like any row, and the caret kept its x, in the
    // title's larger type (it is placed a frame after focus, as between
    // rows).
    await expect.poll(async () => Math.abs((await caretX(page)) - from)).toBeLessThan(12)

    // Nothing above the title: ArrowUp takes the caret to the start of the
    // text, as the Mac does.
    await page.keyboard.press('ArrowUp')
    expect(await focused(page)).toBe('title:Reading list')
    await page.keyboard.type('-')
    await expect(title(page)).toHaveText('-Reading list')

    await page.keyboard.press('ArrowDown')
    expect(await focused(page)).toBe('row:Dune')
    await page.keyboard.press('ArrowDown')
    expect(await focused(page)).toBe('row:Hyperion')

    await expect.poll(() => withoutPropertyDrawers(org(ws.dir))).toContain('*** -Reading list\n**** Dune')
  } finally {
    await ws.close()
  }
})

test('under a childless title, ArrowDown reaches the + and typing starts the first row', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await hoistIdeasByKey(page)

    await page.keyboard.press('ArrowDown')
    expect(await focused(page)).toBe('add-row')
    // Arriving writes nothing.
    await expect(page.locator('.app-main .outline-item-row[data-row-key]')).toHaveCount(0)

    await page.keyboard.press('ArrowUp')
    expect(await focused(page)).toBe('title:Ideas')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.type('first thought')
    await expect(text(page, 'first thought')).toBeVisible()
    expect(await focused(page)).toBe('row:first thought')
    // Leaving the row flushes its text.
    await page.keyboard.press('Escape')
    await expect.poll(() => withoutPropertyDrawers(org(ws.dir))).toContain('*** Ideas\n**** first thought')
  } finally {
    await ws.close()
  }
})

test('Backspace at the start of the first row leaves the title alone', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await hoist(page, 'Reading list')

    await text(page, 'Dune').click()
    // Caret at the start of the row. (Home does not move it on macOS.)
    await text(page, 'Dune').evaluate((el) => {
      const inPage = <T>(v: T | null | undefined): T => {
        if (v === null || v === undefined) throw new Error('expected a value')
        return v
      }
      const range = document.createRange()
      range.setStart(el.firstChild ?? el, 0)
      range.collapse(true)
      const sel = inPage(window.getSelection())
      sel.removeAllRanges()
      sel.addRange(range)
    })
    await page.keyboard.press('Backspace')
    await page.waitForTimeout(600)

    await expect(title(page)).toHaveText('Reading list')
    await expect(text(page, 'Dune')).toBeVisible()
    expect(withoutPropertyDrawers(org(ws.dir))).toContain('*** Reading list\n**** Dune\n**** Hyperion')
  } finally {
    await ws.close()
  }
})

test('deleting the only row leaves the caret in the title', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await hoist(page, 'Lonely')

    // A click right of the text leaves the caret at its end.
    await text(page, 'Only child').click()
    for (const key of Array.from('Only child', () => 'Backspace')) await page.keyboard.press(key)
    // Backspace on the empty row deletes it.
    await page.keyboard.press('Backspace')
    await expect(page.locator('.app-main .outline-item-row[data-row-key]')).toHaveCount(0)
    await expect.poll(() => focused(page)).toBe('title:Lonely')

    // And the caret is live: typing lands in the title.
    await page.keyboard.type('!')
    await expect(title(page)).toHaveText('Lonely!')
  } finally {
    await ws.close()
  }
})

test('Cmd+. hoists with the caret in the title; Cmd+Shift+. returns to the row', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await hoistIdeasByKey(page)

    await page.keyboard.press('ControlOrMeta+Shift+.')
    await expect(title(page)).toHaveCount(0)
    await expect.poll(() => focused(page)).toBe('row:Ideas')
  } finally {
    await ws.close()
  }
})

test("the title's menu is the row's menu", async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await rowWithText(page, 'Reading list').click({ button: 'right' })
    const rowEntries = await menuEntries(page)
    expect(rowEntries).toContain('Move to…')
    expect(rowEntries).toContain('Delete block')

    await hoist(page, 'Reading list')
    await title(page).click({ button: 'right' })
    expect(await menuEntries(page)).toEqual(rowEntries)
  } finally {
    await ws.close()
  }
})

test('Attach file… from the title appends the file to the title, as from the row', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    const file = join(ws.dir, 'cover.txt')
    writeFileSync(file, 'a cover')
    // The native picker can't be driven; its answer can.
    await ws.app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
    }, file)
    await gotoSection(page, 'Notebook')
    await hoist(page, 'Reading list')
    await title(page).click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Attach file…' }).click()
    await expect(title(page).locator('.file-chip-label')).toHaveText('cover.txt')
    await expect.poll(() => org(ws.dir)).toContain('Reading list [[file:assets/cover.txt][cover.txt]]')
  } finally {
    await ws.close()
  }
})

test('Move to… from the title moves the block, and the breadcrumbs follow it', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await fromTheTitlesMenu(page, 'Reading list', 'Move to…')
    await expect(page.locator('.picker-search')).toBeFocused()
    await page.keyboard.type('Ideas')
    await expect(page.locator('.picker-item .suggestion-row-title')).toHaveText(['Ideas'])
    await page.keyboard.press('Enter')

    await expect(page.locator('.breadcrumb-bar')).toContainText('Ideas')
    await expect(title(page)).toHaveText('Reading list')
    await expect.poll(() => withoutPropertyDrawers(org(ws.dir))).toContain('*** Ideas\n**** Reading list\n***** Dune')
  } finally {
    await ws.close()
  }
})

test('Delete from the title returns to the parent, and undo brings it back', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await fromTheTitlesMenu(page, 'Reading list', 'Delete block')

    await expect(title(page)).toHaveCount(0)
    await expect(text(page, 'Ideas')).toBeVisible()
    await expect(rowWithText(page, 'Reading list')).toHaveCount(0)
    await page.waitForTimeout(1200)
    expect(org(ws.dir)).not.toContain('Reading list')

    await page.mouse.click(1200, 900)
    await page.keyboard.press('ControlOrMeta+z')
    await expect(text(page, 'Reading list')).toBeVisible()
    await expect.poll(() => withoutPropertyDrawers(org(ws.dir))).toContain('*** Reading list\n**** Dune\n**** Hyperion')
  } finally {
    await ws.close()
  }
})

test('Put under a new row from the title keeps the page, and its path runs through the new row', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await hoist(page, 'Reading list')
    const crumbs = page.locator('.breadcrumb-bar .crumb')
    const before = await crumbs.count()
    await title(page).click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Put under a new row' }).click()

    await expect(title(page)).toHaveText('Reading list')
    await expect(text(page, 'Dune')).toBeVisible()
    await expect.poll(() => withoutPropertyDrawers(org(ws.dir))).toMatch(/\*\*\* ?\n\*\*\*\* Reading list\n\*\*\*\*\* Dune\n\*\*\*\*\* Hyperion\n\*\*\* Ideas/)
    // One crumb more: the new row stands between the Notebook and the page.
    await expect(crumbs).toHaveCount(before + 1)
  } finally {
    await ws.close()
  }
})

test('Unwrap from the title lifts its rows into its place, and the page goes to its parent', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await fromTheTitlesMenu(page, 'Reading list', 'Unwrap')

    await expect(title(page)).toHaveCount(0)
    await expect(text(page, 'Dune')).toBeVisible()
    await expect(rowWithText(page, 'Reading list')).toHaveCount(0)
    await expect.poll(() => withoutPropertyDrawers(org(ws.dir))).toContain('** Home\n*** Dune\n*** Hyperion\n*** Ideas')
  } finally {
    await ws.close()
  }
})

test('Add tag from the title opens the tag input beside the title', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await fromTheTitlesMenu(page, 'Ideas', 'Add tag')
    const input = page.locator('.hoist-title-tags .block-tag-input')
    await expect(input).toBeFocused()
    await page.keyboard.type('someday')
    await page.keyboard.press('Enter')

    await expect(input).toHaveCount(0)
    await expect(page.locator('.hoist-title-tags .block-tag-name')).toHaveText(['someday'])
    // The title's text is untouched: the tag is not typed into it.
    await expect(title(page)).toHaveText('Ideas')
    await expect.poll(() => org(ws.dir)).toMatch(/\*\*\* Ideas\s+:someday:/)
  } finally {
    await ws.close()
  }
})

test("a tag's title asks before deleting the tag", async () => {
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

    await title(page).click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Delete block' }).click()
    const dialog = page.locator('.confirm-dialog')
    await expect(dialog).toContainText('Delete task?')
    await dialog.getByRole('button', { name: 'Delete tag' }).click()

    // Back on the Tags page, with the tag gone.
    await expect(title(page)).toHaveCount(0)
    await expect(page.locator('.block-editor-input', { hasText: /^task$/ })).toHaveCount(0)
    await gotoSection(page, 'Library')
    await expect(page.locator('.block-tag-name', { hasText: 'task' })).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('Turn into from the title: a search node, then a plain block again', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await fromTheTitlesMenu(page, 'Ideas', 'Turn into search node')
    await expect(page.locator('.search-setup-panel')).toBeVisible()
    await expect.poll(() => org(ws.dir)).toMatch(/\*\*\* Ideas\n:PROPERTIES:\n(?:.*\n)*?:KIND: search/)

    await title(page).click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Turn into plain block' }).click()
    await expect(page.locator('.search-setup-panel')).toHaveCount(0)
    await expect(title(page)).toHaveText('Ideas')
    await page.waitForTimeout(1200)
    expect(org(ws.dir)).not.toContain(':KIND: search')
  } finally {
    await ws.close()
  }
})

test('a click on the title’s line past its end puts the caret at the end', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await hoist(page, 'Ideas')
    const box = present(await title(page).boundingBox())
    // Well right of the text, on the title's line.
    await page.mouse.click(box.x + box.width + 200, box.y + box.height / 2)
    await expect.poll(() => focused(page)).toBe('title:Ideas')
    await page.keyboard.type(' and more')
    await expect(title(page)).toHaveText('Ideas and more')
  } finally {
    await ws.close()
  }
})

test('ArrowDown on the last row takes the caret to its end before leaving', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await hoist(page, 'Reading list')
    await text(page, 'Hyperion').click()
    // Caret after "Hy".
    await page.evaluate(() => {
      const inPage = <T>(v: T | null | undefined): T => {
        if (v === null || v === undefined) throw new Error('expected a value')
        return v
      }
      const el = document.activeElement as HTMLElement
      const range = document.createRange()
      range.setStart(inPage(el.firstChild), 2)
      range.collapse(true)
      const sel = inPage(window.getSelection())
      sel.removeAllRanges()
      sel.addRange(range)
    })
    await page.keyboard.press('ArrowDown')
    expect(await focused(page)).toBe('row:Hyperion')
    await page.keyboard.type('!')
    await expect(text(page, 'Hyperion!')).toBeVisible()
    // A row with one below still leaves at once.
    await text(page, 'Dune').click()
    await page.keyboard.press('ArrowDown')
    expect(await focused(page)).toBe('row:Hyperion!')
  } finally {
    await ws.close()
  }
})
