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

test('typing inside a label changes it; its end is two places, before the mark and past it; its start lands beside', async () => {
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
    // A click on the mark puts the caret past it: typing lands beside.
    const link = (await see.locator('a.web-link').boundingBox())!
    await page.mouse.click(link.x + link.width - 4, link.y + link.height / 2)
    await page.keyboard.type('!')
    await saved(ws, '*** see [[https://example.com/a][the new site]]! now')
    // ← over the "!", then ← stops before the mark, at the label's end
    // (your answer, 2026-10-17): typing there goes on with the label.
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.type('s')
    await saved(ws, '*** see [[https://example.com/a][the new sites]]! now')
    // At the start, from the keyboard: beside it.
    for (let i = 0; i < 'the new sites'.length; i++) await page.keyboard.press('ArrowLeft')
    await page.keyboard.type('>')
    await saved(ws, '*** see >[[https://example.com/a][the new sites]]! now')
  } finally {
    await ws.close()
  }
})

test('typing over a whole label keeps the link, the text its new label, a dead key too', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    const see = row(page, /^see/)
    await see.click()
    // The label selected as a drag over it would.
    await select(page, see, 'the site')
    await page.keyboard.type('Docs')
    await saved(ws, '*** see [[https://example.com/a][Docs]] now')
    await expect(see.locator('a.web-link')).toHaveText('Docs')
    // To the link's very end, past the label's ending space.
    await see.locator('a.web-link').evaluate((a) => {
      const r = document.createRange()
      r.selectNodeContents(a)
      getSelection()!.removeAllRanges()
      getSelection()!.addRange(r)
    })
    await page.keyboard.type('Guide')
    await saved(ws, '*** see [[https://example.com/a][Guide]] now')
    // A dead key's accent at the label's end, as a Portuguese keyboard types it.
    await page.keyboard.type(' p')
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.imeSetComposition', { text: '´', selectionStart: 1, selectionEnd: 1 })
    await cdp.send('Input.insertText', { text: 'á' })
    await page.keyboard.type('g')
    await saved(ws, '*** see [[https://example.com/a][Guide pág]] now')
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
    // Fluent's `open`, drawn by CSS in the link's end padding: no text in
    // the row.
    const mark = (sel: string) =>
      page.locator(sel).first().evaluate((el) => {
        const style = getComputedStyle(el)
        return { mask: style.maskImage.includes('url("data:image/svg+xml'), room: parseFloat(style.paddingRight) }
      })
    expect((await mark('a.web-link')).mask).toBe(true)
    await expect(row(page, /^see/)).toHaveText('see the site now')
    // A bare address takes it too, once it is a link.
    await row(page, /^read/).click()
    await page.keyboard.type(' at https://z.example.org then')
    await expect(page.locator('.auto-link')).toHaveText('https://z.example.org')
    expect((await mark('.auto-link')).mask).toBe(true)

    // A click on the mark: the caret stands after it, typing beside.
    const see = row(page, /^see/)
    const box = (await see.locator('a.web-link').boundingBox())!
    await page.mouse.click(box.x + box.width - 4, box.y + box.height / 2)
    await page.waitForTimeout(150)
    const caretX = () => page.evaluate(() => {
      const c = document.querySelector('.drawn-caret')!.getBoundingClientRect()
      return c.left + c.width / 2
    })
    expect(Math.abs((await caretX()) - (box.x + box.width))).toBeLessThanOrEqual(1.5)
    // ← stands before the mark, at the label's end.
    await page.keyboard.press('ArrowLeft')
    await page.waitForTimeout(150)
    const end = (await textBox(see, 'the site')).end
    expect(Math.abs((await caretX()) - end.x)).toBeLessThanOrEqual(2)
    await page.keyboard.press('ArrowRight')
    await page.keyboard.type('!')
    await saved(ws, '*** see [[https://example.com/a][the site]]! now')
  } finally {
    await ws.close()
  }
})

test('the mark stays beside the link’s last letter, wherever the row wraps', async () => {
  // Your Inbox, 2026-10-27: the mark wrapped onto the next line alone. It
  // was a box after the text, which a line can break before (34 of these
  // widths for the address, 13 for the label); in the link's end padding it
  // goes where the last letter goes.
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Read more at https://example.com/some/path/to/a/page now
${drawer('wl000000-0000-4000-a000-000000000011')}*** See [[https://example.com/x][the full article here]] after
${drawer('wl000000-0000-4000-a000-000000000012')}`)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    for (const sel of ['.auto-link', 'a.web-link']) {
      await expect(page.locator(sel)).toHaveCount(1)
      // Each width the row can take, from narrow to wide: the widths where
      // the link's last box (its end, mark and all) is on a later line than
      // its last letter, or reaches past the row.
      const astray = await page.locator(sel).evaluate((link) => {
        const editor = link.closest<HTMLElement>('.block-editor-input')!
        const text = [...link.childNodes].filter((n): n is Text => n.nodeType === Node.TEXT_NODE).pop()!
        const end = (text.textContent ?? '').replace(/​/g, '').length
        const out: number[] = []
        editor.style.flex = '0 0 auto'
        for (let w = 120; w <= 640; w++) {
          editor.style.width = `${w}px`
          const letter = document.createRange()
          letter.setStart(text, end - 1)
          letter.setEnd(text, end)
          const l = letter.getBoundingClientRect()
          const rects = link.getClientRects()
          const last = rects[rects.length - 1]!
          if (last.top > l.top + l.height / 2 || last.right > editor.getBoundingClientRect().right + 0.5) out.push(w)
        }
        return out
      })
      expect(astray, sel).toEqual([])
    }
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
