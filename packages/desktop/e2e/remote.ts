// What the specs of other people's nodes share (docs/plans/n5-remote-nodes.md,
// step 14): two scratch instances, each behind a proxy that counts the
// requests and can change an answer, with Ana's reading list on the first and
// Rui's field notes on the second, published through `remote-author.ts`; the
// launch's environment that turns reading on; the reader's workspace, with an
// empty row, a sentence and a row for Rui's node; and the reader's gestures and
// what they leave in the files and in the cache. Every name and text is
// invented. The instances and proxies start once for a spec file and are
// stopped by their pids at its end.

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { present, referenceAddress, type PublicKeyHex } from '@aleph/shared'
import { drawer } from '../test-support/org-headings.js'
import { startProxiedInstance, type ProxyInstance } from '../test-support/proxy-instance.js'
import { publishAs, readingListRows, type RemoteAuthorFixture } from '../test-support/remote-author.js'
import { BOOKS, LIST, NOTES, TITLES } from '../test-support/reading-list.js'
import type { ScratchInstance } from '../test-support/scratch-instance.js'
import { editorOf, rowOf } from './rows.js'
import { gotoSection, workspaceText } from './workspace.js'

export { BOOKS, LIST, NOTES, TITLES }

/** Reading on: the dev channel reads other people's nodes where identity is on (Q1). */
export const READING_ENV: Record<string, string> = { ALEPH_IDENTITY: '1' }

/** A read waits on an instance and its checks; a row's next state comes within this. */
export const WITHIN = 15_000

/** One instance, served at the domain of the proxy in front of it, which every request of the app goes through. */
export interface Site {
  instance: ScratchInstance
  proxy: ProxyInstance
}

/** The two instances of a spec. */
export interface Remote {
  ana: Site
  rui: Site
  stop: () => Promise<void>
}

/** Both instances, each behind its proxy. Stopped with `stop`. */
export async function startRemote(): Promise<Remote> {
  const ana = await startProxiedInstance({ registration: 'open' })
  const rui = await startProxiedInstance({ registration: 'open' }).catch(async (error: unknown) => {
    await stopSite(ana)
    throw error
  })
  return {
    ana,
    rui,
    stop: async () => {
      await stopSite(ana)
      await stopSite(rui)
    },
  }
}

async function stopSite(site: Site): Promise<void> {
  await site.proxy.stop()
  await site.instance.stop()
}

/** The site emptied for a test: the instance's data wiped and the proxy back to forwarding everything at once. */
export async function freshSite(site: Site): Promise<void> {
  site.proxy.tamper = null
  site.proxy.replay.clear()
  site.proxy.delayMs = 0
  await site.instance.restart({ registration: 'open', wipe: true })
  site.proxy.counts.clear()
}

/** How many requests the proxy of `site` had, on every path. */
export const requests = (site: Site): number => [...site.proxy.counts.values()].reduce((a, b) => a + b, 0)

export const ANA = { handle: 'ana', name: 'Ana Lima' } as const
export const RUI = { handle: 'rui', name: 'Rui Costa' } as const

/** The tag and the note Ana's list carries, besides its icon. */
export const LIST_TAG = 'books'
export const LIST_NOTE = 'What I read this year'

/** Rui's node, with two rows under it. */
export const FIELD_NOTES = 'ae000000-0000-4000-a000-000000000001'
export const FIELD_ROWS = ['Tide pools', 'Lichen on the wall']

/** Ana's reading list on `site`: the list with its tag and its note, its 12 books and their 27 notes. */
export async function publishAna(site: Site): Promise<RemoteAuthorFixture> {
  const rows = [{ ...readingListRows(), tags: [LIST_TAG], note: LIST_NOTE }]
  return publishAs(site.instance, { ...ANA, rows })
}

/** Rui's field notes on `site`. */
export async function publishRui(site: Site): Promise<RemoteAuthorFixture> {
  const rows = [{ id: FIELD_NOTES, content: 'Field notes', children: FIELD_ROWS.map((content) => ({ content })) }]
  return publishAs(site.instance, { ...RUI, rows })
}

/** The address a reference to node `id` of `author` on `site` holds in the file (D6). */
export const referenceOf = (site: Site, author: PublicKeyHex, id: string): string => referenceAddress({ domain: site.proxy.domain, author, id })

/** The reference to `id` as the file writes it, named `name`. */
export const linkTo = (site: Site, author: PublicKeyHex, id: string, name: string): string => `[[${referenceOf(site, author, id)}][${name}]]`

const ROOT = '00000000-0000-0000-0000-000000000001'
const HOME = '00000000-0000-0000-0000-000000000008'
const id = (n: number): string => `ae100000-0000-4000-a000-${String(n).padStart(12, '0')}`

/** The reader's rows: an empty one, a sentence, a second empty one, and a row of their own after them. */
export const EMPTY = id(1)
export const SENTENCE = id(2)
export const SECOND = id(3)
export const AFTER = id(4)

/** The reader's workspace; `extra`, more rows of Home's, after the others. */
export const readerWorkspace = (extra = ''): string =>
  `* Root\n${drawer(ROOT)}` +
  `** Home\n${drawer(HOME)}` +
  `*** \n${drawer(EMPTY)}` +
  `*** See\n${drawer(SENTENCE)}` +
  `*** \n${drawer(SECOND)}` +
  `*** Kept for later\n${drawer(AFTER)}` +
  extra

/** A row of Home's, as `readerWorkspace`'s `extra` takes it. */
export const homeRow = (title: string, of: string): string => `*** ${title}\n${drawer(of)}`

/** The workspace's text as a load reads it. */
export const fileText = (dir: string): string => workspaceText(dir)

/** The heading line of block `of` in the workspace's files, the line before its drawer; empty when no file holds it. */
export function rowLine(dir: string, of: string): string {
  const text = fileText(dir)
  const at = text.indexOf(`:PROPERTIES:\n:ID: ${of}\n`)
  if (at < 0) return ''
  const lines = text.slice(0, at).split('\n')
  return lines[lines.length - 2] ?? ''
}

/** A moment as the app's clock takes it from `ALEPH_NOW`: an ISO time in local time, to the second. */
export function localTime(ms: number): string {
  const d = new Date(ms)
  const two = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`
}

/** The Notebook, with the reader's rows on screen. */
export async function toHome(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  await expect(rowOf(page, AFTER)).toBeVisible()
}

/** Puts `text` on the system clipboard, as a copy in another app does. */
export async function toClipboard(app: ElectronApplication, text: string): Promise<void> {
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), text)
}

/** The caret at the end of row `of`'s text. */
export async function caretAtEnd(page: Page, of: string): Promise<void> {
  const editor = editorOf(page, of)
  await editor.click()
  await editor.evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    const selection = getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
  })
}

/** `text` pasted at the end of row `of`, with Cmd+V. */
export async function pasteAtEnd(page: Page, app: ElectronApplication, of: string, text: string): Promise<void> {
  await caretAtEnd(page, of)
  await toClipboard(app, text)
  await page.keyboard.press('ControlOrMeta+v')
}

/** The main pane, where a row is drawn once (Pinned and Recent draw it too). */
export const mainPane = (page: Page): Locator => page.locator('.app-main:not(.app-main--side)')

/** Row `of` in the main pane. */
export const mainRow = (page: Page, of: string): Locator => mainPane(page).locator(`.outline-item-row[data-row-block-id="${of}"]`).first()

/** The block of row `of` in the main pane: the row and everything drawn under it. */
export const mainItem = (page: Page, of: string): Locator => mainPane(page).locator(`.outline-item:has(> .outline-item-row[data-row-block-id="${of}"])`).first()

/** The node's own text in row `of`, which is that node and has no link's look once its editor closes. */
export const placedIn = (page: Page, of: string): Locator => mainRow(page, of).locator('.clone-pill').first()

/** The pill of the reference in row `of`. */
export const pillIn = (page: Page, of: string): Locator => mainRow(page, of).locator('.web-link, .auto-link').first()

/** Every row drawn for another person's node under the row `of`, at any level. */
export const drawnRows = (page: Page, of: string): Locator => mainItem(page, of).locator('.remote-rows .outline-item-row')

/** The drawn row of the author's node `id` under the row `of`. */
export const drawnRow = (page: Page, of: string, author: PublicKeyHex, idOf: string): Locator =>
  mainItem(page, of).locator(`.outline-item-row[data-row-block-id$="/${author}/${idOf}"]`).first()

/** The text of each row drawn right under row `of` for the node its reference names, in order, none deeper. */
export async function nodeRowTexts(page: Page, of: string): Promise<string[]> {
  return mainItem(page, of).evaluate((item) =>
    [...item.querySelectorAll('.remote-rows > .outline-item > .outline-item-row')].map((row) =>
      (row.querySelector('.block-editor-input')?.textContent ?? '').replace(/\u200b/g, '').trim(),
    ),
  )
}

/** The line under row `of` for a state that isn't "shown". */
export const stateLineOf = (page: Page, of: string): Locator => mainItem(page, of).locator('.remote-note--state').first()

/** The mark at row `of`'s end. */
export const markOf = (page: Page, of: string): Locator => mainRow(page, of).locator('.remote-mark').first()

/** The pill's toolbar. */
export const toolbarOf = (page: Page): Locator => page.locator('.floating-toolbar[aria-label="Link"]')

/** A toast's words. */
export const toastOf = (page: Page): Locator => page.locator('.toast')

/** Opens the pill's toolbar of row `of` with a press on its name. */
export async function openToolbar(page: Page, of: string): Promise<void> {
  const box = present(await pillIn(page, of).boundingBox())
  await page.mouse.click(box.x + box.width - 6, box.y + box.height / 2)
  await expect(toolbarOf(page)).toBeVisible()
}

/** The caret right of the node row `of` is: pressed, then → out of it. */
export async function caretBeside(page: Page, of: string): Promise<void> {
  await placedIn(page, of).click()
  await page.keyboard.press('ArrowRight')
}

/** What row `of` draws as the node's name: its own text on a row that is the node, else the pill's current name over it, or the file's. */
export async function drawnName(page: Page, of: string): Promise<string> {
  const placed = placedIn(page, of)
  if ((await placed.count()) > 0) return (await placed.textContent()) ?? ''
  return pillIn(page, of).evaluate((pill) => {
    const after = getComputedStyle(pill, '::after').content
    if (after !== 'none' && after !== '' && after !== 'normal') return JSON.parse(after) as string
    return pill.querySelector('.web-link-label')?.textContent ?? ''
  })
}

/**
 * Every file of the workspace's folder and the bytes it holds, by its path in
 * the folder, the test's app data (kept inside it) left out.
 */
export function folderBytes(dir: string): Map<string, string> {
  const out = new Map<string, string>()
  const walk = (at: string): void => {
    for (const name of readdirSync(at)) {
      const path = join(at, name)
      const place = relative(dir, path)
      if (place === 'userdata') continue
      if (statSync(path).isDirectory()) walk(path)
      else out.set(place, readFileSync(path).toString('base64'))
    }
  }
  walk(dir)
  return out
}

/** The reader's cache of other people's nodes, `remote.db`, beside the workspace's index. */
function cacheFile(dir: string): string | null {
  const root = join(dir, 'userdata', 'workspaces')
  for (const key of readdirSync(root)) {
    const file = join(root, key, 'remote.db')
    try {
      if (statSync(file).isFile()) return file
    } catch {
      continue
    }
  }
  return null
}

/** How many blocks of `author`'s the cache keeps with their text, read beside the running app. */
export function keptBlocks(dir: string, author: PublicKeyHex): number {
  const file = cacheFile(dir)
  if (file === null) return 0
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    const row = db.prepare('SELECT count(*) AS n FROM blocks WHERE author = ? AND signed IS NOT NULL').get(author) as { n: number }
    return row.n
  } finally {
    db.close()
  }
}
