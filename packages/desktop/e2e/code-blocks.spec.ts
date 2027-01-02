// Code blocks (C3, docs/plans/code-and-type.md), in the packaged app.
//
// A code block is a row of kind `code` whose text is its code, written as an
// Org source block under an empty heading. ``` on an empty row makes one;
// Enter adds a line with the line's indent, Tab and Shift+Tab indent, and
// Cmd+Enter leaves for a new row. The code is coloured through the browser's
// highlight API, its language detected or picked, a button copies it, and the
// menu turns rows into code and code into rows, each one undo step.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { lineEndKey } from './line-keys.js'
import { present } from '@aleph/shared'
import { drawer } from '../test-support/org-headings.js'
import { colourDistance, inkColour, textClip, type Rgb } from './ink.js'

const LAST = '00000000-0000-0000-0000-0000000000c3'

const TREE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** first [[id:${LAST}][last]] row
${drawer('00000000-0000-0000-0000-0000000000c1')}***
${drawer('00000000-0000-0000-0000-0000000000c2', ':KIND: code\n')}#+begin_src python
def greet(name):
    """Say hello."""

    return f"hello, {name}"
#+end_src
*** last
${drawer(LAST)}`

const GREET = 'def greet(name):\n    """Say hello."""\n\n    return f"hello, {name}"'

const codeRows = (page: Page) => page.locator('.block-editor-input[data-code]')
const row = (page: Page, start: string) =>
  page.locator('.block-editor-input:not([data-code])', { hasText: new RegExp(`^${start}`) }).first()

/** The workspace file without the drawers' own lines. */
const file = (dir: string) =>
  workspaceText(dir)
    .split('\n')
    .filter((l) => !/^:(ID|CREATED|UPDATED|PROPERTIES|END):/.test(l))
    .join('\n')

/** The focused editor: whether it is code, its text, and the caret's offset. */
async function focused(page: Page) {
  return page.evaluate(() => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const el = document.activeElement as HTMLElement
    const sel = inPage(getSelection())
    const pre = document.createRange()
    pre.selectNodeContents(el)
    pre.setEnd(inPage(sel.focusNode), sel.focusOffset)
    return { code: el.hasAttribute('data-code'), text: el.textContent, caret: pre.toString().length }
  })
}

async function caretTo(page: Page, offset: number) {
  await page.evaluate((offset) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const el = document.activeElement as HTMLElement
    const r = document.createRange()
    r.setStart(inPage(el.firstChild), offset)
    inPage(getSelection()).removeAllRanges()
    inPage(getSelection()).addRange(r)
  }, offset)
}

test('``` makes a code block: lines, indent, Cmd+Enter out, and the file reads back the same', async () => {
  const ws = await launchWith(TREE)
  let page = ws.page
  try {
    await gotoSection(page, 'Notebook')
    await row(page, 'first').click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await focused(page)).text).toBe('')
    await page.keyboard.type('```')
    await expect.poll(async () => (await focused(page)).code).toBe(true)

    await page.keyboard.type('def f(x):')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab')
    await page.keyboard.type('if x:')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab')
    await page.keyboard.type('return 1')
    await page.keyboard.press('Enter')
    // A line of indent alone is left empty: no trailing spaces.
    await page.keyboard.press('Enter')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.type('y')
    expect(await focused(page)).toEqual({ code: true, text: 'def f(x):\n  if x:\n    return 1\n\n  y', caret: 35 })

    // Cmd+Enter leaves for a new row after the block.
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect.poll(async () => (await focused(page)).code).toBe(false)
    await page.keyboard.type('after')
    await expect.poll(() => file(ws.dir)).toContain(
      '*** \n:KIND: code\n#+begin_src\ndef f(x):\n  if x:\n    return 1\n\n  y\n#+end_src\n*** after\n',
    )

    page = await ws.reopen()
    await gotoSection(page, 'Notebook')
    await expect(codeRows(page)).toHaveText(['def f(x):\n  if x:\n    return 1\n\n  y', GREET])
  } finally {
    await ws.close()
  }
})

test('the caret walks the lines, empty ones too, and ↑/↓ leave from the first and last', async () => {
  const ws = await launchWith(TREE)
  const page = ws.page
  try {
    await gotoSection(page, 'Notebook')
    await codeRows(page).first().click()
    // One caret top per line start, the empty line's included.
    const tops: number[] = []
    for (const start of [0, 17, 38, 39]) {
      await caretTo(page, start)
      await page.waitForTimeout(80)
      tops.push(await page.evaluate(() => { const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; return inPage(document.querySelector<HTMLElement>('.drawn-caret')).getBoundingClientRect().top }))
    }
    for (let i = 1; i < tops.length; i++) expect(present(tops[i]) - present(tops[i - 1])).toBeGreaterThan(15)

    await caretTo(page, 2)
    const offsets: number[] = []
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('ArrowDown')
      offsets.push((await focused(page)).caret)
    }
    expect(offsets).toEqual([19, 38, 41])
    await page.keyboard.press('ArrowDown')
    await expect.poll(async () => (await focused(page)).text).toBe('last')
    await page.keyboard.press('ArrowUp')
    await expect.poll(async () => (await focused(page)).code).toBe(true)
  } finally {
    await ws.close()
  }
})

test('the code is coloured; its language is detected, picked and written; the copy button copies it', async () => {
  const ws = await launchWith(TREE)
  const page = ws.page
  try {
    await gotoSection(page, 'Notebook')
    await codeRows(page).first().waitFor()
    const sizes = await page.evaluate(() => Object.fromEntries([...CSS.highlights.entries()].map(([k, v]) => [k, v.size])))
    expect(sizes['code-keyword']).toBeGreaterThan(0)
    expect(sizes['code-string']).toBeGreaterThan(0)
    expect(sizes['code-title']).toBe(1)
    // And they paint: a keyword's letters take the keyword's colour, which the rule gives the editor that holds
    // the code (`[data-code]::highlight(code-keyword)`) and the code's text takes from it.
    const code = codeRows(page).first()
    const keyword = await code.evaluate((el): Rgb => {
      const probe = document.createElement('span')
      probe.style.color = 'var(--code-keyword)'
      el.parentElement?.append(probe)
      const css = getComputedStyle(probe).color
      probe.remove()
      // The colour in sRGB's bytes, as the screenshot holds it: a canvas resolves any notation.
      const g = new OffscreenCanvas(1, 1).getContext('2d')
      if (g === null) throw new Error('no canvas')
      g.fillStyle = css
      g.fillRect(0, 0, 1, 1)
      const d = g.getImageData(0, 0, 1, 1).data
      return [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0]
    })
    const def = await inkColour(page, await textClip(code, 'def'))
    expect(colourDistance(def, keyword), `"def" draws ${def.join(', ')}, the keyword's colour is ${keyword.join(', ')}`).toBeLessThan(0.05)

    await codeRows(page).first().hover()
    const language = page.locator('.code-block-language').first()
    await expect(language).toHaveText('Python')
    await language.click()
    await page.locator('.code-language-menu .app-menu-item', { hasText: /^Shell$/ }).click()
    await expect(language).toHaveText('Shell')
    await expect.poll(() => file(ws.dir)).toContain('#+begin_src sh\ndef greet(name):')
    // Auto: the header names none, and the code reads as Python again.
    await codeRows(page).first().hover()
    await language.click()
    await page.locator('.code-language-menu .app-menu-item', { hasText: /^Auto$/ }).click()
    await expect(language).toHaveText('Pythonauto')
    await expect.poll(() => file(ws.dir)).toContain('#+begin_src\ndef greet(name):')

    await ws.app.evaluate(({ clipboard }) => { clipboard.clear() })
    await codeRows(page).first().hover()
    await page.locator('.code-block-copy').first().click()
    await expect.poll(() => ws.app.evaluate(({ clipboard }) => clipboard.readText())).toBe(GREET)
    await expect(page.locator('.code-block-copy').first()).toHaveAttribute('title', 'Code copied')
  } finally {
    await ws.close()
  }
})

test('the menu turns a row into code and code into rows, each one undo step', async () => {
  const ws = await launchWith(TREE)
  const page = ws.page
  try {
    await gotoSection(page, 'Notebook')
    await row(page, 'first').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Turn into code block' }).click()
    // A link reads as its label.
    await expect(codeRows(page)).toHaveText(['first last row', GREET])
    await page.keyboard.press('ControlOrMeta+z')
    await expect(codeRows(page)).toHaveText([GREET])
    await expect(row(page, 'first')).toHaveText('first last row')

    await codeRows(page).first().click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Turn into text' }).click()
    await expect(codeRows(page)).toHaveCount(0)
    await expect(page.locator('.block-editor-input')).toHaveText([
      'first last row',
      'def greet(name):',
      '"""Say hello."""',
      'return f"hello, {name}"',
      'last',
    ])
    await page.keyboard.press('ControlOrMeta+z')
    await expect(codeRows(page)).toHaveText([GREET])
    await expect.poll(() => file(ws.dir)).toContain('#+begin_src python\ndef greet(name):')
  } finally {
    await ws.close()
  }
})

test('Backspace in an empty code block makes it a plain row; undo brings the code back', async () => {
  const ws = await launchWith(TREE)
  const page = ws.page
  try {
    await gotoSection(page, 'Notebook')
    await codeRows(page).first().click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press('Backspace')
    expect(await focused(page)).toEqual({ code: true, text: '', caret: 0 })
    await page.keyboard.press('Backspace')
    await expect.poll(async () => (await focused(page)).code).toBe(false)
    await page.keyboard.press('ControlOrMeta+z')
    await page.keyboard.press('ControlOrMeta+z')
    await expect(codeRows(page)).toHaveText([GREET])
  } finally {
    await ws.close()
  }
})

// #1307: a load read a link written inside a code block's code, found no
// heading for its id and made a row of it in the Library. The code is code:
// the writer reads no link in it, so the load reads none either.
test('a link in code to an id with no heading makes no Library row, at an open or after a save', async () => {
  const GONE = '00000000-0000-0000-0000-0000000000ee'
  const tree = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** first
${drawer('00000000-0000-0000-0000-0000000000c1')}***
${drawer('00000000-0000-0000-0000-0000000000c2', ':KIND: code\n')}#+begin_src org
see [[id:${GONE}][Vanished day]]
#+end_src
** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Kept note
${drawer('00000000-0000-0000-0000-0000000000c4')}`
  const ws = await launchWith(tree)
  let page = ws.page
  const inLibrary = (p: Page) => p.locator('.app-main .block-editor-input:not([data-code])', { hasText: 'Vanished day' })
  const heading = (dir: string) => /^\*+ .*Vanished day/m.test(workspaceText(dir))
  try {
    await gotoSection(page, 'Library')
    await expect(page.locator('.app-main .block-editor-input', { hasText: 'Kept note' })).toBeVisible()
    await expect(inLibrary(page)).toHaveCount(0)

    // A save writes the index's rows: a Library row made at the open would reach the file now.
    await gotoSection(page, 'Notebook')
    await row(page, 'first').click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.type(' saved')
    await expect.poll(() => file(ws.dir)).toContain('*** first saved\n')
    expect(heading(ws.dir)).toBe(false)
    expect(file(ws.dir)).toContain('see [[id:' + GONE + '][Vanished day]]')

    // And a second load of the saved files.
    page = await ws.reopen()
    await gotoSection(page, 'Library')
    await expect(page.locator('.app-main .block-editor-input', { hasText: 'Kept note' })).toBeVisible()
    await expect(inLibrary(page)).toHaveCount(0)
    expect(heading(ws.dir)).toBe(false)
  } finally {
    await ws.close()
  }
})
