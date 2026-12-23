// What the multiplayer spike measures (docs/plans/multiplayer-spike.md, step 9): how long a letter takes from one
// copy's editor to the other's, how long the window takes to load Loro, how big a keystroke's update is, and how big
// the relay's log grows. Runs against the Server build alone, like `shared-node.spec.ts`, and prints its numbers.
// Both windows run on one Mac, so their `performance.timeOrigin` clocks agree to within about a millisecond.
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launchWith } from './workspace.js'
import { FERRY, selectIn, twoCopies } from './shared-node-support.js'

const LETTERS = 50
const GAP_MS = 100
const TEXT = 'abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwx'

/** The ordered times (ms since the epoch, from the window's own clock) a row's editor showed each longer text. */
interface Marks {
  __marks?: Array<{ at: number; length: number }>
}

const round = (n: number) => Math.round(n * 10) / 10
const percentile = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? NaN

function folderBytes(dir: string): number {
  let total = 0
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    const info = statSync(path)
    total += info.isDirectory() ? folderBytes(path) : info.size
  }
  return total
}

test.describe('the spike measure', () => {
  test.describe.configure({ timeout: 300_000 })

  test('50 letters from one copy to the other, 100 ms apart', async () => {
    const copies = await twoCopies()
    try {
      const { a, b, wa, relay } = copies
      // The size of each update the window hands to the main process, counted beside the app's own listener.
      await wa.app.evaluate(({ ipcMain }) => {
        const sizes: number[] = []
        ;(globalThis as { __sizes?: number[] }).__sizes = sizes
        ipcMain.on('aleph:shared-update', (_event, update: Uint8Array) => sizes.push(update.byteLength))
      })
      const editorB = b.locator(`.outline-item-row[data-row-block-id="${FERRY}"] [contenteditable]`).first()
      const editorA = a.locator(`.outline-item-row[data-row-block-id="${FERRY}"] [contenteditable]`).first()
      const base = 'Book the ferry'.length
      // B keeps the caret in the row; A records each input event, B each change of the row's text.
      await selectIn(b, FERRY, base)
      await editorB.evaluate((el) => {
        const marks: Array<{ at: number; length: number }> = []
        ;(window as Window & Marks).__marks = marks
        new MutationObserver(() => {
          marks.push({ at: performance.timeOrigin + performance.now(), length: el.textContent.replace(/\u200B/g, '').length })
        }).observe(el, { childList: true, characterData: true, subtree: true })
      })
      await editorA.evaluate((el) => {
        const marks: Array<{ at: number; length: number }> = []
        ;(window as Window & Marks).__marks = marks
        el.addEventListener(
          'input',
          () => marks.push({ at: performance.timeOrigin + performance.now(), length: el.textContent.replace(/\u200B/g, '').length }),
          true,
        )
      })
      await selectIn(a, FERRY, base)
      await a.keyboard.type(TEXT, { delay: GAP_MS })
      await expect.poll(() => b.evaluate(() => ((window as Window & Marks).__marks ?? []).at(-1)?.length ?? 0), { timeout: 30_000 }).toBe(base + LETTERS)

      const sent = await editorA.evaluate(() => (window as Window & Marks).__marks ?? [])
      const seen = await editorB.evaluate(() => (window as Window & Marks).__marks ?? [])
      expect(sent.length).toBeGreaterThanOrEqual(LETTERS)
      const delays: number[] = []
      for (let i = 0; i < LETTERS; i++) {
        const typed = sent.find((m) => m.length === base + i + 1)
        const shown = seen.find((m) => m.length >= base + i + 1)
        if (typed === undefined || shown === undefined) throw new Error(`letter ${i + 1} was not paired`)
        delays.push(shown.at - typed.at)
      }
      const sorted = [...delays].sort((x, y) => x - y)

      // Let the relay take the last updates, then count its folder and the update sizes.
      await new Promise((done) => setTimeout(done, 2000))
      const sizes = await wa.app.evaluate(() => (globalThis as { __sizes?: number[] }).__sizes ?? [])
      const sortedSizes = [...sizes].sort((x, y) => x - y)
      const relayLogBytes = folderBytes(relay.dir)

      // The window's Loro load: a fresh window loads the chunk the sharing window fetched as a module script, timed from its start to its `load`.
      // The chunk is the renderer script that holds a WebAssembly module inlined as base64 (Loro), found in the app's files.
      const chunkName = await wa.app.evaluate(({ app }) => {
        const { readdirSync, readFileSync } = process.getBuiltinModule('node:fs')
        const { join } = process.getBuiltinModule('node:path')
        const assets = join(app.getAppPath(), 'out/renderer/assets')
        return readdirSync(assets).find((name) => name.endsWith('.js') && readFileSync(join(assets, name), 'utf8').includes('AGFzbQEAAAA'))
      })
      const loroUrl = chunkName === undefined ? undefined : new URL(`assets/${chunkName}`, a.url()).href
      const chunk = chunkName
      let loadMs: number[] = []
      if (loroUrl !== undefined) {
        for (let i = 0; i < 3; i++) {
          const fresh = await launchWith('* Root\n:PROPERTIES:\n:ID: 11111111-1111-4111-8111-111111111111\n:END:\n')
          try {
            loadMs.push(
              await fresh.page.evaluate(
                (url) =>
                  new Promise<number>((done, fail) => {
                    // A module script: it loads and runs the chunk, WebAssembly included, and `load` fires after it ran.
                    const script = document.createElement('script')
                    script.type = 'module'
                    script.src = url
                    const t0 = performance.now()
                    script.onload = () => {
                      done(performance.now() - t0)
                    }
                    script.onerror = () => {
                      fail(new Error('the Loro chunk did not load'))
                    }
                    document.head.append(script)
                  }),
                loroUrl,
              ),
            )
          } finally {
            await fresh.close()
          }
        }
      }
      loadMs = loadMs.map(round)

      const result = {
        letters: LETTERS,
        gapMs: GAP_MS,
        delayMs: { median: round(percentile(sorted, 50)), p95: round(percentile(sorted, 95)), max: round(sorted.at(-1) ?? NaN), min: round(sorted[0] ?? NaN) },
        loroLoadMs: loadMs,
        loroChunk: loroUrl ?? chunk,
        updateBytes: { count: sizes.length, first: sizes[0], median: sortedSizes[Math.floor(sortedSizes.length / 2)], max: sortedSizes.at(-1) },
        relayLogBytes,
      }
      console.log(`[measure] ${JSON.stringify(result)}`)
      console.log(`[measure] delays ${delays.map(round).join(' ')}`)
    } finally {
      await copies.close()
    }
  })
})
