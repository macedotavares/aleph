// Helpers shared by the Aleph Server build's two-copy specs (`shared-node.spec.ts`, `shared-node-measure.spec.ts`):
// the relay, two copies of the app on one shared node, and the ways to type into and read a row.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith, type Workspace } from './workspace.js'
import { editorOf } from './rows.js'
import { drawer, heading } from '../test-support/org-headings.js'

export const TRIP = '7a000000-0000-4000-8000-000000000001'
export const FERRY = '7a000000-0000-4000-8000-000000000002'
export const PACK = '7a000000-0000-4000-8000-000000000003'
export const CALL = '7a000000-0000-4000-8000-000000000004'
export const CAMPING = '7a000000-0000-4000-8000-000000000005'
const SHARED_ROWS = [FERRY, PACK, CALL]

/** Home holds "Trip plan", the shared node, with three rows; one mentions "Camping list", a node outside it. */
export const TRIP_TREE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}${heading(3, 'Trip plan', TRIP)}${heading(4, 'Book the ferry', FERRY)}${heading(
  4,
  `Pack [[id:${CAMPING}][Camping list]] and maps`,
  PACK,
)}${heading(4, 'Call the harbour office', CALL)}${heading(3, 'Camping list', CAMPING)}`

const API = resolve(import.meta.dirname, '../../api')

export interface Relay {
  /** The relay's base address, as `ALEPH_RELAY_URL` takes it. */
  url: string
  /** The process group's id, which is the pid of the relay's `tsx` parent. */
  pid: () => number | undefined
  /** The relay's folder, where its log is kept. */
  dir: string
  /** Stop the relay's process and keep its folder, as a crash or a server's restart does. */
  halt: () => Promise<void>
  /** Start it again on the same folder and port; resolves once it listens. */
  resume: () => Promise<void>
  /** Stop it and remove its folder. */
  stop: () => Promise<void>
}

/** One run of the relay of `packages/api` on `dir` and `port` (0: the system picks), in a process group of its own. */
async function runRelay(dir: string, port: number): Promise<{ port: number; pid: number | undefined; halt: () => Promise<void> }> {
  // Its own process group: `tsx` runs the server in a child of its own, and the group's stop reaches both.
  const child = spawn(join(API, 'node_modules/.bin/tsx'), ['src/index.ts'], {
    cwd: API,
    env: { ...process.env, RELAY_DIR: dir, PORT: String(port) },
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
  const halt = async () => {
    if (child.exitCode === null && child.pid !== undefined) {
      try {
        process.kill(-child.pid, 'SIGTERM')
      } catch {
        // why: the group is gone already.
      }
      await Promise.race([exited, new Promise((done) => setTimeout(done, 5000))])
    }
  }
  try {
    // The line comes after a deprecation warning on stderr, within seconds on a busy machine.
    const listening = await new Promise<number>((done, fail) => {
      const timer = setTimeout(() => {
        fail(new Error(`the relay named no port in 60 s:\n${printed}`))
      }, 60_000)
      child.stdout.on('data', (chunk: Buffer) => {
        printed += chunk.toString()
        const found = /localhost:(\d+)/.exec(printed)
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

/** The relay, on a port the system picks and a folder of its own; `halt` and `resume` keep both. */
export async function startRelay(): Promise<Relay> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-e2e-relay-'))
  let run: Awaited<ReturnType<typeof runRelay>>
  try {
    run = await runRelay(dir, 0)
  } catch (e) {
    rmSync(dir, { recursive: true, force: true })
    throw e
  }
  const { port } = run
  const halt = () => run.halt()
  return {
    url: `http://127.0.0.1:${port}`,
    pid: () => run.pid,
    dir,
    halt,
    resume: async () => {
      await halt()
      run = await runRelay(dir, port)
    },
    stop: async () => {
      await halt()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

interface Copies {
  /** Each copy's page, read anew from its workspace, so a relaunch's new page is the one used. */
  readonly a: Page
  readonly b: Page
  wa: Workspace
  wb: Workspace
  relay: Relay
  close: () => Promise<void>
}

/** Show "Trip plan" in the copy's Notebook, unfolded, and wait until every shared row's editor is bound. */
export async function showShared(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  // "Trip plan" opens folded: its rows show once it unfolds.
  const trip = page.locator(`.outline-item-row[data-row-block-id="${TRIP}"]`)
  await trip.waitFor()
  if ((await editorOf(page, FERRY).count()) === 0) await trip.locator('.outline-item-toggle').first().click()
}

/** The window's copy opens at the first shared row's editor, then loads Loro: a bound editor is marked. */
export async function bound(page: Page): Promise<void> {
  for (const id of SHARED_ROWS) await expect(editorOf(page, id)).toHaveAttribute('data-shared', 'bound', { timeout: 30_000 })
}

/**
 * Two copies of Aleph Server on two folders holding the same text, both sharing "Trip plan" through one relay, each
 * showing Home with every shared row's editor bound to its window's copy of the node.
 */
export async function twoCopies(): Promise<Copies> {
  const relay = await startRelay()
  const opened: Workspace[] = []
  const close = async () => {
    const failures: unknown[] = []
    for (const ws of opened) await ws.close().catch((e: unknown) => failures.push(e))
    await relay.stop()
    if (failures.length > 0) throw failures[0]
  }
  try {
    for (let i = 0; i < 2; i++) {
      const ws = await launchWith(TRIP_TREE, { env: { ALEPH_SHARED_NODE: TRIP, ALEPH_RELAY_URL: relay.url } })
      opened.push(ws)
      await showShared(ws.page)
    }
    const shown = Date.now()
    for (const ws of opened) await bound(ws.page)
    console.log(`[shared] both copies bound ${Date.now() - shown} ms after both showed the node`)
  } catch (e) {
    await close().catch(() => undefined)
    throw e
  }
  const [wa, wb] = opened
  if (wa === undefined || wb === undefined) throw new Error('two copies expected')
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
    close,
  }
}

/** A row's text as its editor shows it: a pill as `[label]`, without the zero-width spaces beside one. */
export function rowText(page: Page, id: string): Promise<string> {
  return editorOf(page, id).evaluate((editor) => {
    let out = ''
    for (const node of editor.childNodes) {
      if (node instanceof HTMLElement && node.classList.contains('inline-link')) out += `[${node.textContent}]`
      else out += node.textContent ?? ''
    }
    return out.replace(/\u200B/g, '')
  })
}

/** Both copies show `text` in the row. */
export async function bothShow(copies: Copies, id: string, text: string): Promise<void> {
  await expect.poll(() => rowText(copies.a, id)).toBe(text)
  await expect.poll(() => rowText(copies.b, id)).toBe(text)
}

/**
 * Focus the row and select from `start` to `end`, offsets in its text as a person sees it: a pill counts as its
 * label, and the zero-width spaces beside one count nothing. An offset at a pill's edge lands outside the pill.
 */
export async function selectIn(page: Page, id: string, start: number, end = start): Promise<void> {
  const editor = editorOf(page, id)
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

export const selected = (page: Page) => page.evaluate(() => getSelection()?.toString() ?? '')

/** Once quiet, the two copies show every shared row alike (the plan's stop condition 8). */
export async function agree(copies: Copies): Promise<void> {
  for (const id of SHARED_ROWS) await expect.poll(async () => (await rowText(copies.a, id)) === (await rowText(copies.b, id))).toBe(true)
}

interface Invoke {
  aleph: { invoke: (channel: string, args: unknown) => Promise<unknown> }
}

/**
 * The row's text in the copy's index. The main process writes the merged text there 500 ms after a change arrives,
 * and it sends the change to the window as it arrives: once the index holds it, the window has had it that long.
 */
export const indexed = (page: Page, id: string) =>
  page.evaluate(async (blockId) => {
    const block = await (window as Window & Invoke).aleph.invoke('get_block', { id: blockId })
    return (block as { content: string }).content
  }, id)

interface Heard {
  __heard?: string[]
}

/**
 * What the row's editor heard, from now on: composition events, input events and mutations, each with the text it left.
 * A failing composition test prints it (the plan's stop condition 5 asks what the events did).
 */
export async function listen(page: Page, id: string): Promise<() => Promise<string[]>> {
  await editorOf(page, id).evaluate((el) => {
    const log: string[] = []
    ;(window as Window & Heard).__heard = log
    const t0 = performance.now()
    const note = (what: string) => log.push(`${(performance.now() - t0).toFixed(1)} ${what} ${JSON.stringify(el.textContent)}`)
    for (const name of ['compositionstart', 'compositionupdate', 'compositionend', 'beforeinput', 'input']) el.addEventListener(name, () => note(name), true)
    new MutationObserver((records) => note(`mutation x${records.length}`)).observe(el, { childList: true, characterData: true, subtree: true })
  })
  return () => page.evaluate(() => (window as Window & Heard).__heard ?? [])
}

/** Run `body`; when it fails, print what the editor heard first. */
export async function reporting(heard: () => Promise<string[]>, body: () => Promise<void>): Promise<void> {
  try {
    await body()
  } catch (e) {
    console.log(`[shared] what B's editor heard:\n${(await heard().catch(() => [])).join('\n')}`)
    throw e
  }
}
