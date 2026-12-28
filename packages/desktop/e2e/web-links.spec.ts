// A web link, `[[https://…][label]]` (Org's own form) or an address written
// bare, in the packaged app: one piece, a pill (docs/plans/web-link-pill.md),
// its label with the globe before it, or its site's icon; a press selects it
// and shows its toolbar, Cmd+click opens it once, never a plain click; the
// caret steps over it and Backspace takes it in two steps; Enter or a double
// press opens Edit link; a pasted address over selected text makes one,
// undone in one step; the Link picker takes an address, opens on a link a
// selection covers, and takes it off.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { centreBelow, inkIn, textInk } from './ink.js'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'
import { lineEndKey } from './line-keys.js'
import { present } from '@aleph/shared'
import { drawer } from '../test-support/org-headings.js'

const LINK = '[[https://example.com/a][the site]]'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** see ${LINK} now
${drawer('wl000000-0000-4000-a000-000000000001')}*** read the docs today
${drawer('wl000000-0000-4000-a000-000000000002')}*** bare [[https://y.org]] here
${drawer('wl000000-0000-4000-a000-000000000003')}`

const readOrg = (ws: Workspace) => workspaceText(ws.dir)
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

/** Select the atom `selector` in `el` whole, as a drag over it would. */
async function selectAround(el: Locator, selector: string) {
  await el.locator(selector).first().evaluate((atom) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const range = document.createRange()
    range.setStartBefore(atom)
    range.setEndAfter(atom)
    inPage(getSelection()).removeAllRanges()
    inPage(getSelection()).addRange(range)
  })
}

/** Select `text` in `el` as a drag would. */
async function select(page: Page, el: Locator, text: string) {
  await el.evaluate((root, word) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = (node.textContent ?? '').indexOf(word)
      if (at < 0) continue
      const range = document.createRange()
      range.setStart(node, at)
      range.setEnd(node, at + word.length)
      inPage(getSelection()).removeAllRanges()
      inPage(getSelection()).addRange(range)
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

const toolbar = (page: Page) => page.locator('.floating-toolbar[aria-label="Link"]')
const caretRow = (page: Page) => page.locator('.block-editor-input:focus')

test('a web link is one piece, a press selects it and shows its toolbar, and Cmd+click opens it once', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    const opened = await fakeBrowser(ws)
    await gotoSection(page, 'Notebook')
    const see = row(page, /^see/)
    await expect(see).toHaveText('see the site now')
    await expect(row(page, /^bare/)).toHaveText('bare https://y.org here')
    const link = see.locator('.web-link')
    await expect(link).toHaveAttribute('contenteditable', 'false')
    await expect(link).toHaveAttribute('data-site', 'example.com')
    await expect(link).toHaveAttribute('title', /https:\/\/example.com\/a/u)
    // The arrow over it, label and icon: a click selects it.
    for (const piece of [link, link.locator('.web-link-label')]) {
      expect(await piece.evaluate((el) => getComputedStyle(el).cursor)).toBe('default')
    }

    // A press: the pill selected, its toolbar over it, nothing opened.
    const url = page.url()
    const { mid } = await textBox(see, 'the site')
    await page.mouse.click(mid.x, mid.y)
    await expect(link).toHaveAttribute('data-selected', 'true')
    await expect(toolbar(page)).toBeVisible()
    // Its preview is shown from here, for a link amid text as for one alone on its row.
    expect(await toolbar(page).locator('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')))).toEqual(['Open link', 'Copy address', 'Keep page', 'Show preview', 'Edit link', 'Remove link'])
    const bar = present(await toolbar(page).boundingBox())
    const pill = present(await link.boundingBox())
    expect(bar.y + bar.height).toBeLessThanOrEqual(pill.y)
    expect(page.url()).toBe(url)
    expect(await opened()).toEqual([])

    // Its Open link opens it, and the toolbar goes.
    await toolbar(page).locator('[data-action="link.open"]').click()
    await expect.poll(opened).toEqual(['https://example.com/a'])
    await expect(toolbar(page)).toHaveCount(0)

    // Its Copy address puts the address on the clipboard, says so, and the toolbar goes.
    await ws.app.evaluate(({ clipboard }) => clipboard.writeText(''))
    await page.mouse.click(mid.x, mid.y)
    await toolbar(page).locator('[data-action="link.copy"]').click()
    await expect.poll(() => ws.app.evaluate(({ clipboard }) => clipboard.readText())).toBe('https://example.com/a')
    await expect(page.locator('.toast')).toContainText('Address copied')
    await expect(toolbar(page)).toHaveCount(0)
    expect(await opened()).toEqual(['https://example.com/a'])

    // Cmd+click opens it once, and leaves the page where it is.
    await page.keyboard.down('ControlOrMeta')
    await page.mouse.click(mid.x, mid.y)
    await page.keyboard.up('ControlOrMeta')
    await expect.poll(opened).toEqual(['https://example.com/a', 'https://example.com/a'])
    await page.waitForTimeout(300)
    expect(await opened()).toHaveLength(2)
    expect(page.url()).toBe(url)

    // Escape, or a press on the text beside it, takes the toolbar away.
    await page.mouse.click(mid.x, mid.y)
    await expect(toolbar(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(toolbar(page)).toHaveCount(0)
    await expect(link).not.toHaveAttribute('data-selected', 'true')
    await page.mouse.click(mid.x, mid.y)
    await expect(toolbar(page)).toBeVisible()
    const now = await textBox(see, 'now')
    await page.mouse.click(now.end.x, now.end.y)
    await expect(toolbar(page)).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('the caret steps over a web link, Backspace takes it in two steps, and typing lands beside it', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const see = row(page, /^see/)
    const link = see.locator('.web-link')
    const word = await textBox(see, 'see')
    await page.mouse.click(word.end.x + 1, word.end.y)
    await page.keyboard.press('ArrowRight')
    // Against it, an arrow selects it whole, and no toolbar shows.
    await page.keyboard.press('ArrowRight')
    await expect(link).toHaveAttribute('data-selected', 'true')
    await expect(toolbar(page)).toHaveCount(0)
    await page.keyboard.press('ArrowRight')
    await expect(link).not.toHaveAttribute('data-selected', 'true')
    await page.keyboard.type('!')
    await saved(ws, '*** see [[https://example.com/a][the site]]! now')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Backspace')
    await expect(link).toHaveAttribute('data-selected', 'true')
    await saved(ws, '*** see [[https://example.com/a][the site]]! now')
    await page.keyboard.press('Backspace')
    await saved(ws, '*** see ! now')
    await expect(see.locator('.web-link')).toHaveCount(0)
    await page.keyboard.press('ControlOrMeta+z')
    await saved(ws, '*** see [[https://example.com/a][the site]]! now')
  } finally {
    await ws.close()
  }
})

test('Enter on a selected web link, its toolbar’s Edit link, or a double press opens Edit link', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const see = row(page, /^see/)
    const editor = page.locator('.link-label-editor')
    const label = editor.getByLabel('Link label')
    const address = editor.getByLabel('Link address')
    const { mid } = await textBox(see, 'the site')
    await page.mouse.click(mid.x, mid.y)
    await page.keyboard.press('Enter')
    await expect(label).toBeFocused()
    await expect(address).toHaveValue('https://example.com/a')
    await label.fill('Docs')
    await page.keyboard.press('Enter')
    await saved(ws, '*** see [[https://example.com/a][Docs]] now')
    await expect(see).toHaveText('see Docs now')

    const docs = await textBox(see, 'Docs')
    await page.mouse.click(docs.mid.x, docs.mid.y)
    await toolbar(page).locator('[data-action="link.edit"]').click()
    await expect(label).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(editor).toHaveCount(0)

    await page.mouse.dblclick(docs.mid.x, docs.mid.y)
    await expect(label).toBeFocused()
    await address.fill('example.org')
    await page.keyboard.press('Enter')
    await saved(ws, '*** see [[https://example.org][Docs]] now')
  } finally {
    await ws.close()
  }
})

test('an address pasted over selected text links it, undone in one step', async () => {
  const ws = await launchWith(SOURCE)
  const { app, page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const read = row(page, /^read/)
    await read.click()
    await page.keyboard.type(' ok')
    await select(page, read, 'the docs')
    await app.evaluate(({ clipboard }) => clipboard.writeText('https://docs.example.com/guide'))
    await page.keyboard.press('ControlOrMeta+v')
    await saved(ws, '*** read [[https://docs.example.com/guide][the docs]] today ok')
    await expect(read.locator('.web-link')).toHaveText('the docs')
    // Over the link, selected whole: its new address.
    await selectAround(read, '.web-link')
    await app.evaluate(({ clipboard }) => clipboard.writeText('example.org'))
    await page.keyboard.press('ControlOrMeta+v')
    await saved(ws, '*** read [[https://example.org][the docs]] today ok')
    // Undo takes back the address, then the link, then the typing.
    await page.keyboard.press('ControlOrMeta+z')
    await saved(ws, '*** read [[https://docs.example.com/guide][the docs]] today ok')
    await page.keyboard.press('ControlOrMeta+z')
    await saved(ws, '*** read the docs today ok\n')
    await page.keyboard.press('ControlOrMeta+z')
    await saved(ws, '*** read the docs today\n')
  } finally {
    await ws.close()
  }
})

test('an address pasted alone is a web link to itself, and one typed is a pill once its word ends', async () => {
  const ws = await launchWith(SOURCE)
  const { app, page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page.locator('.outline-item-add-row').first().click()
    await expect(caretRow(page)).toHaveCount(1)
    await app.evaluate(({ clipboard }) => clipboard.writeText('https://pasted.example.com/page'))
    await page.keyboard.press('ControlOrMeta+v')
    // Org's link with no description: Emacs shows the address, as before.
    await saved(ws, '*** [[https://pasted.example.com/page]]\n')
    await expect(page.locator('.web-link', { hasText: 'https://pasted.example.com/page' })).toHaveCount(1)
    // With no scheme, the label keeps the text as pasted.
    await page.locator('.outline-item-add-row').first().click()
    await expect(caretRow(page)).toHaveText('')
    await app.evaluate(({ clipboard }) => clipboard.writeText('example.org'))
    await page.keyboard.press('ControlOrMeta+v')
    await saved(ws, '*** [[https://example.org][example.org]]\n')

    // Typed: plain text while its word is typed, a pill at the space after it,
    // its text the file's.
    await row(page, /^read/).click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.type(' at https://z.example.org')
    await expect(page.locator('.auto-link')).toHaveCount(0)
    await page.keyboard.type(' then')
    await expect(page.locator('.auto-link')).toHaveText('https://z.example.org')
    await expect(page.locator('.auto-link')).toHaveAttribute('contenteditable', 'false')
    await saved(ws, '*** read the docs today at https://z.example.org then')
  } finally {
    await ws.close()
  }
})

test('the globe stands on the line of the label’s first letter, wherever the row wraps', async () => {
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Read more at https://example.com/some/path/to/a/page now
${drawer('wl000000-0000-4000-a000-000000000011')}*** See [[https://example.com/x][the full article here]] after
${drawer('wl000000-0000-4000-a000-000000000012')}`)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    for (const sel of ['.auto-link', '.web-link']) {
      await expect(page.locator(sel)).toHaveCount(1)
      // Each width the row can take, from narrow to wide: the widths where
      // the pill's first box, which the mark starts, is on another line than
      // the label's first letter.
      const astray = await page.locator(sel).evaluate((link) => {
        const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
        const editor = inPage(link.closest<HTMLElement>('.block-editor-input'))
        const text = inPage(link.querySelector('.web-link-label')).firstChild as Text
        const out: number[] = []
        editor.style.flex = '0 0 auto'
        for (let w = 120; w <= 640; w++) {
          editor.style.width = `${w}px`
          const letter = document.createRange()
          letter.setStart(text, 0)
          letter.setEnd(text, 1)
          const l = letter.getBoundingClientRect()
          const first = inPage(link.getClientRects()[0])
          if (Math.abs(first.top + first.height / 2 - (l.top + l.height / 2)) > l.height / 2 || first.left < editor.getBoundingClientRect().left - 0.5) out.push(w)
        }
        return out
      })
      expect(astray, sel).toEqual([])
    }
  } finally {
    await ws.close()
  }
})

test('the globe’s centre is the capitals’ centre, at rest and selected, in both themes', async () => {
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** SEE [[https://example.com/x][OK 2026]] NOW
${drawer('wl000000-0000-4000-a000-000000000021')}`)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const see = row(page, /^SEE/)
    const link = see.locator('.web-link')
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => { document.documentElement.setAttribute('data-theme', t) }, theme)
      for (const selected of [false, true]) {
        if (selected) {
          const { mid } = await textBox(see, 'OK 2026')
          await page.mouse.click(mid.x, mid.y)
          await expect(link).toHaveAttribute('data-selected', 'true')
          // Its toolbar would draw over the line above: out of the way.
          await toolbar(page).evaluate((t) => (t.style.visibility = 'hidden'))
        }
        // The mark: from the pill's start to a pixel short of its label's,
        // clear of the label's line.
        const clip = await link.evaluate((pill) => {
          const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
          const box = inPage(pill.getClientRects()[0])
          const label = inPage(pill.querySelector('.web-link-label')).getBoundingClientRect()
          return { x: box.left, y: box.top - 2, width: label.left - box.left - 1, height: box.height + 4 }
        })
        const mark = await inkIn(page, clip, selected ? 120 : 60)
        expect(mark, `${theme}, selected ${String(selected)}`).not.toBeNull()
        const caps = await textInk(page, see, selected ? 'SEE' : 'OK 2026')
        expect(Math.abs(centreBelow(present(mark), caps)), `${theme}, selected ${String(selected)}`).toBeLessThanOrEqual(0.75)
        if (selected) {
          await page.keyboard.press('Escape')
          await expect(link).not.toHaveAttribute('data-selected', 'true')
        }
      }
    }
  } finally {
    await ws.close()
  }
})

test('a reference to another person’s node takes a person’s mark, its centre the capitals’, and its own toolbar and menu (docs/plans/n5-remote-nodes.md, 4.6)', async () => {
  // An instance nothing answers at, so the node can't be read and the pill keeps the file's name.
  const address = `http://localhost:9/@${'c'.repeat(64)}/0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b`
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** SEE [[${address}][OK 2026]] NOW
${drawer('wl000000-0000-4000-a000-000000000031')}`, { env: { ALEPH_IDENTITY: '1' } })
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const see = row(page, /^SEE/)
    const link = see.locator('.web-link')
    await expect(link).toHaveAttribute('data-remote', '')
    await expect(page.locator('html.remote-on')).toHaveCount(1)
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => { document.documentElement.setAttribute('data-theme', t) }, theme)
      // The mark: from the pill's start to a pixel short of its label's, clear of the label's line.
      const clip = await link.evaluate((pill) => {
        const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
        const box = inPage(pill.getClientRects()[0])
        const label = inPage(pill.querySelector('.web-link-label')).getBoundingClientRect()
        return { x: box.left, y: box.top - 2, width: label.left - box.left - 1, height: box.height + 4 }
      })
      const mark = await inkIn(page, clip, 60)
      expect(mark, theme).not.toBeNull()
      const caps = await textInk(page, see, 'OK 2026')
      expect(Math.abs(centreBelow(present(mark), caps)), theme).toBeLessThanOrEqual(0.75)
    }

    // Its instance has no yes yet: a web link's toolbar, with Read as a node.
    const { mid } = await textBox(see, 'OK 2026')
    await page.mouse.click(mid.x, mid.y)
    await expect(toolbar(page).locator('[data-action="link.read"]')).toBeVisible()
    await expect(toolbar(page).locator('[data-action="link.edit"]')).toBeVisible()
    await page.keyboard.press('Escape')

    // With a yes, its own entries, the node unread, so no Update name.
    await page.evaluate(async () => {
      await window.aleph.remoteAllow('localhost:9', true)
      window.dispatchEvent(new Event('focus'))
    })
    await expect.poll(async () => {
      await page.mouse.click(mid.x, mid.y)
      const names = await toolbar(page).locator('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')))
      await page.keyboard.press('Escape')
      return names
    }).toEqual(['Open link', 'Copy address', 'Show node', 'Check for changes', 'Remove link'])
    await link.click({ button: 'right' })
    const items = page.locator('.block-context-menu-item')
    await expect(items.first()).toHaveText('Open link')
    expect((await items.allInnerTexts()).slice(0, 5).map((t) => t.trim())).toEqual(['Open link', 'Copy address', 'Show node', 'Check for changes', 'Remove link'])
    await page.keyboard.press('Escape')

    // Check for changes says why nothing could be read.
    await page.mouse.click(mid.x, mid.y)
    await toolbar(page).locator('[data-action="link.check"]').click()
    await expect(page.locator('.toast').first()).toContainText('localhost:9 didn’t answer')
    // The file keeps the link as it was.
    expect(readOrg(ws)).toContain(`*** SEE [[${address}][OK 2026]] NOW`)
  } finally {
    await ws.close()
  }
})

test('the Link picker takes an address, opens on a link a selection covers, and takes it off', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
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

    // Over the link, Link opens on its address, selected.
    await read.click()
    await selectAround(read, '.web-link')
    await page.keyboard.type('@')
    await expect(search).toHaveValue('https://example.com/docs')
    expect(await search.evaluate((i: HTMLInputElement) => [i.selectionStart, i.selectionEnd])).toEqual([0, 'https://example.com/docs'.length])
    await page.keyboard.type('example.net')
    await page.keyboard.press('Enter')
    await saved(ws, '*** read the [[https://example.net][docs]] today')

    await read.click()
    await selectAround(read, '.web-link')
    await page.keyboard.type('@')
    await page.locator('.mention-autocomplete-item', { hasText: 'Remove link' }).click()
    await saved(ws, '*** read the docs today')
    await expect(read.locator('.web-link')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})
