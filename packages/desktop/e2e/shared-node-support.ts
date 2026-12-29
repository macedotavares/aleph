// What the shared node's two-app specs share (docs/plans/shared-node.md, SN1 step 10):
// the relay of `packages/relay` as a child process, two copies of the app with identity on,
// each identity made and its sheet checked as `identity.spec.ts` does, Ana sharing "Trip plan"
// through the Share window and Bea joining it from ⌘K, and the ways to type into and read a
// row. `shared-node.spec.ts`, `shared-node-measure.spec.ts` and `shared-demo.ts` use it.
// Every name and every row is invented.

import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { present } from '@aleph/shared'
import { invokeIn } from '../test-support/in-app.js'
import { drawer, heading } from '../test-support/org-headings.js'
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
const RELAY = resolve(import.meta.dirname, '../../relay')

export const ANA = 'Ana Lima'
export const BEA = 'Bea Sousa'

// ---- the relay ---------------------------------------------------------------

export interface Relay {
  /** The address devices reach it at, which `ALEPH_RELAY_URL` takes and their hello names. */
  url: string
  /** The process group's id: the pid of the relay's `tsx`, which runs the relay in a child of its own. */
  pid: () => number | undefined
  /** The relay's folder, which holds `relay.db`. */
  dir: string
  /** The size of the relay's database and its write-ahead log, in bytes. */
  bytes: () => number
  /** Stops the relay's process and keeps its folder, as a crash or a server's restart does. */
  halt: () => Promise<void>
  /** Starts it again on the same folder and port; resolves once it listens. */
  resume: () => Promise<void>
  /** Stops it and removes its folder. */
  stop: () => Promise<void>
}

/** One run of the relay on `dir` and `port` (0: the system picks), in a process group of its own. */
async function runRelay(dir: string, port: number, delayMs: number): Promise<{ port: number; pid: number | undefined; halt: () => Promise<void> }> {
  const child = spawn(join(RELAY, 'node_modules/.bin/tsx'), ['src/index.ts'], {
    cwd: RELAY,
    env: {
      ...process.env,
      ALEPH_DATA_DIR: dir,
      PORT: String(port),
      HOST: '127.0.0.1',
      ALEPH_RELAY_OPEN: 'open',
      ...(delayMs > 0 ? { ALEPH_RELAY_DELAY_MS: String(delayMs) } : {}),
    },
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const exited = new Promise<void>((done) => {
    child.once('exit', () => {
      done()
    })
  })
  let printed = ''
  child.stderr.on('data', (chunk: Buffer) => (printed += chunk.toString()))
  const signal = (name: NodeJS.Signals) => {
    try {
      if (child.pid !== undefined) process.kill(-child.pid, name)
    } catch {
      // why: the group is gone already.
    }
  }
  const halt = async () => {
    if (child.exitCode !== null || child.signalCode !== null) return
    signal('SIGTERM')
    const quit = await Promise.race([
      exited.then(() => true),
      new Promise<boolean>((done) => {
        setTimeout(() => {
          done(false)
        }, 5000)
      }),
    ])
    if (!quit) {
      signal('SIGKILL')
      await exited
    }
  }
  try {
    const listening = await new Promise<number>((done, fail) => {
      const timer = setTimeout(() => {
        fail(new Error(`the relay named no port in 60 s:\n${printed}`))
      }, 60_000)
      child.stdout.on('data', (chunk: Buffer) => {
        printed += chunk.toString()
        const found = /listening on port (\d+)/.exec(printed)
        if (found !== null) {
          clearTimeout(timer)
          done(Number(found[1]))
        }
      })
      void exited.then(() => {
        clearTimeout(timer)
        fail(new Error(`the relay quit:\n${printed}`))
      })
    })
    return { port: listening, pid: child.pid, halt }
  } catch (e) {
    await halt()
    throw e
  }
}

/** The relay, on a port the system picks and a folder of its own; `delayMs` holds each message it sends, for the measure. */
export async function startRelay({ delayMs = 0 }: { delayMs?: number } = {}): Promise<Relay> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-e2e-relay-'))
  let run: Awaited<ReturnType<typeof runRelay>>
  try {
    run = await runRelay(dir, 0, delayMs)
  } catch (e) {
    rmSync(dir, { recursive: true, force: true })
    throw e
  }
  const { port } = run
  const halt = () => run.halt()
  const size = (name: string) => {
    try {
      return statSync(join(dir, name)).size
    } catch {
      return 0
    }
  }
  return {
    url: `ws://localhost:${port}/v1/relay`,
    pid: () => run.pid,
    dir,
    bytes: () => size('relay.db') + size('relay.db-wal'),
    halt,
    resume: async () => {
      await halt()
      run = await runRelay(dir, port, delayMs)
    },
    stop: async () => {
      await halt()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

// ---- an app with an identity -------------------------------------------------

const dialogOf = (page: Page): Locator => page.locator('.confirm-dialog')
/** The page's own outline, never a side pane's, Pinned or Recent. */
export const MAIN = '.app-main:not(.app-main--side)'

/**
 * The environment of a copy that shares through `relay`: identity on, its key in a passphrase store kept from the Mac's
 * Keychain. With no `instance` it is pointed at a port nothing answers on, so no copy ever asks the real one, and the
 * first Share… opens its window with no handle, as it does while an instance is out of reach.
 */
export const sharingEnv = (relay: Relay, instance = 'localhost:9'): Record<string, string> => ({
  ALEPH_IDENTITY: '1',
  ALEPH_KEY_STORE: 'passphrase',
  ALEPH_RELAY_URL: relay.url,
  ALEPH_INSTANCE: instance,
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
  await expect(dialogOf(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.locator('.settings-pane')).toHaveCount(0)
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
  await dialogOf(page).getByPlaceholder('Paste an invitation link…').fill(link)
}

/** Bea joins by `link`: the toast, and "Trip plan" open as her page with every row bound. */
export async function joinTrip(page: Page, link: string, name: string | null = BEA): Promise<void> {
  await askToJoin(page, link, name)
  await joined(page)
}

/** The join landed: its toast, and "Trip plan" open as the page with every row bound. */
export async function joined(page: Page): Promise<void> {
  await expect(page.getByText(`Trip plan is on today’s page, shared with ${ANA}`)).toBeVisible({ timeout: 45_000 })
  await expect(page.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'])
  await bound(page)
}

/**
 * Bea's page for "Trip plan" after a relaunch: the page she last had open, or the node's row on today's page
 * opened by its bullet. Every row bound.
 */
export async function openTrip(page: Page): Promise<void> {
  const title = page.locator(`${MAIN} .hoist-title`)
  if (!((await title.count()) === 1 && (await title.innerText()).startsWith('Trip plan'))) {
    await gotoSection(page, 'Calendar')
    await tripRow(page).locator('.outline-item-bullet').first().dblclick()
    await expect(title).toHaveText(['Trip plan'])
  }
  await bound(page)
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

/**
 * The relay and two copies: Ana's holds "Trip plan" and shares it, Bea's joins it from the link. Ana's window shows
 * her Notebook with the node unfolded, Bea's the node as its page, every shared row bound in both.
 */
export async function sharedPair({ delayMs = 0, checkChanges = true }: { delayMs?: number; checkChanges?: boolean } = {}): Promise<Pair> {
  const relay = await startRelay({ delayMs })
  const opened: Workspace[] = []
  const close = async () => {
    const failures: unknown[] = []
    for (const ws of opened) await ws.close().catch((e: unknown) => failures.push(e))
    await relay.stop()
    if (failures.length > 0) throw failures[0]
  }
  const launch = async (org: string) => {
    const ws = await launchWith(org, { env: sharingEnv(relay), checkChanges })
    opened.push(ws)
    await makeIdentity(ws.page)
    return ws
  }
  try {
    const wa = await launch(ANA_TREE)
    const wb = await launch(BEA_TREE)
    const link = await shareTrip(wa.page)
    await closeShare(wa.page)
    await joinTrip(wb.page, link)
    await showTrip(wa.page)
    await bound(wa.page)
    return {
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
  } catch (e) {
    await close().catch(() => undefined)
    throw e
  }
}

// ---- rows ------------------------------------------------------------------------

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
