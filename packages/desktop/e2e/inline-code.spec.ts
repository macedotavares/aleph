// Inline code (C2, docs/plans/code-and-type.md), in the packaged app.
//
// Backticks typed around text make code, saved as Org's `~code~`. The code's
// two backticks stay in the editor, hidden, as its side padding: the caret
// stops inside and outside each edge, and what is typed there lands on its
// side. Backspace and Delete never delete a mark alone; Cmd+E toggles code;
// Enter keeps each half code; a copy holds the backticks; inside code no
// menu opens; a composition beside a mark shows; and the file reads back
// the same.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-10-05 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

const TREE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** first
${drawer('00000000-0000-0000-0000-0000000000c1')}*** run npm now
${drawer('00000000-0000-0000-0000-0000000000c2')}*** a ~npm~ b
${drawer('00000000-0000-0000-0000-0000000000c3')}*** =verbatim= by Emacs
${drawer('00000000-0000-0000-0000-0000000000c4')}`

const row = (page: Page, start: string) =>
  page.locator('.block-editor-input', { hasText: new RegExp(`^${start}`) }).first()

const headings = (dir: string) =>
  workspaceText(dir).split('\n').filter((l) => l.startsWith('*** '))

/** The focused editor's HTML and the caret's offset in its text. */
async function state(page: Page) {
  return page.evaluate(() => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const el = document.activeElement as HTMLElement
    const sel = inPage(getSelection())
    const pre = document.createRange()
    pre.selectNodeContents(el)
    pre.setEnd(inPage(sel.focusNode), sel.focusOffset)
    return { html: el.innerHTML, text: el.textContent ?? '', caret: pre.toString().length }
  })
}

/** Put the caret at `offset` in the focused editor's text, the first text node that reaches it. */
async function caretTo(page: Page, offset: number) {
  await page.evaluate((offset) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const el = document.activeElement as HTMLElement
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    let left = offset
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const len = inPage(n.textContent).length
      if (left <= len) {
        const r = document.createRange()
        r.setStart(n, left)
        inPage(getSelection()).removeAllRanges()
        inPage(getSelection()).addRange(r)
        return
      }
      left -= len
    }
  }, offset)
}

const code = (inner: string) =>
  `<code class="inline-code"><span class="code-mark">\`</span>${inner}<span class="code-mark">\`</span></code>`

test('backticks make code, saved as ~code~, and the file reads back the same', async () => {
  const ws = await launchWith(TREE)
  let page = ws.page
  try {
    await gotoSection(page, 'Notebook')
    await row(page, 'first').click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.type(' run `npm install`now')
    const typed = await state(page)
    expect(typed.html).toBe(`first run ${code('npm install')} now`)
    // The row typed before C2 with `=…=` from Emacs reads as code too.
    await expect(row(page, '`verbatim`').locator('code.inline-code')).toHaveCount(1)
    await expect.poll(() => headings(ws.dir)).toContain('*** first run ~npm install~ now')

    page = await ws.reopen()
    await gotoSection(page, 'Notebook')
    expect(await row(page, 'first').innerHTML()).toBe(`first run ${code('npm install')} now`)
    expect(await row(page, '`verbatim`').innerHTML()).toBe(
      '<code class="inline-code" data-mark="="><span class="code-mark">`</span>verbatim<span class="code-mark">`</span></code> by Emacs',
    )
  } finally {
    await ws.close()
  }
})

test('the closing backtick adds a space after the code, and the next word starts after it', async () => {
  const ws = await launchWith(TREE)
  const page = ws.page
  try {
    await gotoSection(page, 'Notebook')
    await row(page, 'first').click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.type(' a `code`')
    // The space is there in the frame the backtick lands, the caret after it.
    const closed = await state(page)
    expect(closed.html).toBe(`first a ${code('code')} `)
    expect(closed.caret).toBe('first a `code` '.length)
    await page.keyboard.type('word')
    const typed = await state(page)
    expect(typed.html).toBe(`first a ${code('code')} word`)
    expect(typed.caret).toBe('first a `code` word'.length)
    await expect.poll(() => headings(ws.dir)).toContain('*** first a ~code~ word')

    // Backspace takes the space and keeps the code closed.
    await caretTo(page, 'first a `code` '.length)
    await page.keyboard.press('Backspace')
    const back = await state(page)
    expect(back.html).toBe(`first a ${code('code')}word`)
    expect(back.caret).toBe('first a `code`'.length)
    await expect.poll(() => headings(ws.dir)).toContain(`*** first a ~code~${'\u200B'}word`)

    // A space already after the caret is the only one: no second is added.
    await row(page, 'run npm now').click()
    await caretTo(page, 4)
    await page.keyboard.type('`')
    await caretTo(page, 8)
    await page.keyboard.type('`')
    const spaced = await state(page)
    expect(spaced.html).toBe(`run ${code('npm')} now`)
    expect(spaced.caret).toBe('run `npm`'.length)
  } finally {
    await ws.close()
  }
})

test('a space typed right after the closing backtick is the one the code already has', async () => {
  const ws = await launchWith(TREE)
  const page = ws.page
  try {
    await gotoSection(page, 'Notebook')
    await row(page, 'first').click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.type(' a `code`')
    await page.keyboard.type(' ')
    const spaced = await state(page)
    expect(spaced.html).toBe(`first a ${code('code')} `)
    expect(spaced.caret).toBe('first a `code` '.length)
    await page.keyboard.type('word')
    const typed = await state(page)
    expect(typed.html).toBe(`first a ${code('code')} word`)
    await expect.poll(() => headings(ws.dir)).toContain('*** first a ~code~ word')

    // A letter between ends the window: the space after it is typed as is.
    await page.keyboard.type(' `x`')
    await page.keyboard.type('y')
    await page.keyboard.type(' ')
    expect((await state(page)).text).toBe('first a `code` word `x` y ')
    // So does a second space.
    await page.keyboard.type('`z`')
    await page.keyboard.type('  ')
    expect((await state(page)).text).toBe('first a `code` word `x` y `z`  ')
  } finally {
    await ws.close()
  }
})

test('the caret stops inside and outside each edge, and typing lands on its side', async () => {
  const ws = await launchWith(TREE)
  const page = ws.page
  try {
    await gotoSection(page, 'Notebook')
    await row(page, 'a ').click()
    // "a `npm` b": 2 before the code, 3 inside its start, 6 inside its end, 7 after it.
    const xs: number[] = []
    for (const at of [2, 3, 6, 7]) {
      await caretTo(page, at)
      await page.waitForTimeout(80)
      xs.push(await page.evaluate(() => { const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; return inPage(document.querySelector<HTMLElement>('.drawn-caret')).getBoundingClientRect().left }))
    }
    // Each mark is a step of its own, about 3px (`--tracking-code-mark`).
    expect(present(xs[1]) - present(xs[0])).toBeGreaterThan(1.5)
    expect(present(xs[3]) - present(xs[2])).toBeGreaterThan(1.5)

    const cases: Array<[number, string]> = [
      [2, `a X${code('npm')} b`],
      [3, `a ${code('Xnpm')} b`],
      [6, `a ${code('npmX')} b`],
      [7, `a ${code('npm')}X b`],
    ]
    for (const [at, html] of cases) {
      await caretTo(page, at)
      await page.keyboard.type('X')
      expect((await state(page)).html, `typed at ${at}`).toBe(html)
      await page.keyboard.press('Backspace')
      expect((await state(page)).html, `undone at ${at}`).toBe(`a ${code('npm')} b`)
    }

    // Arrows step across the marks one at a time.
    await caretTo(page, 2)
    const offsets: number[] = []
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('ArrowRight')
      offsets.push((await state(page)).caret)
    }
    expect(offsets).toEqual([3, 4, 5, 6, 7, 8])
  } finally {
    await ws.close()
  }
})

test('Backspace and Delete never delete a mark alone', async () => {
  const ws = await launchWith(TREE)
  const page = ws.page
  try {
    await gotoSection(page, 'Notebook')
    await row(page, 'a ').click()
    await caretTo(page, 7)
    await page.keyboard.press('Backspace')
    expect((await state(page)).html).toBe(`a ${code('np')} b`)
    await caretTo(page, 2)
    await page.keyboard.press('Delete')
    expect((await state(page)).html).toBe(`a ${code('p')} b`)
    // The last character takes the code with it.
    await caretTo(page, 4)
    await page.keyboard.press('Backspace')
    const left = await state(page)
    expect(left.html).toBe('a  b')
    expect(left.caret).toBe(2)
  } finally {
    await ws.close()
  }
})

test('Cmd+E makes a selection code and back, a step of its own', async () => {
  const ws = await launchWith(TREE)
  const page = ws.page
  try {
    await gotoSection(page, 'Notebook')
    await row(page, 'run npm now').click()
    await page.evaluate(() => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const t = inPage(inPage(document.activeElement).firstChild)
      const r = document.createRange()
      r.setStart(t, 4)
      r.setEnd(t, 7)
      inPage(getSelection()).removeAllRanges()
      inPage(getSelection()).addRange(r)
    })
    await page.keyboard.press('ControlOrMeta+e')
    expect((await state(page)).html).toBe(`run ${code('npm')} now`)
    expect(await page.evaluate(() => { const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; return inPage(getSelection()).toString() })).toBe('npm')
    await expect.poll(() => headings(ws.dir)).toContain('*** run ~npm~ now')

    // With the caret in the code, it goes back to text.
    await caretTo(page, 6)
    await page.keyboard.press('ControlOrMeta+e')
    expect((await state(page)).html).toBe('run npm now')
    await page.keyboard.press('ControlOrMeta+z')
    await expect(row(page, 'run ')).toHaveText('run `npm` now')
    // Outside code with nothing selected, the row rings its bell.
    await row(page, 'first').click()
    await page.keyboard.press('ControlOrMeta+e')
    expect((await state(page)).html).toBe('first')
  } finally {
    await ws.close()
  }
})

test('Enter inside code leaves each half code', async () => {
  const ws = await launchWith(TREE)
  const page = ws.page
  try {
    await gotoSection(page, 'Notebook')
    await row(page, 'a ').click()
    await caretTo(page, 4)
    await page.keyboard.press('Enter')
    await expect(row(page, '`pm`')).toHaveCount(1)
    expect(await row(page, 'a ').innerHTML()).toBe(`a ${code('n')}`)
    expect(await row(page, '`pm`').innerHTML()).toBe(`${code('pm')} b`)
    await expect.poll(() => headings(ws.dir)).toEqual(expect.arrayContaining(['*** a ~n~', '*** ~pm~ b']))
  } finally {
    await ws.close()
  }
})

test('a copy holds the backticks; inside code no menu opens', async () => {
  const ws = await launchWith(TREE)
  const page = ws.page
  try {
    await gotoSection(page, 'Notebook')
    await row(page, 'a ').click()
    await page.evaluate(() => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const r = document.createRange()
      r.selectNodeContents(inPage(document.activeElement))
      inPage(getSelection()).removeAllRanges()
      inPage(getSelection()).addRange(r)
    })
    await page.keyboard.press('ControlOrMeta+c')
    await expect.poll(() => ws.app.evaluate(({ clipboard }) => clipboard.readText())).toBe('a `npm` b')

    await caretTo(page, 4)
    await page.keyboard.type('@x #y')
    await page.waitForTimeout(200)
    await expect(page.locator('.mention-autocomplete')).toHaveCount(0)
    expect((await state(page)).html).toBe(`a ${code('n@x #ypm')} b`)
  } finally {
    await ws.close()
  }
})

test('a composition beside a mark shows as it is composed, and lands on its side', async () => {
  const ws = await launchWith(TREE)
  const page = ws.page
  try {
    await gotoSection(page, 'Notebook')
    await row(page, 'a ').click()
    const cdp = await page.context().newCDPSession(page)
    // Just after the code, then inside its start: where Chrome would compose
    // into the hidden mark.
    for (const [at, html] of [
      [7, `a ${code('npm')}ã b`],
      [3, `a ${code('ãnpm')} b`],
    ] as const) {
      await caretTo(page, at)
      await cdp.send('Input.imeSetComposition', { text: '~', selectionStart: 1, selectionEnd: 1 })
      const composing = await page.evaluate(() => {
        const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
        const n = inPage(inPage(getSelection()).focusNode)
        return { inMark: n.parentElement?.closest('.code-mark') !== null, text: n.textContent }
      })
      expect(composing.inMark).toBe(false)
      expect(composing.text).toContain('~')
      await cdp.send('Input.insertText', { text: 'ã' })
      await expect.poll(async () => (await state(page)).html).toBe(html)
      await page.keyboard.press('Backspace')
    }
    await expect.poll(() => headings(ws.dir)).toContain('*** a ~npm~ b')
  } finally {
    await ws.close()
  }
})

// The Mac's modifier keys in code take JetBrains Mono's drawings, at Plex's
// column (TASKS.md, Styling, the answer of 2026-10-13): four ⌘ are as wide
// as four letters, as are four ⇧, ⌥ and ⌃.
test("the modifier keys in code are drawn by the bundled face, at the letters' column", async () => {
  const KEYS = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** ~HHHH~ ~⌘⌘⌘⌘~ ~⇧⇧⇧⇧~ ~⌥⌥⌥⌥~ ~⌃⌃⌃⌃~
${drawer('00000000-0000-0000-0000-0000000000c9')}`
  const ws = await launchWith(KEYS)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    const loaded = await page.evaluate(async () => (await document.fonts.load('14px "Aleph Keys"', '⌘⇧⌥⌃')).length)
    expect(loaded).toBe(1)
    const widths = await page.locator('.inline-code').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width * 100) / 100))
    expect(widths).toHaveLength(5)
    expect(new Set(widths).size).toBe(1)
  } finally {
    await ws.close()
  }
})
