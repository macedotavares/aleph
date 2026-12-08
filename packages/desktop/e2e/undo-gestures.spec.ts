// Undo and redo, gesture by gesture (TASKS.md, 2026-09-28, critical).
//
// `undo-coverage.spec.ts` covers the settings rows the tag & property program
// built. This covers what a person types: characters and words deleted, rows
// split and joined, indented and moved, tags and values added and taken off,
// a tag's fields, pills, and the links and nodes a mention makes.
//
// Each test does the gesture, undoes it, redoes it, and undoes it again, so a
// command that drifts on its second run shows. Then it quits and reopens the
// app: the org file is the source of truth, and an undo that only reached the
// screen, or only the index, reads differently after a reload.
//
// Text grouping, as built (`text-edit-coalesce.ts`): one visit to a row is one
// step. The visit ends on blur, before any undo, and before a key that acts on
// the row, whose step then undoes first (docs/plans/undo-gestures.md).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith, openFieldFromTray, UNDO_HOME as SOURCE, UNDO_IDS, type Workspace, workspaceText } from './workspace.js'
import { writtenValues } from '../test-support/org-text.js'
import { present } from '@aleph/shared'

const { EDUARDO } = UNDO_IDS

const HOME = [
  'Groceries',
  '  milk',
  '  eggs',
  'Plans for May',
  'Call [Eduardo] tomorrow',
  'Eduardo #pessoa',
]

// ---- what the screen shows ------------------------------------------------

/**
 * The open outline as indented lines: a row's text, a pill as `[label]`, and
 * its tags as `#tag`. Rows inside a properties table are values, and are
 * left out.
 */
function screen(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const text = (editor: Element): string => {
      let out = ''
      for (const node of editor.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) out += node.textContent ?? ''
        else if (node instanceof HTMLElement && node.classList.contains('inline-link')) out += `[${node.textContent ?? ''}]`
        else out += node.textContent ?? ''
      }
      return out.replace(/\u200B/g, '')
    }
    const lines: string[] = []
    for (const row of document.querySelectorAll('.app-main .outline-item-row[data-placement-id]')) {
      if (row.closest('.property-table')) continue
      let depth = 0
      for (let el = row.parentElement; el; el = el.parentElement) {
        if (el.classList.contains('outline-item-children')) depth++
      }
      const editor = row.querySelector('.block-editor-input, .pill-widget')
      const tags = [...row.querySelectorAll(':scope .block-tag-name')].map((t) => ` #${t.textContent ?? ''}`)
      lines.push('  '.repeat(depth) + (editor ? text(editor) : '') + tags.join(''))
    }
    return lines
  })
}

const expectScreen = (page: Page, lines: string[]) =>
  expect.poll(() => screen(page), { timeout: 5000 }).toEqual(lines)

// ---- what the file holds --------------------------------------------------

interface Heading {
  depth: number
  title: string
  tags: string[]
  id: string | null
  drawer: string[]
  children: Heading[]
}

function parseOrg(text: string): Heading[] {
  const roots: Heading[] = []
  const stack: Heading[] = []
  let inDrawer = false
  for (const line of text.split('\n')) {
    const m = /^(\*+)\s+(.*)$/.exec(line)
    if (m) {
      inDrawer = false
      let title = present(m[2])
      let tags: string[] = []
      const t = /^(.*?)\s+(:[^\s]+:)\s*$/.exec(title)
      if (t) {
        title = present(t[1])
        tags = present(t[2]).split(':').filter(Boolean)
      }
      const h: Heading = { depth: present(m[1]).length, title: title.trim(), tags, id: null, drawer: [], children: [] }
      while (stack.length && present(stack[stack.length - 1]).depth >= h.depth) stack.pop()
      if (stack.length) present(stack[stack.length - 1]).children.push(h)
      else roots.push(h)
      stack.push(h)
      continue
    }
    const top = stack[stack.length - 1]
    if (!top) continue
    if (line.trim() === ':PROPERTIES:') { inDrawer = true; continue }
    if (line.trim() === ':END:') { inDrawer = false; continue }
    if (inDrawer) {
      top.drawer.push(line.trim())
      const id = /^:ID:\s+(\S+)/.exec(line.trim())
      if (id) top.id = present(id[1])
    }
  }
  return roots
}

const readOrg = (ws: Workspace) => workspaceText(ws.dir)
/** The Trash's file, '' when none is written. */
const trashText = (ws: Workspace) => {
  try {
    return readFileSync(join(ws.dir, '.aleph', 'trash.org'), 'utf8')
  } catch {
    return ''
  }
}
/** Whether the file holds an empty heading, as its row's text emptied is written. */
const hasEmptyHeading = (ws: Workspace) => /^\*\*\*\* $/m.test(workspaceText(ws.dir))

function allHeadings(roots: Heading[]): Heading[] {
  const out: Heading[] = []
  const walk = (hs: Heading[]) => { for (const h of hs) { out.push(h); walk(h.children) } }
  walk(roots)
  return out
}

/**
 * Home as the file has it, in the same form as `screen`. A heading that is
 * only a link is a place of the node it names (a filed node is written in
 * full in the Library), so it reads as that node, children and all. A
 * node's Properties outline is its values, no rows (docs/plans/fields-as-rows.md).
 */
function fileHome(ws: Workspace): string[] {
  const roots = parseOrg(readOrg(ws))
  const byId = new Map<string, Heading>()
  for (const h of allHeadings(roots)) if (h.id) byId.set(h.id, h)
  const home = allHeadings(roots).find((h) => h.id === '00000000-0000-0000-0000-000000000008')
  const lines: string[] = []
  const values = (h: Heading) => h.id === null && h.drawer.includes(':KIND: properties')
  const label = (s: string) => s.replace(/\[\[(?:id|ref):[^\]]+\]\[((?:[^\]]|\](?!\]))*)\]\]/g, '[$1]').replace(/\u200B/g, '')
  const render = (h: Heading, depth: number) => {
    const sole = /^\[\[id:([^\]]+)\]\[[^\]]*\]\]$/.exec(h.title)
    const target = sole && h.id === null ? byId.get(present(sole[1])) : undefined
    const node = target ?? h
    lines.push('  '.repeat(depth) + label(node.title) + node.tags.map((t) => ` #${t}`).join(''))
    for (const c of node.children) if (!values(c)) render(c, depth + 1)
  }
  for (const c of home?.children ?? []) if (!values(c)) render(c, 0)
  return lines
}

/** The labels of the values of `key` of the block with `id`, in its Properties outline (docs/plans/fields-as-rows.md). */
function fileValues(ws: Workspace, id: string, key: string): string[] {
  return writtenValues(readOrg(ws), id)
    .filter((v) => v.property === key)
    .map((v) => v.title.replace(/^\[\[id:[^\]]+\]\[(.*)\]\]$/, '$1'))
}

/** The names bound in a tag's Fields, in order. */
function fileFields(ws: Workspace, tag: string): string[] {
  // Found by its id, wherever the file puts it.
  const tags = allHeadings(parseOrg(readOrg(ws))).find((h) => h.id === '00000000-0000-0000-0000-000000000004')
  const t = tags?.children.find((h) => h.title === tag)
  const fields = t?.children.find((h) => h.drawer.includes(':KIND: fields'))
  return (fields?.children ?? []).map((h) => h.title.replace(/^\[\[ref:[^\]]+\]\[(.*)\]\]$/, '$1'))
}

/** The tags under the Tags anchor. */
function fileTags(ws: Workspace): string[] {
  const tags = allHeadings(parseOrg(readOrg(ws))).find((h) => h.id === '00000000-0000-0000-0000-000000000004')
  return (tags?.children ?? []).map((h) => h.title)
}

/** The property definitions under the Properties anchor. */
function fileDefinitions(ws: Workspace): string[] {
  const props = allHeadings(parseOrg(readOrg(ws))).find((h) => h.id === '00000000-0000-0000-0000-000000000005')
  return (props?.children ?? []).map((h) => h.title)
}

/** Titles of the Library's own rows. */
function fileLibrary(ws: Workspace): string[] {
  const lib = allHeadings(parseOrg(readOrg(ws))).find((h) => h.id === '00000000-0000-0000-0000-000000000002')
  return (lib?.children ?? []).map((h) => h.title)
}

// ---- gestures -------------------------------------------------------------

const exactly = (text: string) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\u200B?$`)

const rowOf = (page: Page, text: string) =>
  page
    .locator('.outline-item-row[data-placement-id]')
    .filter({ has: page.locator('.block-editor-input', { hasText: exactly(text) }) })
    .first()

const editorOf = (page: Page, text: string) => rowOf(page, text).locator('.block-editor-input').first()

/**
 * Focus the row reading `text` and put the caret at `offset` characters into
 * its text (`'end'` for the end). The keys can't do it: Home and End scroll
 * on macOS, and Cmd+→ stops at the end of the visual line.
 */
async function caretIn(page: Page, text: string, offset: number | 'end') {
  await editorOf(page, text).click()
  await page.evaluate((offset) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; const el = document.activeElement as HTMLElement
    const sel = inPage(window.getSelection())
    const range = document.createRange()
    if (offset === 'end') {
      range.selectNodeContents(el)
      range.collapse(false)
    } else {
      let left = offset
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      let node: Node | null = walker.nextNode()
      while (node && left > (node.textContent ?? '').length) {
        left -= (node.textContent ?? '').length
        node = walker.nextNode()
      }
      if (node) range.setStart(node, left)
      else range.selectNodeContents(el)
      range.collapse(true)
    }
    sel.removeAllRanges()
    sel.addRange(range)
  }, offset)
}

/**
 * Focus the row reading `text` and select the characters from `from` to `to`
 * of its text, as Shift+arrows would leave them.
 */
async function selectIn(page: Page, text: string, from: number, to: number) {
  await editorOf(page, text).click()
  await page.evaluate(([from, to]) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; const el = document.activeElement as HTMLElement
    const node = inPage(el.firstChild)
    const range = document.createRange()
    range.setStart(node, inPage(from))
    range.setEnd(node, inPage(to))
    const sel = inPage(window.getSelection())
    sel.removeAllRanges()
    sel.addRange(range)
  }, [from, to])
}

/** Focus the row reading `text` and put the caret just after its first pill. */
async function caretAfterPill(page: Page, text: string) {
  await editorOf(page, text).click()
  await page.evaluate(() => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; const pill = inPage((document.activeElement as HTMLElement).querySelector('.inline-link'))
    const range = document.createRange()
    range.setStartAfter(pill)
    range.collapse(true)
    const sel = inPage(window.getSelection())
    sel.removeAllRanges()
    sel.addRange(range)
  })
}

const blur = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())

async function undo(page: Page) {
  await page.keyboard.press('ControlOrMeta+z')
  await page.waitForTimeout(250)
}

async function redo(page: Page) {
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await page.waitForTimeout(250)
}

/**
 * Open Home with Groceries expanded: a section's rows start collapsed. Cmd+↓
 * opens the focused row and is not an undo step.
 */
async function openHome(page: Page) {
  await gotoSection(page, 'Notebook')
  await editorOf(page, 'Groceries').click()
  await page.keyboard.press('ControlOrMeta+ArrowDown')
  await page.waitForTimeout(300)
  await blur(page)
}

/** Quit, reopen, and read Home again: what the file kept. */
async function afterReload(ws: Workspace): Promise<Page> {
  await ws.page.waitForTimeout(500)
  const page = await ws.reopen()
  await openHome(page)
  return page
}

async function withHome(fn: (page: Page, ws: Workspace) => Promise<void>, source = SOURCE) {
  const ws = await launchWith(source)
  try {
    await openHome(ws.page)
    await expectScreen(ws.page, HOME)
    await fn(ws.page, ws)
  } finally {
    await ws.close()
  }
}

const replace = (lines: string[], from: string, to: string | string[]) =>
  lines.flatMap((l) => (l === from ? to : [l]))

// ---- text -----------------------------------------------------------------

test.describe('text', () => {
  test('typing is undone and redone', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.type(' and June')
      await blur(page)
      const typed = replace(HOME, 'Plans for May', 'Plans for May and June')
      await expectScreen(page, typed)

      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await expectScreen(page, typed)
      await undo(page)
      await expectScreen(page, HOME)

      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('a deleted character comes back', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.press('Backspace')
      const deleted = replace(HOME, 'Plans for May', 'Plans for Ma')
      await expectScreen(page, deleted)

      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await expectScreen(page, deleted)
      await undo(page)
      await expectScreen(page, HOME)

      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('a deleted word comes back', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.press('Alt+Backspace')
      const deleted = replace(HOME, 'Plans for May', 'Plans for ')
      await expectScreen(page, deleted)

      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await expectScreen(page, deleted)
      await undo(page)
      await expectScreen(page, HOME)

      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('a character deleted mid-word comes back where it was', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 5)
      await page.keyboard.press('Backspace')
      const deleted = replace(HOME, 'Plans for May', 'Plan for May')
      await expectScreen(page, deleted)
      await undo(page)
      await expectScreen(page, HOME)
      // The caret goes back to where the change was, so typing on continues there.
      await page.keyboard.type('X')
      await expectScreen(page, replace(HOME, 'Plans for May', 'PlansX for May'))
      await blur(page)
      await expectScreen(await afterReload(ws), replace(HOME, 'Plans for May', 'PlansX for May'))
    })
  })

  // A step ends where a Mac text field ends one (the user's answers,
  // 2026-10-05): the caret moved by an arrow key or a click, a switch
  // between typing and deleting, and a pause of two seconds.
  test('typing after the caret moved by an arrow is a step of its own', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.type(' and June')
      for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft')
      await page.keyboard.type('X')
      await blur(page)
      const both = replace(HOME, 'Plans for May', 'Plans for May andX June')
      await expectScreen(page, both)

      await undo(page)
      await expectScreen(page, replace(HOME, 'Plans for May', 'Plans for May and June'))
      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await redo(page)
      await expectScreen(page, both)
      await expectScreen(await afterReload(ws), both)
    })
  })

  test('typing after a click elsewhere in the row is a step of its own', async () => {
    await withHome(async (page) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.type('!')
      const input = page.locator('.block-editor-input', { hasText: 'Plans for May!' }).first()
      const box = present(await input.boundingBox())
      await page.mouse.click(box.x + 2, box.y + box.height / 2)
      await page.keyboard.type('Big ')
      await blur(page)
      await expectScreen(page, replace(HOME, 'Plans for May', 'Big Plans for May!'))

      await undo(page)
      await expectScreen(page, replace(HOME, 'Plans for May', 'Plans for May!'))
      await undo(page)
      await expectScreen(page, HOME)
    })
  })

  test('typing that turns to deleting is two steps', async () => {
    await withHome(async (page) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.type(' 2026')
      await page.keyboard.press('Backspace')
      await page.keyboard.press('Backspace')
      await blur(page)
      await expectScreen(page, replace(HOME, 'Plans for May', 'Plans for May 20'))

      await undo(page)
      await expectScreen(page, replace(HOME, 'Plans for May', 'Plans for May 2026'))
      await undo(page)
      await expectScreen(page, HOME)
    })
  })

  test('typing after a pause is a step of its own', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.type(' and')
      // `TYPING_PAUSE_MS`, and a margin.
      await page.waitForTimeout(2300)
      await page.keyboard.type(' June')
      await blur(page)
      const both = replace(HOME, 'Plans for May', 'Plans for May and June')
      await expectScreen(page, both)

      await undo(page)
      await expectScreen(page, replace(HOME, 'Plans for May', 'Plans for May and'))
      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await redo(page)
      await expectScreen(page, both)
      await expectScreen(await afterReload(ws), both)
    })
  })

  test('a pause inside an accent typed with a dead key ends no step', async () => {
    await withHome(async (page) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.type(', at')
      await page.waitForTimeout(2300)
      // The dead key opens a composition holding "´"; the next key ends it as "é".
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Input.imeSetComposition', { text: '´', selectionStart: 1, selectionEnd: 1 })
      await page.waitForTimeout(2300)
      await cdp.send('Input.insertText', { text: 'é' })
      await blur(page)
      await expectScreen(page, replace(HOME, 'Plans for May', 'Plans for May, até'))

      await undo(page)
      await expectScreen(page, replace(HOME, 'Plans for May', 'Plans for May, at'))
      await undo(page)
      await expectScreen(page, HOME)
    })
  })

  test('typing after an undo is a step of its own', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.press('Backspace')
      await page.keyboard.press('Backspace')
      await page.keyboard.press('Backspace')
      await expectScreen(page, replace(HOME, 'Plans for May', 'Plans for '))
      await undo(page)
      await expectScreen(page, HOME)

      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.type(' 2027')
      await expectScreen(page, replace(HOME, 'Plans for May', 'Plans for May 2027'))
      await undo(page)
      await expectScreen(page, HOME)

      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('two visits to two rows are two steps, undone last first', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'milk', 'end')
      await page.keyboard.type(' and bread')
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.type('!')
      await blur(page)
      const both = replace(replace(HOME, '  milk', '  milk and bread'), 'Plans for May', 'Plans for May!')
      await expectScreen(page, both)

      await undo(page)
      await expectScreen(page, replace(HOME, '  milk', '  milk and bread'))
      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await redo(page)
      await expectScreen(page, both)

      await expectScreen(await afterReload(ws), both)
    })
  })

  test('a new edit after an undo leaves nothing to redo', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.type('!')
      await blur(page)
      await undo(page)
      await expectScreen(page, HOME)
      await caretIn(page, 'milk', 'end')
      await page.keyboard.type('s')
      await blur(page)
      await redo(page)
      await expectScreen(page, replace(HOME, '  milk', '  milks'))
      await expectScreen(await afterReload(ws), replace(HOME, '  milk', '  milks'))
    })
  })

  test('undo while typing, before the autosave, keeps the file in step', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.type('xyz')
      // Straight away: the 300ms autosave is still pending.
      await page.keyboard.press('ControlOrMeta+z')
      await expectScreen(page, HOME)
      await page.waitForTimeout(800)
      await expectScreen(page, HOME)
      await expectScreen(await afterReload(ws), HOME)
    })
  })
})

// ---- rows -----------------------------------------------------------------

test.describe('rows', () => {
  test('Enter at the end makes a row; undo empties it, then takes it away', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.press('Enter')
      await page.waitForTimeout(300)
      await page.keyboard.type('book flights')
      const made = replace(HOME, 'Plans for May', ['Plans for May', 'book flights'])
      await expectScreen(page, made)

      await undo(page)
      await expectScreen(page, replace(HOME, 'Plans for May', ['Plans for May', '']))
      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await redo(page)
      await expectScreen(page, made)
      await undo(page)
      await undo(page)
      await expectScreen(page, HOME)

      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('Enter mid-text splits a row, and undo joins it again', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 5)
      await page.keyboard.press('Enter')
      // The new row drops the space it would start with, as the file does.
      const split = replace(HOME, 'Plans for May', ['Plans', 'for May'])
      await expectScreen(page, split)

      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await expectScreen(page, split)
      await undo(page)
      await expectScreen(page, HOME)

      await expectScreen(await afterReload(ws), HOME)
    })
  })

  // Enter on a selection takes the selected text out: the row keeps what came
  // before it, the new row holds what came after (backlog 01a214c1-f). The
  // removal and the split are one undo step.
  test('Enter on a selection in the middle of a row removes it and splits the row there; one undo brings both back', async () => {
    await withHome(async (page, ws) => {
      await selectIn(page, 'Plans for May', 5, 9)
      await page.keyboard.press('Enter')
      // The split is on screen by the next frame: the row feels instant.
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => { done(null) })))
      const split = replace(HOME, 'Plans for May', ['Plans', 'May'])
      expect(await screen(page)).toEqual(split)
      await expectScreen(page, split)

      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await expectScreen(page, split)
      await undo(page)
      await expectScreen(page, HOME)

      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('Enter on a selection from the start of a row removes it and makes an empty row above', async () => {
    await withHome(async (page, ws) => {
      await selectIn(page, 'Plans for May', 0, 6)
      await page.keyboard.press('Enter')
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => { done(null) })))
      const cut = replace(HOME, 'Plans for May', ['', 'for May'])
      expect(await screen(page)).toEqual(cut)
      await expectScreen(page, cut)
      await page.waitForTimeout(800)
      await expectScreen(await afterReload(ws), cut)
    })
  })

  test('Enter on a selection that reaches the end of a row removes it and makes an empty row after', async () => {
    await withHome(async (page, ws) => {
      await selectIn(page, 'Plans for May', 9, 13)
      await page.keyboard.press('Enter')
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => { done(null) })))
      const cut = replace(HOME, 'Plans for May', ['Plans for', ''])
      expect(await screen(page)).toEqual(cut)
      await expectScreen(page, cut)

      await undo(page)
      await expectScreen(page, HOME)
      await page.waitForTimeout(800)
      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('typing, then Enter: undo takes the new row first, then the typing', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.type(' 2027')
      await page.keyboard.press('Enter')
      await page.waitForTimeout(300)
      const typed = replace(HOME, 'Plans for May', 'Plans for May 2027')
      await expectScreen(page, replace(typed, 'Plans for May 2027', ['Plans for May 2027', '']))

      await undo(page)
      await expectScreen(page, typed)
      await undo(page)
      await expectScreen(page, HOME)

      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('typing, then Enter mid-text: undo joins the halves, then takes the typing', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.type(' 2027')
      await caretIn(page, 'Plans for May 2027', 5)
      await page.keyboard.press('Enter')
      const typed = replace(HOME, 'Plans for May', 'Plans for May 2027')
      await expectScreen(page, replace(typed, 'Plans for May 2027', ['Plans', 'for May 2027']))

      await undo(page)
      await expectScreen(page, typed)
      await undo(page)
      await expectScreen(page, HOME)

      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('Enter before a space: the new row reads the same on screen and after a reload', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 5)
      await page.keyboard.press('Enter')
      const split = replace(HOME, 'Plans for May', ['Plans', 'for May'])
      await expectScreen(page, split)
      await page.waitForTimeout(800)
      await expectScreen(await afterReload(ws), split)
    })
  })

  test('a split straight after typing keeps both halves in the file', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.type(' 2027')
      // No pause: the 300ms autosave of the whole text is still pending. The
      // split is mid-word: a heading can't start with a space in Org.
      await page.evaluate(() => {
        const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; const el = document.activeElement as HTMLElement
        const text = inPage(el.firstChild)
        const range = document.createRange()
        range.setStart(text, 3)
        range.collapse(true)
        inPage(getSelection()).removeAllRanges()
        inPage(getSelection()).addRange(range)
      })
      await page.keyboard.press('Enter')
      const split = replace(HOME, 'Plans for May', ['Pla', 'ns for May 2027'])
      await expectScreen(page, split)
      await page.waitForTimeout(800)
      await expectScreen(await afterReload(ws), split)
    })
  })

  test('typing in a row, then joining it to the row above: undo splits, then takes the typing', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'eggs', 'end')
      await page.keyboard.type(' x6')
      await caretIn(page, 'eggs x6', 0)
      await page.keyboard.press('Backspace')
      const joined = HOME.filter((l) => l !== '  eggs').map((l) => (l === '  milk' ? '  milkeggs x6' : l))
      await expectScreen(page, joined)
      await undo(page)
      await expectScreen(page, replace(HOME, '  eggs', '  eggs x6'))
      await undo(page)
      await expectScreen(page, HOME)
      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('a row edited earlier, then joined from above with Delete, comes back as edited', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'eggs', 'end')
      await page.keyboard.type(' x6')
      await blur(page)
      await caretIn(page, 'milk', 'end')
      await page.keyboard.press('Delete')
      const joined = HOME.filter((l) => l !== '  eggs').map((l) => (l === '  milk' ? '  milkeggs x6' : l))
      await expectScreen(page, joined)
      await undo(page)
      await expectScreen(page, replace(HOME, '  eggs', '  eggs x6'))
      await undo(page)
      await expectScreen(page, HOME)
      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('Backspace at the start joins two rows, and undo splits them again', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'eggs', 0)
      await page.keyboard.press('Backspace')
      const joined = HOME.filter((l) => l !== '  eggs').map((l) => (l === '  milk' ? '  milkeggs' : l))
      await expectScreen(page, joined)

      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await expectScreen(page, joined)
      await undo(page)
      await expectScreen(page, HOME)

      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('Backspace joining a row with children keeps them, and undo gives them back', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 0)
      await page.keyboard.press('Backspace')
      // Plans joins the last visible row above it, eggs.
      const joined = HOME.filter((l) => l !== 'Plans for May').map((l) => (l === '  eggs' ? '  eggsPlans for May' : l))
      await expectScreen(page, joined)
      await undo(page)
      await expectScreen(page, HOME)
      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('Delete at the end joins the next row, and undo splits them again', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'milk', 'end')
      await page.keyboard.press('Delete')
      const joined = HOME.filter((l) => l !== '  eggs').map((l) => (l === '  milk' ? '  milkeggs' : l))
      await expectScreen(page, joined)

      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await expectScreen(page, joined)
      await undo(page)
      await expectScreen(page, HOME)

      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('a row emptied and removed with Backspace: undo brings the row, then its text', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'eggs', 'end')
      for (let i = 0; i < 4; i++) await page.keyboard.press('Backspace')
      await expectScreen(page, replace(HOME, '  eggs', '  '))
      // The emptied row is saved before it goes.
      await expect.poll(() => hasEmptyHeading(ws)).toBe(true)
      await page.keyboard.press('Backspace')
      const gone = HOME.filter((l) => l !== '  eggs')
      await expectScreen(page, gone)
      // An empty row goes for good: out of the file, and nothing in the Trash
      // (the answer of 2026-12-01).
      await expect.poll(() => hasEmptyHeading(ws)).toBe(false)
      expect(trashText(ws)).not.toContain(':TRASHED:')

      await undo(page)
      await expectScreen(page, replace(HOME, '  eggs', '  '))
      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await redo(page)
      await expectScreen(page, gone)
      await expect.poll(() => hasEmptyHeading(ws)).toBe(false)
      expect(trashText(ws)).not.toContain(':TRASHED:')
      await undo(page)
      await undo(page)
      await expectScreen(page, HOME)

      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('Tab indents and Shift+Tab outdents, each undone', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.press('Tab')
      const indented = HOME.map((l) => (l === 'Plans for May' ? '  Plans for May' : l))
      await expectScreen(page, indented)
      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await expectScreen(page, indented)
      await undo(page)
      await expectScreen(page, HOME)

      await caretIn(page, 'eggs', 'end')
      await page.keyboard.press('Shift+Tab')
      const outdented = HOME.map((l) => (l === '  eggs' ? 'eggs' : l))
      await expectScreen(page, outdented)
      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await expectScreen(page, outdented)
      await undo(page)
      await expectScreen(page, HOME)

      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('typing, then Tab: undo takes the indent first, then the typing', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.type('!')
      await page.keyboard.press('Tab')
      await expectScreen(page, HOME.map((l) => (l === 'Plans for May' ? '  Plans for May!' : l)))
      await undo(page)
      await expectScreen(page, replace(HOME, 'Plans for May', 'Plans for May!'))
      await undo(page)
      await expectScreen(page, HOME)
      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('typing, then Shift+Tab: undo takes the outdent first, then the typing', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'eggs', 'end')
      await page.keyboard.type('!')
      await page.keyboard.press('Shift+Tab')
      await expectScreen(page, HOME.map((l) => (l === '  eggs' ? 'eggs!' : l)))
      await undo(page)
      await expectScreen(page, replace(HOME, '  eggs', '  eggs!'))
      await undo(page)
      await expectScreen(page, HOME)
      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('moving a row up and down, each undone', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.press('ControlOrMeta+Shift+ArrowUp')
      const up = ['Plans for May', 'Groceries', '  milk', '  eggs', 'Call [Eduardo] tomorrow', 'Eduardo #pessoa']
      await expectScreen(page, up)
      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await expectScreen(page, up)
      await undo(page)
      await expectScreen(page, HOME)

      await caretIn(page, 'milk', 'end')
      await page.keyboard.press('ControlOrMeta+Shift+ArrowDown')
      const down = replace(replace(HOME, '  milk', '  #'), '  eggs', '  milk').map((l) => (l === '  #' ? '  eggs' : l))
      await expectScreen(page, down)
      await undo(page)
      await expectScreen(page, HOME)

      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('a row dragged by its bullet, undone and redone', async () => {
    await withHome(async (page, ws) => {
      const bullet = await rowOf(page, 'Plans for May').locator('.outline-item-bullet').first().boundingBox()
      const target = await rowOf(page, 'Groceries').boundingBox()
      if (!bullet || !target) throw new Error('rows not laid out')
      const x = bullet.x + bullet.width / 2
      await page.mouse.move(x, bullet.y + bullet.height / 2)
      await page.mouse.down()
      // Into the top edge of Groceries: before it, at its depth.
      await page.mouse.move(x, target.y + 3, { steps: 10 })
      await page.waitForTimeout(150)
      await page.mouse.up()
      const up = ['Plans for May', 'Groceries', '  milk', '  eggs', 'Call [Eduardo] tomorrow', 'Eduardo #pessoa']
      await expectScreen(page, up)
      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await expectScreen(page, up)
      await undo(page)
      await expectScreen(page, HOME)
      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('two moves in a row, undone one at a time', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Eduardo', 'end')
      await page.keyboard.press('ControlOrMeta+Shift+ArrowUp')
      await expectScreen(page, ['Groceries', '  milk', '  eggs', 'Plans for May', 'Eduardo #pessoa', 'Call [Eduardo] tomorrow'])
      await page.keyboard.press('ControlOrMeta+Shift+ArrowUp')
      await expectScreen(page, ['Groceries', '  milk', '  eggs', 'Eduardo #pessoa', 'Plans for May', 'Call [Eduardo] tomorrow'])
      await undo(page)
      await expectScreen(page, ['Groceries', '  milk', '  eggs', 'Plans for May', 'Eduardo #pessoa', 'Call [Eduardo] tomorrow'])
      await undo(page)
      await expectScreen(page, HOME)
      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('a row deleted with its children comes back whole', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Groceries', 'end')
      await page.keyboard.press('ControlOrMeta+Shift+Backspace')
      const gone = HOME.filter((l) => !['Groceries', '  milk', '  eggs'].includes(l))
      await expectScreen(page, gone)
      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await expectScreen(page, gone)
      await undo(page)
      await expectScreen(page, HOME)
      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('a multi-line paste is one step', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.evaluate(() => {
        const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; const data = new DataTransfer()
        data.setData('text/plain', ' 1\ntwo\nthree')
        inPage(document.activeElement).dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
      })
      const pasted = replace(HOME, 'Plans for May', ['Plans for May 1', 'two', 'three'])
      await expectScreen(page, pasted)
      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await expectScreen(page, pasted)
      await undo(page)
      await expectScreen(page, HOME)
      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('selected rows indented and moved together, each undone', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.press('Shift+ArrowDown')
      await page.keyboard.press('Shift+ArrowDown')
      await expect(page.locator('.outline-item-row.is-selected')).toHaveCount(2)
      await page.keyboard.press('Tab')
      const indented = HOME.map((l) => (l === 'Plans for May' || l === 'Call [Eduardo] tomorrow' ? `  ${l}` : l))
      await expectScreen(page, indented)
      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await expectScreen(page, indented)
      await undo(page)
      await expectScreen(page, HOME)

      await expect(page.locator('.outline-item-row.is-selected')).toHaveCount(2)
      await page.keyboard.press('ControlOrMeta+Shift+ArrowUp')
      const up = ['Plans for May', 'Call [Eduardo] tomorrow', 'Groceries', '  milk', '  eggs', 'Eduardo #pessoa']
      await expectScreen(page, up)
      await undo(page)
      await expectScreen(page, HOME)
      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('selected rows deleted together come back together', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      // At the end of the text, the first press selects the row, the next grows it.
      await page.keyboard.press('Shift+ArrowDown')
      await page.keyboard.press('Shift+ArrowDown')
      await expect(page.locator('.outline-item-row.is-selected')).toHaveCount(2)
      await page.keyboard.press('Backspace')
      const gone = HOME.filter((l) => l !== 'Plans for May' && l !== 'Call [Eduardo] tomorrow')
      await expectScreen(page, gone)
      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await expectScreen(page, gone)
      await undo(page)
      await expectScreen(page, HOME)
      await expectScreen(await afterReload(ws), HOME)
    })
  })
})

// ---- tags -----------------------------------------------------------------

test.describe('tags', () => {
  test('a tag typed with # comes off, and its text does not come back', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.type(' #pes')
      await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('pessoa')
      await page.keyboard.press('Enter')
      const tagged = replace(HOME, 'Plans for May', 'Plans for May #pessoa')
      await expectScreen(page, tagged)

      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await expectScreen(page, tagged)
      await undo(page)
      await expectScreen(page, HOME)

      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('a new tag made by typing comes off', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.type(' #trip')
      await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('trip')
      await page.waitForTimeout(500)
      await page.keyboard.press('Enter')
      const tagged = replace(HOME, 'Plans for May', 'Plans for May #trip')
      await expectScreen(page, tagged)

      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await expectScreen(page, tagged)
      await undo(page)
      await expectScreen(page, HOME)

      const reloaded = await afterReload(ws)
      await expectScreen(reloaded, HOME)
      // The tag the gesture made goes too.
      expect(fileTags(ws)).toEqual(['pessoa'])
    })
  })

  test("a tag's template copied onto a row goes with the tag", async () => {
    const withTemplate = SOURCE.replace(
      '** Properties',
      `*** projeto\n**** Template\n:PROPERTIES:\n:ID: ee000000-0000-4000-a000-0000000000f2\n:CREATED: [2026-09-28 Mon 09:00]\n:KIND: template\n:END:\n***** Goals\n***** Risks\n** Properties`,
    )
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.type(' #proj')
      await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('projeto')
      await page.keyboard.press('Enter')
      // The copied rows arrive collapsed, as a section's rows start.
      await page.waitForTimeout(400)
      await page.keyboard.press('ControlOrMeta+ArrowDown')
      await blur(page)
      const tagged = replace(HOME, 'Plans for May', ['Plans for May #projeto', '  Goals', '  Risks'])
      await expectScreen(page, tagged)
      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await expectScreen(page, tagged)
      await undo(page)
      await expectScreen(page, HOME)
      await expectScreen(await afterReload(ws), HOME)
      // The rows the tag made went for good: nothing of them in the Trash
      // (the answer of 2026-11-13, take-away.ts).
      expect(trashText(ws)).not.toMatch(/Goals|Risks/)
    }, withTemplate)
  })

  test('a tag taken off with its chip comes back', async () => {
    await withHome(async (page, ws) => {
      const chip = rowOf(page, 'Eduardo').locator('.block-tag', { hasText: 'pessoa' })
      await chip.hover()
      await chip.locator('.block-tag-remove').click()
      const untagged = replace(HOME, 'Eduardo #pessoa', 'Eduardo')
      await expectScreen(page, untagged)

      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await expectScreen(page, untagged)
      await undo(page)
      await expectScreen(page, HOME)

      await expectScreen(await afterReload(ws), HOME)
      expect(fileValues(ws, EDUARDO, 'role')).toEqual(['designer'])
    })
  })
})

test.describe('renaming a tag', () => {
  test('a tag renamed in the Tags outline is renamed back, on its row and its nodes, in one step', async () => {
    await withHome(async (page, ws) => {
      await gotoSection(page, 'Tags')
      await caretIn(page, 'pessoa', 'end')
      await page.keyboard.type('l')
      await blur(page)
      await expect(editorOf(page, 'pessoal')).toBeVisible()
      await expect.poll(() => fileTags(ws)).toEqual(['pessoal'])

      await undo(page)
      await expect(editorOf(page, 'pessoa')).toBeVisible()
      await expect.poll(() => fileTags(ws)).toEqual(['pessoa'])
      await redo(page)
      await expect(editorOf(page, 'pessoal')).toBeVisible()
      await undo(page)
      await expect(editorOf(page, 'pessoa')).toBeVisible()

      const reloaded = await afterReload(ws)
      await expectScreen(reloaded, HOME)
      expect(fileTags(ws)).toEqual(['pessoa'])
    })
  })
})

// ---- values ---------------------------------------------------------------

/** Hoist Eduardo, whose properties show under the title. */
async function openEduardo(page: Page) {
  await rowOf(page, 'Eduardo').locator('.outline-item-bullet').first().dblclick()
  await expect(page.locator('.hoist-title')).toHaveText('Eduardo')
  await page.waitForTimeout(400)
}

function valuesOf(page: Page, key: string) {
  return page
    .locator('.property-table-row')
    .filter({ has: page.locator('.property-table-key .clone-pill', { hasText: new RegExp(`^${key}$`) }) })
    .first()
    .locator('.property-field-values .outline-item-row')
}

/** A field's values on screen. An emptied field keeps a blank cell for the caret; it holds no value. */
const valueTexts = (page: Page, key: string) =>
  valuesOf(page, key).evaluateAll((rows) =>
    rows
      .map((r) => (r.querySelector('.block-editor-input, .pill-widget')?.textContent ?? '').replace(/\u200B/g, ''))
      .filter((t) => t !== ''),
  )

const expectValues = (page: Page, key: string, values: string[]) =>
  expect.poll(() => valueTexts(page, key), { timeout: 5000 }).toEqual(values)

test.describe('values', () => {
  test('a value removed from a field comes back', async () => {
    await withHome(async (page, ws) => {
      await openEduardo(page)
      await expectValues(page, 'role', ['designer'])
      await valuesOf(page, 'role').first().locator('.block-editor-input, .pill-widget').first().click()
      await page.keyboard.press('ControlOrMeta+Shift+Backspace')
      await expectValues(page, 'role', [])

      await undo(page)
      await expectValues(page, 'role', ['designer'])
      await redo(page)
      await expectValues(page, 'role', [])
      await undo(page)
      await expectValues(page, 'role', ['designer'])

      await blur(page)
      await page.waitForTimeout(1500)
      expect(fileValues(ws, EDUARDO, 'role')).toEqual(['designer'])
    })
  })

  test("a value's text edited is put back", async () => {
    await withHome(async (page, ws) => {
      await openEduardo(page)
      const cell = valuesOf(page, 'role').first().locator('.block-editor-input').first()
      await cell.click()
      await page.keyboard.press('Alt+Backspace')
      await page.keyboard.type('engineer')
      await blur(page)
      await expectValues(page, 'role', ['engineer'])

      // Deleting, then typing: two steps, as in a Mac text field (the user's
      // answer, 2026-10-05). The first takes the typing, the second the delete.
      await undo(page)
      await expectValues(page, 'role', [])
      await undo(page)
      await expectValues(page, 'role', ['designer'])
      await redo(page)
      await redo(page)
      await expectValues(page, 'role', ['engineer'])
      await undo(page)
      await undo(page)
      await expectValues(page, 'role', ['designer'])

      await page.waitForTimeout(1500)
      expect(fileValues(ws, EDUARDO, 'role')).toEqual(['designer'])
    })
  })

  test('a value added to an empty field comes off', async () => {
    await withHome(async (page, ws) => {
      // Plans takes #pessoa, so it has an empty `role`.
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.type(' #pes')
      await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('pessoa')
      await page.keyboard.press('Enter')
      await expectScreen(page, replace(HOME, 'Plans for May', 'Plans for May #pessoa'))
      await rowOf(page, 'Plans for May').locator('.outline-item-bullet').first().dblclick()
      await expect(page.locator('.hoist-title')).toHaveText('Plans for May')
      await page.waitForTimeout(400)

      await openFieldFromTray(page, 'Role')
      await page
        .locator('.property-table-row')
        .filter({ has: page.locator('.property-table-key .clone-pill', { hasText: /^role$/ }) })
        .first()
        .locator('.outline-item-add-row')
        .first()
        .click()
      await page.waitForTimeout(400)
      await page.keyboard.type('planner')
      await blur(page)
      await expectValues(page, 'role', ['planner'])

      await undo(page)
      await expectValues(page, 'role', [])
      await redo(page)
      await expectValues(page, 'role', ['planner'])
      await undo(page)
      await expectValues(page, 'role', [])
      // The tag is a step before it, still on.
      await expect(page.locator('.hoist-title-wrapper .block-tag-name').first()).toHaveText('pessoa')
    })
  })
})

// ---- a tag's fields -------------------------------------------------------

async function openPessoaFields(page: Page) {
  await gotoSection(page, 'Tags')
  const pessoa = page.locator('.outline-item-row').filter({ has: page.locator('.block-editor-input', { hasText: /^pessoa$/ }) }).first()
  await pessoa.locator('.outline-item-bullet').first().click()
  await page.waitForTimeout(400)
  const fields = page.locator('.outline-item-row').filter({ has: page.locator('.block-editor-input', { hasText: /^Fields$/ }) }).first()
  await fields.locator('.outline-item-bullet').first().dblclick()
  await page.waitForTimeout(600)
}

const fieldRows = (page: Page) =>
  page.locator('.app-main .outline-item-row[data-placement-id]').evaluateAll((rows) =>
    rows.map((r) => (r.querySelector('.block-editor-input, .pill-widget, .clone-pill')?.textContent ?? '').replace(/\u200B/g, '').trim()),
  )

test.describe("a tag's fields", () => {
  test('a field picked into Fields comes off in one press, row and all', async () => {
    await withHome(async (page, ws) => {
      await openPessoaFields(page)
      await expect.poll(() => fieldRows(page)).toEqual(['role'])
      await page.locator('.outline-item-add-row').first().click()
      await page.waitForTimeout(500)
      await page.keyboard.type('not')
      await page.keyboard.press('ArrowDown')
      await page.waitForTimeout(500)
      await expect(page.locator('.field-candidate.mention-autocomplete-item--selected')).toContainText('notes')
      await page.keyboard.press('Enter')
      await page.waitForTimeout(800)
      // The pick opens a new row below; left empty, it goes without a step.
      await blur(page)
      await expect.poll(() => fieldRows(page)).toEqual(['role', 'notes'])

      // What is undone is adding a field: the row, its name and the pick
      // go in one press (the user's answer, 2026-10-05).
      await undo(page)
      await expect.poll(() => fieldRows(page)).toEqual(['role'])
      await redo(page)
      await expect.poll(() => fieldRows(page)).toEqual(['role', 'notes'])
      await undo(page)
      await expect.poll(() => fieldRows(page)).toEqual(['role'])

      await page.waitForTimeout(1500)
      expect(fileFields(ws, 'pessoa')).toEqual(['role'])
    })
  })

  test('a new field typed into Fields comes off in one press, definition and all', async () => {
    await withHome(async (page, ws) => {
      await openPessoaFields(page)
      await page.locator('.outline-item-add-row').first().click()
      await page.waitForTimeout(500)
      await page.keyboard.type('age')
      await page.waitForTimeout(500)
      // Enter opens a row below, and leaving the typed row makes it a field.
      await page.keyboard.press('Enter')
      await page.waitForTimeout(800)
      await blur(page)
      await expect.poll(() => fieldRows(page)).toEqual(['role', 'age'])
      await expect.poll(() => fileDefinitions(ws)).toContain('age')

      // One press takes the field, its row and its definition.
      await undo(page)
      await expect.poll(() => fieldRows(page)).toEqual(['role'])
      await page.waitForTimeout(1500)
      expect(fileDefinitions(ws)).not.toContain('age')
      await redo(page)
      await expect.poll(() => fieldRows(page)).toEqual(['role', 'age'])
      await undo(page)
      await expect.poll(() => fieldRows(page)).toEqual(['role'])

      await page.waitForTimeout(1500)
      expect(fileFields(ws, 'pessoa')).toEqual(['role'])
      expect(fileDefinitions(ws)).not.toContain('age')
    })
  })

  test('a field removed from Fields comes back, and so do its values', async () => {
    await withHome(async (page, ws) => {
      await openPessoaFields(page)
      const role = page.locator('.app-main .outline-item-row[data-placement-id]').first()
      await role.locator('.block-editor-input, .pill-widget, .clone-pill').first().click()
      await page.keyboard.press('ControlOrMeta+Shift+Backspace')
      await expect.poll(() => fieldRows(page)).toEqual([])

      await undo(page)
      await expect.poll(() => fieldRows(page)).toEqual(['role'])
      await redo(page)
      await expect.poll(() => fieldRows(page)).toEqual([])
      await undo(page)
      await expect.poll(() => fieldRows(page)).toEqual(['role'])

      await page.waitForTimeout(1500)
      expect(fileFields(ws, 'pessoa')).toEqual(['role'])
      expect(fileValues(ws, EDUARDO, 'role')).toEqual(['designer'])
    })
  })
})

// ---- pills, links and nodes -----------------------------------------------

test.describe('pills and links', () => {
  test('a mention comes off with the text that made it', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.type(' with @Edua')
      // "Call Eduardo tomorrow" matches too, and it can rank first: results go
      // by last edit, and since 2026-09-29 rows keep their real times. Step
      // down to the node itself.
      const selectedTitle = page.locator('.mention-autocomplete-item--selected .suggestion-row-title')
      await expect(page.locator('.mention-autocomplete-item').first()).toBeVisible()
      for (let i = 0; i < 5 && (await selectedTitle.innerText().catch(() => '')).trim() !== 'Eduardo'; i++) {
        await page.keyboard.press('ArrowDown')
      }
      await expect(selectedTitle).toHaveText('Eduardo')
      await page.keyboard.press('Enter')
      await blur(page)
      const linked = replace(HOME, 'Plans for May', 'Plans for May with [Eduardo]')
      await expectScreen(page, linked)

      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await expectScreen(page, linked)
      await undo(page)
      await expectScreen(page, HOME)

      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('a deleted pill comes back', async () => {
    await withHome(async (page, ws) => {
      await caretAfterPill(page, 'Call Eduardo tomorrow')
      await page.keyboard.press('Backspace')
      await page.keyboard.press('Backspace')
      // The pill goes with one of the spaces beside it.
      const gone = replace(HOME, 'Call [Eduardo] tomorrow', 'Call tomorrow')
      await expectScreen(page, gone)

      await undo(page)
      await expectScreen(page, HOME)
      await redo(page)
      await expectScreen(page, gone)
      await undo(page)
      await expectScreen(page, HOME)

      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('a node made from a mention goes with the mention', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.type(' @Lisbon trip')
      await expect(page.locator('.mention-autocomplete-create')).toBeVisible()
      // Create is below any match; with none, it is the one highlighted.
      await page.locator('.mention-autocomplete-create').dispatchEvent('mousedown')
      await page.waitForTimeout(400)
      await blur(page)
      const linked = replace(HOME, 'Plans for May', 'Plans for May [Lisbon trip]')
      await expectScreen(page, linked)
      await expect.poll(() => fileLibrary(ws)).toContain('Lisbon trip')

      // One gesture, one step: the link and the node it made go together.
      await undo(page)
      await expectScreen(page, HOME)
      await page.waitForTimeout(1500)
      expect(fileLibrary(ws)).not.toContain('Lisbon trip')

      await redo(page)
      await expectScreen(page, linked)
      await undo(page)
      await expectScreen(page, HOME)
      await page.waitForTimeout(1500)
      expect(fileLibrary(ws)).not.toContain('Lisbon trip')
    })
  })
})

test.describe('links from a selection', () => {
  test('selected text made a link to a new node: undo takes both', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      // Select "May", then @.
      await page.evaluate(() => {
        const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; const el = document.activeElement as HTMLElement
        const text = inPage(el.firstChild)
        const range = document.createRange()
        range.setStart(text, 10)
        range.setEnd(text, 13)
        inPage(getSelection()).removeAllRanges()
        inPage(getSelection()).addRange(range)
      })
      await page.keyboard.type('@')
      const create = page.locator('.mention-autocomplete-create', { hasText: 'Create "May"' })
      await expect(create).toBeVisible()
      await create.dispatchEvent('mousedown')
      await page.waitForTimeout(400)
      await blur(page)
      const linked = replace(HOME, 'Plans for May', 'Plans for [May]')
      await expectScreen(page, linked)
      await expect.poll(() => fileLibrary(ws)).toContain('May')

      await undo(page)
      await expectScreen(page, HOME)
      await page.waitForTimeout(1500)
      expect(fileLibrary(ws)).not.toContain('May')
      await redo(page)
      await expectScreen(page, linked)
      await undo(page)
      await expectScreen(page, HOME)
      await expectScreen(await afterReload(ws), HOME)
    })
  })
})

// ---- checkboxes, notes, search nodes, titles ------------------------------

test.describe('tasks', () => {
  test('"[] " typed at the start makes a task; undo takes the box and leaves the text', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 0)
      await page.keyboard.type('[] ')
      const box = rowOf(page, 'Plans for May').locator('.task-checkbox')
      await expect(box).toHaveCount(1)
      await blur(page)
      await undo(page)
      await expect(box).toHaveCount(0)
      await expectScreen(page, HOME)
      await redo(page)
      await expect(box).toHaveCount(1)
      await expectScreen(page, HOME)
      await undo(page)
      await expect(box).toHaveCount(0)
      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('a checkbox added with Cmd+Enter comes off', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.press('ControlOrMeta+Enter')
      const box = rowOf(page, 'Plans for May').locator('.task-checkbox, [role="checkbox"]')
      await expect(box).toHaveCount(1)
      await undo(page)
      await expect(box).toHaveCount(0)
      await redo(page)
      await expect(box).toHaveCount(1)
      await undo(page)
      await expect(box).toHaveCount(0)
      const reloaded = await afterReload(ws)
      await expect(rowOf(reloaded, 'Plans for May').locator('.task-checkbox, [role="checkbox"]')).toHaveCount(0)
    })
  })
})

test.describe('notes, search nodes and titles', () => {
  test('a note typed under a row comes off', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.press('Alt+Enter')
      const note = page.locator('textarea[data-note-for]').first()
      await expect(note).toBeFocused()
      await page.keyboard.type('book the flat')
      await blur(page)
      await expect(note).toHaveValue('book the flat')
      // A person's pause: leaving the note saves it first.
      await page.waitForTimeout(300)
      await undo(page)
      await expect(page.locator('textarea[data-note-for]')).toHaveCount(0)
      await redo(page)
      await expect(page.locator('textarea[data-note-for]').first()).toHaveValue('book the flat')
      await undo(page)
      await expect(page.locator('textarea[data-note-for]')).toHaveCount(0)
      await page.waitForTimeout(1500)
      expect(readOrg(ws)).not.toContain('book the flat')
    })
  })

  test('"?" on a new row makes a search node, and undo makes it a row again', async () => {
    await withHome(async (page, ws) => {
      await caretIn(page, 'Plans for May', 'end')
      await page.keyboard.press('Enter')
      await page.waitForTimeout(300)
      await page.keyboard.type('?')
      await expect(page.locator('.search-setup-panel, .search-node, [data-kind="search"]').first()).toBeVisible()
      await undo(page)
      await expect(page.locator('.search-setup-panel, .search-node, [data-kind="search"]')).toHaveCount(0)
      await undo(page)
      await expectScreen(page, HOME)
      await expectScreen(await afterReload(ws), HOME)
    })
  })

  test('a tag typed into a hoisted title comes off', async () => {
    await withHome(async (page, ws) => {
      await rowOf(page, 'Plans for May').locator('.outline-item-bullet').first().dblclick()
      const title = page.locator('.hoist-title')
      await expect(title).toHaveText('Plans for May')
      await title.click()
      await page.evaluate(() => {
        const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; const el = document.activeElement as HTMLElement
        const range = document.createRange()
        range.selectNodeContents(el)
        range.collapse(false)
        inPage(getSelection()).removeAllRanges()
        inPage(getSelection()).addRange(range)
      })
      await page.keyboard.type(' #pes')
      await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('pessoa')
      await page.keyboard.press('Enter')
      const chip = page.locator('.hoist-title-wrapper .block-tag-name')
      await expect(chip).toHaveText('pessoa')
      await undo(page)
      await expect(chip).toHaveCount(0)
      await expect(title).toHaveText('Plans for May')
      await redo(page)
      await expect(chip).toHaveText('pessoa')
      await expect(title).toHaveText('Plans for May')
      await undo(page)
      await expect(chip).toHaveCount(0)
      await expectScreen(await afterReload(ws), HOME)
    })
  })
})
