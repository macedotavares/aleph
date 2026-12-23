// The Aleph Server build's shared text (docs/plans/multiplayer-spike.md): what the window can do for it, then two
// copies of the app typing in one shared node through a relay. Runs against the Server build alone (`E2E_APP` under
// `release-server`): playwright.config.ts leaves this file out of every other run.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith, type Workspace } from './workspace.js'
import { editorOf } from './rows.js'
import { drawer, heading } from '../test-support/org-headings.js'

const ORG = `* Root
:PROPERTIES:
:ID: 11111111-1111-4111-8111-111111111111
:END:
`

test('the Server build window compiles WebAssembly', async () => {
  const ws = await launchWith(ORG)
  try {
    const compiled = await ws.page.evaluate(() => new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])) instanceof WebAssembly.Module)
    expect(compiled).toBe(true)
  } finally {
    await ws.close()
  }
})

// ---- two copies, one shared node -------------------------------------------

const TRIP = '7a000000-0000-4000-8000-000000000001'
const FERRY = '7a000000-0000-4000-8000-000000000002'
const PACK = '7a000000-0000-4000-8000-000000000003'
const CALL = '7a000000-0000-4000-8000-000000000004'
const CAMPING = '7a000000-0000-4000-8000-000000000005'
const SHARED_ROWS = [FERRY, PACK, CALL]

/** Home holds "Trip plan", the shared node, with three rows; one mentions "Camping list", a node outside it. */
const TRIP_TREE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}${heading(3, 'Trip plan', TRIP)}${heading(4, 'Book the ferry', FERRY)}${heading(
  4,
  `Pack [[id:${CAMPING}][Camping list]] and maps`,
  PACK,
)}${heading(4, 'Call the harbour office', CALL)}${heading(3, 'Camping list', CAMPING)}`

const API = resolve(import.meta.dirname, '../../api')

interface Relay {
  /** The relay's base address, as `ALEPH_RELAY_URL` takes it. */
  url: string
  stop: () => Promise<void>
}

/** The relay of `packages/api`, on a port the system picks and a folder of its own; stopped by its process group. */
async function startRelay(): Promise<Relay> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-e2e-relay-'))
  // Its own process group: `tsx` runs the server in a child of its own, and the group's stop reaches both.
  const child = spawn(join(API, 'node_modules/.bin/tsx'), ['src/index.ts'], {
    cwd: API,
    env: { ...process.env, RELAY_DIR: dir, PORT: '0' },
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
  const stop = async () => {
    if (child.exitCode === null && child.pid !== undefined) {
      try {
        process.kill(-child.pid, 'SIGTERM')
      } catch {
        // why: the group is gone already.
      }
      await Promise.race([exited, new Promise((done) => setTimeout(done, 5000))])
    }
    rmSync(dir, { recursive: true, force: true })
  }
  try {
    // The line comes after a deprecation warning on stderr, within seconds on a busy machine.
    const port = await new Promise<number>((done, fail) => {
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
    return { url: `http://127.0.0.1:${port}`, stop }
  } catch (e) {
    await stop()
    throw e
  }
}

interface Copies {
  a: Page
  b: Page
  close: () => Promise<void>
}

/**
 * Two copies of Aleph Server on two folders holding the same text, both sharing "Trip plan" through one relay, each
 * showing Home with every shared row's editor bound to its window's copy of the node.
 */
async function twoCopies(): Promise<Copies> {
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
      await gotoSection(ws.page, 'Notebook')
      // "Trip plan" opens folded: its rows show once it unfolds.
      const trip = ws.page.locator(`.outline-item-row[data-row-block-id="${TRIP}"]`)
      await trip.waitFor()
      if ((await editorOf(ws.page, FERRY).count()) === 0) await trip.locator('.outline-item-toggle').first().click()
    }
    // The window's copy opens at the first shared row's editor, then loads Loro: a bound editor is marked.
    const shown = Date.now()
    for (const ws of opened) for (const id of SHARED_ROWS) await expect(editorOf(ws.page, id)).toHaveAttribute('data-shared', 'bound', { timeout: 30_000 })
    console.log(`[shared] both copies bound ${Date.now() - shown} ms after both showed the node`)
  } catch (e) {
    await close().catch(() => undefined)
    throw e
  }
  const [a, b] = opened
  if (a === undefined || b === undefined) throw new Error('two copies expected')
  return { a: a.page, b: b.page, close }
}

/** A row's text as its editor shows it: a pill as `[label]`, without the zero-width spaces beside one. */
function rowText(page: Page, id: string): Promise<string> {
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
async function bothShow(copies: Copies, id: string, text: string): Promise<void> {
  await expect.poll(() => rowText(copies.a, id)).toBe(text)
  await expect.poll(() => rowText(copies.b, id)).toBe(text)
}

/**
 * Focus the row and select from `start` to `end`, offsets in its text as a person sees it: a pill counts as its
 * label, and the zero-width spaces beside one count nothing. An offset at a pill's edge lands outside the pill.
 */
async function selectIn(page: Page, id: string, start: number, end = start): Promise<void> {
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
async function typeAt(page: Page, id: string, offset: number, text: string): Promise<void> {
  await selectIn(page, id, offset)
  await page.keyboard.type(text)
}

const selected = (page: Page) => page.evaluate(() => getSelection()?.toString() ?? '')

/** Once quiet, the two copies show every shared row alike (the plan's stop condition 8). */
async function agree(copies: Copies): Promise<void> {
  for (const id of SHARED_ROWS) await expect.poll(async () => (await rowText(copies.a, id)) === (await rowText(copies.b, id))).toBe(true)
}

test.describe('two copies of Aleph Server, one shared node', () => {
  // Two launches, a relay and the copies' first open: minutes on a busy machine.
  test.describe.configure({ timeout: 240_000 })

  test('text typed in one copy appears in the other, both ways', async () => {
    const copies = await twoCopies()
    try {
      await typeAt(copies.a, FERRY, 'Book the ferry'.length, ' on Friday')
      await bothShow(copies, FERRY, 'Book the ferry on Friday')

      await typeAt(copies.b, CALL, 'Call the harbour office'.length, ' soon')
      await bothShow(copies, CALL, 'Call the harbour office soon')

      // How long one letter takes to show in the other copy, as the test sees it (CDP's round trips included).
      await selectIn(copies.a, CALL, 'Call the harbour office soon'.length)
      const started = Date.now()
      await copies.a.keyboard.type('!')
      await expect.poll(() => rowText(copies.b, CALL), { intervals: [5] }).toBe('Call the harbour office soon!')
      console.log(`[shared] one letter from A to B's screen: ${Date.now() - started} ms`)
      await agree(copies)
    } finally {
      await copies.close()
    }
  })

  test('a caret stays beside its character for text from elsewhere before it, at it and after it', async () => {
    const copies = await twoCopies()
    try {
      // B's caret between "Call the " and "harbour".
      await selectIn(copies.b, CALL, 'Call the '.length)

      await typeAt(copies.a, CALL, 0, 'Now ')
      await expect.poll(() => rowText(copies.b, CALL)).toBe('Now Call the harbour office')
      await copies.b.keyboard.type('1')
      await bothShow(copies, CALL, 'Now Call the 1harbour office')

      // Exactly at B's caret, now after the "1": the caret stays before what arrives.
      await typeAt(copies.a, CALL, 'Now Call the 1'.length, 'X')
      await expect.poll(() => rowText(copies.b, CALL)).toBe('Now Call the 1Xharbour office')
      await copies.b.keyboard.type('2')
      await bothShow(copies, CALL, 'Now Call the 12Xharbour office')

      await typeAt(copies.a, CALL, 'Now Call the 12Xharbour office'.length, ' today')
      await expect.poll(() => rowText(copies.b, CALL)).toBe('Now Call the 12Xharbour office today')
      await copies.b.keyboard.type('3')
      await bothShow(copies, CALL, 'Now Call the 123Xharbour office today')
      await agree(copies)
    } finally {
      await copies.close()
    }
  })

  test('a selected word stays selected while text arrives around it', async () => {
    const copies = await twoCopies()
    try {
      await selectIn(copies.b, FERRY, 'Book the '.length, 'Book the ferry'.length)
      expect(await selected(copies.b)).toBe('ferry')

      await typeAt(copies.a, FERRY, 0, 'Please ')
      await expect.poll(() => rowText(copies.b, FERRY)).toBe('Please Book the ferry')
      expect(await selected(copies.b)).toBe('ferry')

      // At the selection's start: what arrives stays before it.
      await typeAt(copies.a, FERRY, 'Please Book the '.length, 'big ')
      await expect.poll(() => rowText(copies.b, FERRY)).toBe('Please Book the big ferry')
      expect(await selected(copies.b)).toBe('ferry')

      await typeAt(copies.a, FERRY, 'Please Book the big ferry'.length, ' today')
      await expect.poll(() => rowText(copies.b, FERRY)).toBe('Please Book the big ferry today')
      expect(await selected(copies.b)).toBe('ferry')

      await copies.b.keyboard.type('boat')
      await bothShow(copies, FERRY, 'Please Book the big boat today')
      await agree(copies)
    } finally {
      await copies.close()
    }
  })

  test('a pill stays one pill in both copies when each types on one side of it', async () => {
    const copies = await twoCopies()
    try {
      await typeAt(copies.a, PACK, 'Pack '.length, 'the ')
      await bothShow(copies, PACK, 'Pack the [Camping list] and maps')

      await typeAt(copies.b, PACK, 'Pack the Camping list'.length, ' gear')
      await bothShow(copies, PACK, 'Pack the [Camping list] gear and maps')

      for (const page of [copies.a, copies.b]) {
        const pills = editorOf(page, PACK).locator('.inline-link')
        await expect(pills).toHaveCount(1)
        await expect(pills).toHaveAttribute('data-link-id', CAMPING)
        await expect(pills).toHaveText('Camping list')
      }
      await agree(copies)
    } finally {
      await copies.close()
    }
  })
})
