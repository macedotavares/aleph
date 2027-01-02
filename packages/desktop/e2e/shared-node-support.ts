// What the shared node's two-app specs share (docs/plans/shared-node.md, SN1 step 10):
// an instance that runs the relay as a child process, two copies of the app with identity on,
// each identity made and its sheet checked as `identity.spec.ts` does, Ana sharing "Trip plan"
// through the Share window and Bea joining it from ⌘K, and the ways to type into and read a
// row. `shared-node.spec.ts`, `shared-node-measure.spec.ts` and `shared-demo.ts` use it.
// Every name and every row is invented.

import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { expect } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { present } from '@aleph/shared'
import { joinedToast } from '../src/lib/sharing-words.js'
import { invokeIn } from '../test-support/in-app.js'
import { drawer, heading } from '../test-support/org-headings.js'
import { startScratchInstance, type ScratchOptions } from '../test-support/scratch-instance.js'
import { textInk } from './ink.js'
import { editorOf, rowOf } from './rows.js'
import { gotoSection, launchWith, type Workspace } from './workspace.js'

export const TRIP = '7a000000-0000-4000-8000-000000000001'
export const FERRY = '7a000000-0000-4000-8000-000000000002'
export const PACK = '7a000000-0000-4000-8000-000000000003'
export const CALL = '7a000000-0000-4000-8000-000000000004'
/** Ana's own node, outside the shared one: Bea sees it as a private node. */
export const CAMPING = '7a000000-0000-4000-8000-000000000005'
export const SHARED_ROWS = [FERRY, PACK, CALL] as const

/** Ana's Notebook holds "Trip plan" with three rows, one naming "Camping list", a node of hers outside it. */
export const ANA_TREE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Notebook
${drawer('00000000-0000-0000-0000-000000000008')}${heading(3, 'Trip plan', TRIP)}${heading(4, 'Book the ferry', FERRY)}${heading(
  4,
  `Pack [[id:${CAMPING}][Camping list]] and maps`,
  PACK,
)}${heading(4, 'Call the harbour office', CALL)}${heading(3, 'Camping list', CAMPING)}`

/** Bea's Notebook holds a node of her own and nothing of Ana's. */
export const BEA_TREE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Notebook
${drawer('00000000-0000-0000-0000-000000000008')}${heading(3, 'Garden jobs', '7b000000-0000-4000-8000-000000000001')}`

/** A passphrase for each app's own throwaway key store. */
export const PASSPHRASE = 'correct horse staple'

export const ANA = 'Ana Lima'
export const BEA = 'Bea Sousa'

// ---- the relay ---------------------------------------------------------------

/** The instance the copies use, as a server runs it: it gives handles, and carries the shared nodes of whoever holds one. */
export interface Relay {
  /** The address devices reach it at, which `ALEPH_RELAY_URL` takes and their hello names. */
  url: string
  /** The instance's domain, where people take their handles. */
  domain: string
  pid: () => number | undefined
  /** Gives one of the operator's orders on the server, and answers what it printed. */
  order: (...words: string[]) => string
  /** The folder that holds its databases, `relay.db` one of them. */
  dir: string
  /** The size of the relay's database and its write-ahead log, in bytes. */
  bytes: () => number
  /** Stops the process and keeps its folder, as a server's restart does. */
  halt: () => Promise<void>
  /** Starts it again on the same folder and port; resolves once it answers. */
  resume: () => Promise<void>
  /** Stops it and removes its folder. */
  stop: () => Promise<void>
}

/** The instance with its relay, on a free port and a folder of its own; `delayMs` holds each message the relay sends, for the measure. */
export async function startRelay({ delayMs = 0 }: { delayMs?: number } = {}): Promise<Relay> {
  const options: ScratchOptions = { registration: 'open', relay: true, ...(delayMs > 0 ? { relayDelayMs: delayMs } : {}) }
  const instance = await startScratchInstance(options)
  const size = (name: string) => {
    try {
      return statSync(join(instance.data, name)).size
    } catch {
      return 0
    }
  }
  return {
    url: `ws://${instance.domain}/v1/relay`,
    domain: instance.domain,
    pid: () => instance.pid(),
    order: (...words) => instance.order(...words),
    dir: instance.data,
    bytes: () => size('relay.db') + size('relay.db-wal'),
    halt: () => instance.halt(),
    resume: () => instance.restart(options),
    stop: () => instance.stop(),
  }
}

// ---- an app with an identity -------------------------------------------------

const dialogOf = (page: Page): Locator => page.locator('.confirm-dialog')
/** The page's own outline, never a side pane's, Pinned or Recent. */
export const MAIN = '.app-main:not(.app-main--side)'

/** The environment of a copy that shares through `relay`: identity on, its key in a passphrase store kept from the Mac's Keychain. */
export const sharingEnv = (relay: Relay): Record<string, string> => ({
  ALEPH_IDENTITY: '1',
  ALEPH_KEY_STORE: 'passphrase',
  ALEPH_RELAY_URL: relay.url,
  ALEPH_INSTANCE: relay.domain,
})

/** The window keeps what it would copy instead of writing the Mac's clipboard: `copied()` reads it. */
export async function keepClipboard(page: Page): Promise<void> {
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string) => {
          // The page's root keeps it, where `copied` reads it.
          document.documentElement.dataset['copied'] = text
          return Promise.resolve()
        },
        readText: () => Promise.resolve(''),
      },
    })
  })
}

export const copied = (page: Page): Promise<string> => page.evaluate(() => document.documentElement.dataset['copied'] ?? '')

/**
 * Settings › Identity, set up with the passphrase store and its sheet checked, then Settings closed. The window keeps
 * what it would copy (`keepClipboard`) unless `clipboard` is 'system', as the demo's windows, where a person copies
 * the invitation link from one and pastes it in the other.
 */
export async function makeIdentity(page: Page, clipboard: 'kept' | 'system' = 'kept'): Promise<void> {
  if (clipboard === 'kept') await keepClipboard(page)
  await page.keyboard.press('ControlOrMeta+,')
  await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Identity' }).click()
  await page.getByRole('button', { name: 'Set up identity', exact: true }).click()
  await dialogOf(page).getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE)
  await dialogOf(page).getByLabel('Type it again', { exact: true }).fill(PASSPHRASE)
  await dialogOf(page).getByRole('button', { name: 'Continue', exact: true }).click()
  await checkSheet(page)
  await expect(dialogOf(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.locator('.settings-pane')).toHaveCount(0)
}

/** The recovery sheet the window shows, read, then the words its check asks for typed, and Confirm. */
export async function checkSheet(page: Page): Promise<void> {
  await expect(dialogOf(page).locator('.confirm-title')).toHaveText('Your recovery sheet', { timeout: 20_000 })
  const words = (await dialogOf(page).locator('.recovery-sheet-text').allInnerTexts()).map((w) => w.trim())
  await dialogOf(page).getByRole('button', { name: 'Continue', exact: true }).click()
  await expect(dialogOf(page).locator('.confirm-title')).toHaveText('Check your recovery sheet')
  const body = await dialogOf(page).locator('.confirm-body').innerText()
  const places = present(/Type words ([\d, and]+) from your sheet\./.exec(body)?.[1]?.match(/\d+/g)).map(Number)
  for (const place of places)
    await dialogOf(page)
      .getByLabel(`Word ${place}`, { exact: true })
      .fill(present(words[place - 1]))
  await dialogOf(page).getByRole('button', { name: 'Confirm', exact: true }).click()
}

/** Takes `handle` on the relay's instance for whoever `page` is, which sharing a node of their own needs; a first Share… then opens its window. */
export async function takeHandle(page: Page, relay: Relay, handle: string): Promise<void> {
  // The bridge's type is the window's own (`src/lib/bridge.d.ts`), which the measuring scripts' program, reading this file too, doesn't hold.
  const taken = await page.evaluate(
    ([domain, name]) => (Reflect.get(globalThis, 'aleph') as { publishedClaim(domain: string, name: string): Promise<unknown> }).publishedClaim(domain, name),
    [relay.domain, handle] as const,
  )
  expect(taken).toMatchObject({ ok: true })
}

/**
 * After a relaunch the passphrase store holds the key locked: Settings › Identity's sheet asks for the
 * passphrase, which opens it, as a person does when the Share window says "Unlock your key".
 */
export async function unlockKey(page: Page): Promise<void> {
  await keepClipboard(page)
  await page.keyboard.press('ControlOrMeta+,')
  await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Identity' }).click()
  await page.getByRole('button', { name: 'Show the sheet', exact: true }).click()
  await expect(dialogOf(page).locator('.confirm-title')).toHaveText('Unlock your key')
  await dialogOf(page).getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE)
  await dialogOf(page).getByRole('button', { name: 'Unlock', exact: true }).click()
  await expect(dialogOf(page).locator('.confirm-title')).toHaveText('Your recovery sheet', { timeout: 20_000 })
  await dialogOf(page).getByRole('button', { name: 'Done', exact: true }).click()
  await expect(dialogOf(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.locator('.settings-pane')).toHaveCount(0)
}

// ---- share and join ----------------------------------------------------------

/** "Trip plan"'s row in the page's own outline. */
export const tripRow = (page: Page): Locator => page.locator(`${MAIN} .outline-item-row[data-row-block-id="${TRIP}"]`).first()

/** Ana's Notebook, with "Trip plan" unfolded. */
export async function showTrip(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  await tripRow(page).waitFor()
  if ((await page.locator(`${MAIN} .block-editor-input[data-block-id="${FERRY}"]`).count()) === 0)
    await tripRow(page).locator('.outline-item-toggle').first().click()
  await expect(page.locator(`${MAIN} .block-editor-input[data-block-id="${FERRY}"]`)).toBeVisible()
}

/**
 * Right-click "Trip plan", Share…, give the name the first time, and Copy invitation link: the link copied.
 * The Share window stays open for the caller to read; `closeShare` closes it.
 */
export async function shareTrip(page: Page, name: string | null = ANA): Promise<string> {
  await showTrip(page)
  await tripRow(page).locator('.block-editor-input').first().click({ button: 'right' })
  await page.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
  await expect(dialogOf(page).locator('.confirm-title')).toHaveText('Share Trip plan')
  if (name !== null) await dialogOf(page).getByLabel('Your name, as others see it').fill(name)
  await dialogOf(page).getByRole('button', { name: 'Copy invitation link' }).click()
  await expect(page.getByText('Invitation link copied')).toBeVisible({ timeout: 15_000 })
  const link = await copied(page)
  expect(link.startsWith('aleph://join?')).toBe(true)
  return link
}

export async function closeShare(page: Page): Promise<void> {
  // Done for the owner with nobody waiting, Close for anyone else.
  await dialogOf(page)
    .getByRole('button', { name: /^(Done|Close)$/ })
    .click()
  await expect(dialogOf(page)).toHaveCount(0)
}

/** ⌘K, Join a shared node…, the name the first time, the link, and Join. */
export async function askToJoin(page: Page, link: string, name: string | null): Promise<void> {
  await fillJoin(page, link, name)
  await dialogOf(page).getByRole('button', { name: 'Join', exact: true }).click()
}

/** The Join window opened and filled in, its Join not yet pressed (the budgets' "join a shared node" presses it). */
export async function fillJoin(page: Page, link: string, name: string | null): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('Join a shared node')
  await expect(page.getByText('Join a shared node…').first()).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(dialogOf(page).locator('.confirm-title')).toHaveText('Join a shared node')
  if (name !== null) await dialogOf(page).getByLabel('Your name, as others see it').fill(name)
  await dialogOf(page).getByPlaceholder('Paste a link to a shared node…').fill(link)
}

/** Bea joins by `link`: the toast, and "Trip plan" open as her page with every row bound, in Network alone. */
export async function joinTrip(page: Page, link: string, name: string | null = BEA): Promise<void> {
  await askToJoin(page, link, name)
  await joined(page)
}

/**
 * The join landed: its toast, which says the node is in Network, and "Trip plan" open as the page with every row bound.
 * A node joined by its link stands in no place of the person's outline until they place it (docs/plans/network.md, rule 13).
 */
export async function joined(page: Page): Promise<void> {
  await expect(page.getByText(joinedToast('Trip plan', ANA))).toBeVisible({ timeout: 45_000 })
  await expect(page.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'])
  await bound(page)
}

/**
 * Bea's page for "Trip plan" after a relaunch: the page she last had open, or the node's row in Network opened by its
 * bullet. Every row bound.
 */
export async function openTrip(page: Page): Promise<void> {
  const title = page.locator(`${MAIN} .hoist-title`)
  if (!((await title.count()) === 1 && (await title.innerText()).startsWith('Trip plan'))) {
    await gotoSection(page, 'Network')
    await page
      .getByRole('region', { name: 'With me', exact: true })
      .locator(`.outline-item-row[data-row-block-id="${TRIP}"] .outline-item-bullet`)
      .first()
      .dblclick()
    await expect(title).toHaveText(['Trip plan'])
  }
  await bound(page)
}

/**
 * The Notebook at its root. The section opens on the page last walked to in it, which is the node's page once Bea
 * joined from there, so its title is walked out of.
 */
export async function notebookRoot(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  const title = page.locator(`${MAIN} .hoist-title`)
  for (let steps = 0; steps < 6 && (await title.count()) > 0; steps++) {
    await page.keyboard.press('ControlOrMeta+Shift+.')
    await page.waitForTimeout(150)
  }
  await expect(title).toHaveCount(0)
}

/** Bea's own "Garden jobs", which `BEA_TREE` holds. */
export const GARDEN = '7b000000-0000-4000-8000-000000000001'

/**
 * Bea places "Trip plan" in her outline, under her "Garden jobs", by Move to… in the node's title, as a person does
 * (docs/plans/network-1-people.md, 1b.2): the node lands in Network alone, and her files hold it only once it is placed.
 * Her page stays on the node, and the toast that says where it went is sent away.
 */
export async function placeTrip(pair: Pair): Promise<void> {
  const { b } = pair
  await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'])
  await b.locator(`${MAIN} .hoist-title`).click({ button: 'right' })
  await b.locator('.block-context-menu-item', { hasText: 'Move to…' }).click()
  await expect(b.locator('.picker-search')).toBeFocused()
  await b.keyboard.type('Garden')
  await expect(b.locator('.picker-item .suggestion-row-title')).toHaveText(['Garden jobs'])
  await b.keyboard.press('Enter')
  await expect(b.locator('.picker-popover')).toHaveCount(0)
  const said = b.locator('.toast', { hasText: 'Placed in Garden jobs' })
  await expect(said).toBeVisible()
  await b.keyboard.press('Escape')
  await expect(said).toHaveCount(0, { timeout: 15_000 })
  await expect.poll(() => existsSync(join(pair.wb.dir, 'shared', `${TRIP}.org`)), { timeout: 15_000 }).toBe(true)
}

/** Every shared row's editor is bound to the window's copy of the node. */
export async function bound(page: Page): Promise<void> {
  for (const id of SHARED_ROWS) await expect(rowEditor(page, id)).toHaveAttribute('data-shared', 'bound', { timeout: 30_000 })
}

/** A row's editor in the page's own outline. */
export const rowEditor = (page: Page, id: string): Locator => page.locator(`${MAIN} .block-editor-input[data-block-id="${id}"]`).first()

export interface Pair {
  /** Each copy's page, read anew from its workspace, so a relaunch's new page is the one used. */
  readonly a: Page
  readonly b: Page
  wa: Workspace
  wb: Workspace
  relay: Relay
  link: string
  /** Opens one more copy on the relay, with an identity made; closed with the pair. */
  third: (org: string) => Promise<Workspace>
  close: () => Promise<void>
}

export interface PairOptions {
  delayMs?: number
  checkChanges?: boolean
  /** False leaves off the check of each reload by heading against a bare load of the files, for a case where the two are known to part. */
  checkReloads?: boolean
  /** What each copy's workspace holds as it starts: Ana's needs "Trip plan", which she shares. */
  anaTree?: string
  beaTree?: string
  /** A handle Bea takes before she joins, so that what Ana shares with her again reaches her inbox. */
  beaHandle?: string
  /** Bea places the node under her "Garden jobs" once she has joined (`placeTrip`), for a case that needs it in her files. */
  placed?: boolean
}

/**
 * The relay and two copies: Ana's holds "Trip plan" and shares it, Bea's, with no handle, joins it from the link. Ana's window shows
 * her Notebook with the node unfolded, Bea's the node as its page, every shared row bound in both. Bea's node stands in Network
 * alone, in none of her files, unless `placed` has her place it.
 */
export async function sharedPair({
  delayMs = 0,
  checkChanges = true,
  checkReloads = true,
  anaTree = ANA_TREE,
  beaTree = BEA_TREE,
  beaHandle,
  placed = false,
}: PairOptions = {}): Promise<Pair> {
  const relay = await startRelay({ delayMs })
  const opened: Workspace[] = []
  const close = async () => {
    const failures: unknown[] = []
    for (const ws of opened) await ws.close().catch((e: unknown) => failures.push(e))
    await relay.stop()
    if (failures.length > 0) throw failures[0]
  }
  const launch = async (org: string) => {
    const ws = await launchWith(org, { env: { ...sharingEnv(relay), ...(checkReloads ? {} : { ALEPH_VERIFY_RELOAD: '0' }) }, checkChanges })
    opened.push(ws)
    await makeIdentity(ws.page)
    return ws
  }
  try {
    const wa = await launch(anaTree)
    const wb = await launch(beaTree)
    await takeHandle(wa.page, relay, 'ana')
    if (beaHandle !== undefined) await takeHandle(wb.page, relay, beaHandle)
    const link = await shareTrip(wa.page)
    await closeShare(wa.page)
    await joinTrip(wb.page, link)
    await showTrip(wa.page)
    await bound(wa.page)
    const pair: Pair = {
      get a() {
        return wa.page
      },
      get b() {
        return wb.page
      },
      wa,
      wb,
      relay,
      link,
      third: launch,
      close,
    }
    if (placed) await placeTrip(pair)
    return pair
  } catch (e) {
    await close().catch(() => undefined)
    throw e
  }
}

/** Runs `body` on a fresh pair, and stops its apps and relay after. */
export async function withPair(body: (pair: Pair) => Promise<void>, options?: PairOptions): Promise<void> {
  const pair = await sharedPair(options)
  try {
    await body(pair)
  } finally {
    await pair.close()
  }
}

// ---- what a window draws ---------------------------------------------------------

/** The window in `theme`, its colours settled. */
export async function setTheme(page: Page, theme: string): Promise<void> {
  await page.evaluate((t) => {
    document.documentElement.setAttribute('data-theme', t)
  }, theme)
  await page.waitForTimeout(250)
}

/**
 * The toast saying `words`: its pill's height, and how far below the pill's middle the ink of its first `capital`
 * stands, read from pixels once its rise is over.
 */
export async function toastLayout(page: Page, words: string, capital: string): Promise<{ height: number; off: number }> {
  const pill = page.locator('.toast', { hasText: words })
  await expect(pill).toBeVisible()
  await page.waitForTimeout(300)
  const box = present(await pill.boundingBox())
  const ink = await textInk(page, pill, capital)
  return { height: box.height, off: (ink.top + ink.bottom) / 2 - (box.y + box.height / 2) }
}

// ---- rows ------------------------------------------------------------------------

/** What `pressEnter` measured: the new row's id, and from the key's event to the frames that showed it focused and its editor bound. */
export interface TimedEnter {
  id: string
  /** Milliseconds to the frame that showed its editor bound (focused, for a private row). */
  ms: number
  /** The frame that showed the new row's editor focused; frame 1 is the frame after the key. */
  focused: number
  /** The frame that showed it bound to the window's copy; the focused frame for a private row. */
  frames: number
}

/**
 * Presses Enter in the row `from`, where the caret is, and times it (SN2 step 4): from the key's event to the first
 * frame whose focused editor is a new row, and to the first where it is bound to the window's copy of the node.
 * `before` runs just ahead of the key, after the timing is set up: a click that places the caret, for an Enter straight after it.
 */
export async function pressEnter(page: Page, from: string, shared = true, before?: () => Promise<void>): Promise<TimedEnter> {
  return timeGesture(page, from, {
    what: `Enter in ${shared ? 'a shared row' : 'a private row'}`,
    on: 'Enter',
    shared,
    act: async () => {
      await before?.()
      await page.keyboard.press('Enter')
    },
  })
}

/** What `timeGesture` times and how. */
export interface Gesture {
  /** Its name in the log line. */
  what: string
  /** The event it is timed from: a key, as its event names it (`Enter`, `Tab`, `d` for Cmd+D), or `mouse` for a press of the mouse. */
  on: string
  /** Does it: the click that places the caret, when it goes first, then the key or the click timed. */
  act: () => Promise<void>
  /** Whether the row that takes the caret must be bound to the window's copy of the node; false for a private row. */
  shared?: boolean
  /** The caret stays in the row `from`, drawn anew where the gesture put it (Tab, Shift+Tab): timed to its new editor. */
  same?: boolean
}

/**
 * Times a gesture that puts the caret in a row drawn anew (SN2 step 4, backlog #2447): from the event `on` to the first
 * frame whose focused editor is a row made by it (another row than `from`; with `same`, the row `from` in a new editor),
 * and to the first where that editor is bound to the window's copy of the node.
 */
export async function timeGesture(page: Page, from: string, { what, on, act, shared = true, same = false }: Gesture): Promise<TimedEnter> {
  await page.evaluate(
    ([row, key, bound, again]) => {
      const timed = window as Window & { __enter?: Promise<TimedEnter | null> }
      const type = key === 'mouse' ? 'mousedown' : 'keydown'
      timed.__enter = new Promise((resolve) => {
        const heard = (event: Event) => {
          if (event instanceof KeyboardEvent && event.key !== key) return
          window.removeEventListener(type, heard, true)
          const start = document.activeElement
          let frames = 0
          let focused = 0
          const look = (now: number) => {
            frames++
            const editor = document.activeElement
            const id = editor instanceof HTMLElement && editor.classList.contains('block-editor-input') ? editor.dataset['blockId'] : undefined
            const made = editor instanceof HTMLElement && id !== undefined && (again ? id === row && editor !== start : id !== row)
            if (made && focused === 0) focused = frames
            if (made && (!bound || editor.dataset['shared'] === 'bound')) resolve({ id, ms: now - event.timeStamp, focused, frames })
            else if (frames < 600) requestAnimationFrame(look)
            else resolve(null)
          }
          requestAnimationFrame(look)
        }
        window.addEventListener(type, heard, true)
      })
    },
    [from, on, shared, same] as const,
  )
  await act()
  const timed = await page.evaluate(() => (window as Window & { __enter?: Promise<TimedEnter | null> }).__enter ?? null)
  if (timed === null) throw new Error(`no row drawn anew took the caret after ${what}`)
  console.log(
    `[gesture] ${what}: the row focused in frame ${timed.focused}, ${shared ? 'bound' : 'shown'} in frame ${timed.frames}, ${timed.ms.toFixed(1)} ms after the ${on === 'mouse' ? 'click' : 'key'}`,
  )
  return timed
}

/** A row's text as its editor shows it: a mention as `[label]`, without the zero-width spaces beside one. */
export function rowText(page: Page, id: string): Promise<string> {
  return rowEditor(page, id).evaluate((editor) => {
    let out = ''
    for (const node of editor.childNodes) {
      if (node instanceof HTMLElement && node.classList.contains('inline-link')) out += `[${node.textContent}]`
      else out += node.textContent ?? ''
    }
    return out.replace(/\u200B/g, '')
  })
}

/** Both copies show the row's text: `a` in Ana's, and `b` in Bea's, where a mention of Ana's private node reads otherwise. */
export async function bothShow(pair: Pair, id: string, a: string, b = a): Promise<void> {
  await expect.poll(() => rowText(pair.a, id)).toBe(a)
  await expect.poll(() => rowText(pair.b, id)).toBe(b)
}

/** A row's text with each mention's label left out, which is how two members' rows compare. */
const unlabelled = async (page: Page, id: string) => (await rowText(page, id)).replace(/\[[^\]]*\]/g, '[]')

/** Once quiet, the two copies hold every shared row alike, mentions aside (the plan's stop condition 8). */
export async function agree(pair: Pair): Promise<void> {
  for (const id of SHARED_ROWS) await expect.poll(async () => (await unlabelled(pair.a, id)) === (await unlabelled(pair.b, id))).toBe(true)
}

/**
 * Focus the row and select from `start` to `end`, offsets in its text as a person sees it: a mention counts as its
 * label, and the zero-width spaces beside one count nothing. An offset at a mention's edge lands outside it.
 */
export async function selectIn(page: Page, id: string, start: number, end = start): Promise<void> {
  const editor = rowEditor(page, id)
  await editor.click()
  await editor.evaluate(
    (el, [from, to]) => {
      const point = (offset: number): [Node, number] => {
        let left = offset
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
        let last: [Node, number] | null = null
        for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
          const text = node.textContent ?? ''
          if (node.parentElement?.closest('.inline-link') !== null) {
            left -= text.length
            continue
          }
          for (let i = 0; i <= text.length; i++) {
            if (left === 0 && (i === text.length || text.charAt(i) !== '\u200B')) return [node, i]
            if (i < text.length && text.charAt(i) !== '\u200B') left--
          }
          last = [node, text.length]
        }
        if (last === null) throw new Error('the row holds no text to put a caret in')
        return last
      }
      const [startNode, startAt] = point(from)
      const [endNode, endAt] = point(to)
      const range = document.createRange()
      range.setStart(startNode, startAt)
      range.setEnd(endNode, endAt)
      const selection = getSelection()
      if (selection === null) throw new Error('no selection')
      selection.removeAllRanges()
      selection.addRange(range)
    },
    [start, end] as const,
  )
}

/** Type `text` into the row at `offset`. */
export async function typeAt(page: Page, id: string, offset: number, text: string): Promise<void> {
  await selectIn(page, id, offset)
  await page.keyboard.type(text)
}

export const selected = (page: Page): Promise<string> => page.evaluate(() => getSelection()?.toString() ?? '')

/** Where the window's own caret stands: the row it is in, and its offset in the row's text without zero-width spaces; null with no caret in a row. */
export const ownCaret = (page: Page): Promise<{ row: string; at: number } | null> =>
  page.evaluate(() => {
    const editor = document.activeElement
    const selection = getSelection()
    if (!(editor instanceof HTMLElement) || !editor.classList.contains('block-editor-input') || selection?.focusNode == null) return null
    const before = document.createRange()
    before.setStart(editor, 0)
    before.setEnd(selection.focusNode, selection.focusOffset)
    return { row: editor.dataset['blockId'] ?? '', at: before.toString().replace(/\u200B/g, '').length }
  })

/**
 * The other member's caret drawn over row `id`: the offset in the row's plain text, zero-width spaces left out,
 * of the edge between two letters its line stands nearest, on the line it stands on; null while none is drawn.
 */
export function drawnCaretAt(page: Page, id: string): Promise<number | null> {
  return page.evaluate(
    ([main, row]) => {
      const line = document.querySelector(`${main} .outline-item-row[data-row-block-id="${row}"]`)
      const caret = line?.querySelector('.shared-caret')
      const editor = line?.querySelector(`.block-editor-input[data-block-id="${row}"]`)
      if (caret == null || editor == null) return null
      const box = caret.getBoundingClientRect()
      const [x, y] = [box.left + box.width / 2, box.top + box.height / 2]
      let best: { at: number; distance: number } | null = null
      const consider = (at: number, edge: number) => {
        const distance = Math.abs(edge - x)
        if (best === null || distance < best.distance) best = { at, distance }
      }
      let at = 0
      const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const text = node.textContent ?? ''
        for (let i = 0; i < text.length; i++) {
          if (text.charAt(i) === '\u200B') continue
          const letter = document.createRange()
          letter.setStart(node, i)
          letter.setEnd(node, i + 1)
          const rect = letter.getBoundingClientRect()
          if (y >= rect.top && y <= rect.bottom) {
            consider(at, rect.left)
            consider(at + 1, rect.right)
          }
          at++
        }
      }
      // An empty row has no letter to stand beside: the caret stands at its start.
      return at === 0 ? 0 : ((best as { at: number } | null)?.at ?? null)
    },
    [MAIN, id] as const,
  )
}

/** A caret's shape, colour and breath, as the window styles it: the user's own, or another member's line. */
export const caretLook = (caret: Locator): Promise<Record<'width' | 'radius' | 'colour' | 'breath', string>> =>
  caret.evaluate((el) => {
    const { width, borderRadius, backgroundColor, animationName, animationDuration, animationIterationCount } = getComputedStyle(el)
    return { width, radius: borderRadius, colour: backgroundColor, breath: `${animationName} ${animationDuration} ${animationIterationCount}` }
  })

/** Holds every caret now drawn solid, so its pixels can be read whatever its breath is at; a caret that moves breathes again. */
export async function stillCarets(page: Page): Promise<void> {
  await expect(page.locator('[data-caret-hold]')).toHaveCount(0)
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('.drawn-caret, .shared-caret-line'))
      for (const breath of el.getAnimations()) {
        breath.pause()
        breath.currentTime = 0
      }
  })
}

/** `own`'s caret stands at `at` in row `id`, and `other` draws it there too, at the same letter. */
export async function sameCaret(own: Page, other: Page, id: string, at: number): Promise<void> {
  await expect.poll(() => ownCaret(own), { message: 'the caret in its own window' }).toEqual({ row: id, at })
  await expect.poll(() => drawnCaretAt(other, id), { message: 'the caret as the other window draws it' }).toBe(at)
}

/**
 * The row's text in the copy's index. The main process writes the merged text there shortly after a change
 * arrives, and sends the change to the window as it arrives: once the index holds it, the window has had it.
 */
export const indexed = async (page: Page, id: string): Promise<string> => (await invokeIn<{ content: string }>(page, 'get_block', { id })).content

interface Heard {
  __heard?: string[]
}

/** What the row's editor heard from now on: composition and input events and mutations, each with the text it left. */
export async function listen(page: Page, id: string): Promise<() => Promise<string[]>> {
  await rowEditor(page, id).evaluate((el) => {
    const log: string[] = []
    ;(window as Window & Heard).__heard = log
    const t0 = performance.now()
    const note = (what: string) => log.push(`${(performance.now() - t0).toFixed(1)} ${what} ${JSON.stringify(el.textContent)}`)
    for (const name of ['compositionstart', 'compositionupdate', 'compositionend', 'beforeinput', 'input']) el.addEventListener(name, () => note(name), true)
    new MutationObserver((records) => note(`mutation x${records.length}`)).observe(el, { childList: true, characterData: true, subtree: true })
  })
  return () => page.evaluate(() => (window as Window & Heard).__heard ?? [])
}

/** Runs `body`; when it fails, prints what the editor heard first. */
export async function reporting(heard: () => Promise<string[]>, body: () => Promise<void>): Promise<void> {
  try {
    await body()
  } catch (e) {
    console.log(`[shared] what the editor heard:\n${(await heard().catch(() => [])).join('\n')}`)
    throw e
  }
}

export { editorOf, rowOf }
