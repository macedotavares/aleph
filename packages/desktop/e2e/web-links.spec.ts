// A web link with a label, `[[https://…][label]]`, Org's own form, in the
// packaged app (TASKS.md, Outliner, "A web link with a label"): drawn as its
// label, opened by Cmd+click once, never by a plain click; its label edited
// in place, typing at either edge landing beside it (your answer,
// 2026-10-14); a pasted address over selected text makes one, undone in one
// step; the Link picker takes an address, opens on a link's own, and takes
// it off.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { gotoSection, launchWith, type Workspace } from './workspace.js'

const STAMP = '[2026-10-14 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const LINK = '[[https://example.com/a][the site]]'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** see ${LINK} now
${drawer('wl000000-0000-4000-a000-000000000001')}*** read the docs today
${drawer('wl000000-0000-4000-a000-000000000002')}*** bare [[https://y.org]] here
${drawer('wl000000-0000-4000-a000-000000000003')}`

const readOrg = (ws: Workspace) => readFileSync(join(ws.dir, 'workspace.org'), 'utf8')
const row = (page: Page, start: RegExp) => page.locator('.block-editor-input', { hasText: start }).first()
const saved = async (ws: Workspace, text: string) => expect.poll(() => readOrg(ws), { timeout: 5000 }).toContain(text)

/** Where `text` is drawn in `el`: its first character's left edge, its middle, its last's right edge. */
async function textBox(el: Locator, text: string) {
  return el.evaluate((root, word) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = (node.textContent ?? '').indexOf(word)
      if (at < 0) continue
      const range = document.createRange()
      range.setStart(node, at)
      range.setEnd(node, at + word.length)
      const r = range.getBoundingClientRect()
      const y = r.top + r.height / 2
      return { start: { x: r.left + 1, y }, mid: { x: r.left + r.width / 2, y }, end: { x: r.right - 1, y } }
    }
    throw new Error(`no "${word}"`)
  }, text)
}

/** Select `text` in `el` as a drag would. */
async function select(page: Page, el: Locator, text: string) {
  await el.evaluate((root, word) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = (node.textContent ?? '').indexOf(word)
      if (at < 0) continue
      const range = document.createRange()
      range.setStart(node, at)
      range.setEnd(node, at + word.length)
      getSelection()!.removeAllRanges()
      getSelection()!.addRange(range)
      return
    }
    throw new Error(`no "${word}"`)
  }, text)
}

async function fakeBrowser(ws: Workspace) {
  await ws.app.evaluate(({ shell }) => {
    const opened: string[] = []
    ;(globalThis as { __opened?: string[] }).__opened = opened
    shell.openExternal = async (url: string) => {
      opened.push(url)
    }
  })
  return () => ws.app.evaluate(() => (globalThis as { __opened?: string[] }).__opened ?? [])
}

test('a web link reads as its label, opens on Cmd+click once, and a plain click edits it', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    const opened = await fakeBrowser(ws)
    await gotoSection(page, 'Home')
    const see = row(page, /^see/)
    await expect(see).toHaveText('see the site now')
    await expect(row(page, /^bare/)).toHaveText('bare https://y.org here')
    const link = see.locator('a.web-link')
    await expect(link).toHaveAttribute('title', /https:\/\/example.com\/a/u)

    const url = page.url()
    const { mid } = await textBox(see, 'the site')
    await page.mouse.click(mid.x, mid.y)
    await page.waitForTimeout(300)
    expect(page.url()).toBe(url)
    expect(await opened()).toEqual([])

    await page.keyboard.down('Meta')
    await page.mouse.click(mid.x, mid.y)
    await page.keyboard.up('Meta')
    await expect.poll(opened).toEqual(['https://example.com/a'])
    await page.waitForTimeout(300)
    expect(await opened()).toEqual(['https://example.com/a'])
    expect(page.url()).toBe(url)
  } finally {
    await ws.close()
  }
})

test('typing inside a label changes it, and at its edges lands beside it', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    const see = row(page, /^see/)
    // Inside: the label.
    const box = await textBox(see, 'site')
    await page.mouse.click(box.start.x - 1, box.start.y)
    await page.keyboard.type('new ')
    await saved(ws, '*** see [[https://example.com/a][the new site]] now')
    // At the end, after a click there: beside it.
    const end = (await textBox(see, 'new site')).end
    await page.mouse.click(end.x + 0.5, end.y)
    await page.keyboard.type('!')
    await saved(ws, '*** see [[https://example.com/a][the new site]]! now')
    // At the start, from the keyboard: beside it.
    await page.keyboard.press('ArrowLeft')
    for (let i = 0; i < 'the new site'.length; i++) await page.keyboard.press('ArrowLeft')
    await page.keyboard.type('>')
    await saved(ws, '*** see >[[https://example.com/a][the new site]]! now')
  } finally {
    await ws.close()
  }
})

test('an address pasted over selected text links it, undone in one step', async () => {
  const ws = await launchWith(SOURCE)
  const { app, page } = ws
  try {
    await gotoSection(page, 'Home')
    const read = row(page, /^read/)
    await read.click()
    await page.keyboard.type(' ok')
    await select(page, read, 'the docs')
    await app.evaluate(({ clipboard }) => clipboard.writeText('https://docs.example.com/guide'))
    await page.keyboard.press('Meta+v')
    await saved(ws, '*** read [[https://docs.example.com/guide][the docs]] today ok')
    await expect(read.locator('a.web-link')).toHaveText('the docs')
    // Over a selection inside it: its new address.
    await select(page, read, 'docs')
    await app.evaluate(({ clipboard }) => clipboard.writeText('example.org'))
    await page.keyboard.press('Meta+v')
    await saved(ws, '*** read [[https://example.org][the docs]] today ok')
    // Undo takes back the address, then the link, then the typing.
    await page.keyboard.press('Meta+z')
    await saved(ws, '*** read [[https://docs.example.com/guide][the docs]] today ok')
    await page.keyboard.press('Meta+z')
    await saved(ws, '*** read the docs today ok\n')
    await page.keyboard.press('Meta+z')
    await saved(ws, '*** read the docs today\n')
  } finally {
    await ws.close()
  }
})

test('an address pasted alone is a web link to itself, its label edited in place', async () => {
  const ws = await launchWith(SOURCE)
  const { app, page } = ws
  try {
    await gotoSection(page, 'Home')
    await page.locator('.outline-item-add-row').first().click()
    await expect(page.locator('.outline-item-row .block-editor-input:focus')).toHaveCount(1)
    await app.evaluate(({ clipboard }) => clipboard.writeText('https://pasted.example.com/page'))
    await page.keyboard.press('Meta+v')
    // Org's link with no description: Emacs shows the address, as before.
    await saved(ws, '*** [[https://pasted.example.com/page]]\n')
    const pasted = page.locator('a.web-link', { hasText: 'https://pasted.example.com/page' })
    await expect(pasted).toHaveCount(1)
    // The label is the text as pasted, and takes typing inside it.
    const box = await textBox(pasted, 'pasted')
    await page.mouse.click(box.start.x - 1, box.start.y)
    await page.keyboard.type('my ')
    await saved(ws, '*** [[https://pasted.example.com/page][https://my pasted.example.com/page]]\n')
    // With no scheme, the label keeps the text as pasted.
    await page.locator('.outline-item-add-row').first().click()
    await expect(page.locator('.outline-item-row .block-editor-input:focus')).toHaveText('')
    await app.evaluate(({ clipboard }) => clipboard.writeText('example.org'))
    await page.keyboard.press('Meta+v')
    await saved(ws, '*** [[https://example.org][example.org]]\n')
  } finally {
    await ws.close()
  }
})

test('a web link, labelled or bare, shows its mark after it, and a caret at a labelled link’s end stands past it', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    // Fluent's `open`, drawn by CSS after the link: no text in the row.
    const mark = (sel: string) =>
      page.locator(sel).first().evaluate((el) => {
        const after = getComputedStyle(el, '::after')
        return { mask: after.maskImage.startsWith('url("data:image/svg+xml'), width: parseFloat(after.width) }
      })
    expect((await mark('a.web-link')).mask).toBe(true)
    await expect(row(page, /^see/)).toHaveText('see the site now')
    // A bare address takes it too, once it is a link.
    await row(page, /^read/).click()
    await page.keyboard.type(' at https://z.example.org then')
    await expect(page.locator('.auto-link')).toHaveText('https://z.example.org')
    expect((await mark('.auto-link')).mask).toBe(true)

    // A click past the label's end: the caret stands after the mark.
    const see = row(page, /^see/)
    const end = (await textBox(see, 'the site')).end
    await page.mouse.click(end.x + 2, end.y)
    await page.waitForTimeout(150)
    const at = await page.evaluate(() => ({
      link: document.querySelector('a.web-link')!.getBoundingClientRect().right,
      caret: document.querySelector('.drawn-caret')!.getBoundingClientRect(),
    }))
    expect(Math.abs(at.caret.left + at.caret.width / 2 - at.link)).toBeLessThanOrEqual(1.5)
    await page.keyboard.type('!')
    await saved(ws, '*** see [[https://example.com/a][the site]]! now')
  } finally {
    await ws.close()
  }
})

test('the Link picker takes an address, opens on a link’s own, and takes it off', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    const read = row(page, /^read/)
    await read.click()
    await select(page, read, 'docs')
    await page.keyboard.type('@')
    const search = page.locator('.mention-autocomplete-search')
    await expect(search).toBeFocused()
    await search.fill('https://example.com/docs')
    await expect(page.locator('.mention-autocomplete-create')).toHaveText('Link to https://example.com/docs')
    await expect(page.locator('.mention-autocomplete-empty')).toHaveCount(0)
    await page.keyboard.press('Enter')
    await saved(ws, '*** read the [[https://example.com/docs][docs]] today')

    // Inside the link, Link opens on its address, selected.
    await select(page, read, 'oc')
    await page.keyboard.type('@')
    await expect(search).toHaveValue('https://example.com/docs')
    expect(await search.evaluate((i: HTMLInputElement) => [i.selectionStart, i.selectionEnd])).toEqual([0, 'https://example.com/docs'.length])
    await page.keyboard.type('example.net')
    await page.keyboard.press('Enter')
    await saved(ws, '*** read the [[https://example.net][docs]] today')

    await select(page, read, 'docs')
    await page.keyboard.type('@')
    await page.locator('.mention-autocomplete-item', { hasText: 'Remove link' }).click()
    await saved(ws, '*** read the docs today')
    await expect(read.locator('a.web-link')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})
