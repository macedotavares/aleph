// What a shared node's letter costs between two apps (docs/plans/shared-node.md, SN1 step 10,
// The measure): Ana types 50 letters 100 ms apart into a row where Bea holds the caret, three
// runs, then three more on a relay that holds each message 50 ms (`ALEPH_RELAY_DELAY_MS`). It
// prints the median, the 95th percentile and the largest delay of each run and of each set,
// the time the window took to load Loro, and the relay's file. Both windows run on one Mac, so
// their `performance.timeOrigin` clocks agree to within about a millisecond.
//
// A timing: run it on the Mac alone, under the measuring lock while another run measures
// (docs/testing.md). The check is a 95th percentile under 100 ms, and under 200 ms with the delay.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import type { Workspace } from './workspace.js'
import { FERRY, rowEditor, selectIn, sharedPair } from './shared-node-support.js'

const LETTERS = 50
const GAP_MS = 100
const RUNS = 3
const TEXT = 'abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwx'
/** The 95th percentile each set must stay under: none added, and a relay that holds each message 50 ms. */
const P95_UNDER_MS = { 0: 100, 50: 200 } as const

/** The times (ms since the epoch, from the window's own clock) a row's editor held each length of text. */
interface Marks {
  __marks?: Array<{ at: number; length: number }>
}

const round = (n: number) => Math.round(n * 10) / 10
const percentile = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? NaN

function summary(delays: number[]) {
  const sorted = [...delays].sort((x, y) => x - y)
  return { median: round(percentile(sorted, 50)), p95: round(percentile(sorted, 95)), max: round(sorted.at(-1) ?? NaN) }
}

/** Starts recording the row's lengths in `page`: on each input event where `typed`, on each change of its text otherwise. */
async function record(page: Page, typed: boolean): Promise<void> {
  await rowEditor(page, FERRY).evaluate((el, onInput) => {
    const marks: Array<{ at: number; length: number }> = []
    ;(window as Window & Marks).__marks = marks
    const mark = () => marks.push({ at: performance.timeOrigin + performance.now(), length: el.textContent.replace(/\u200B/g, '').length })
    if (onInput) el.addEventListener('input', mark, true)
    else new MutationObserver(mark).observe(el, { childList: true, characterData: true, subtree: true })
  }, typed)
}

const marksOf = (page: Page) => page.evaluate(() => (window as Window & Marks).__marks ?? [])

/**
 * How long a window takes to load Loro: its chunk, which holds the WebAssembly inlined, found in the app's files and
 * loaded afresh as a module script (a query string makes each load a new module), timed from the start to `load`.
 */
async function loroLoadMs(ws: Workspace): Promise<number[]> {
  const chunk = await ws.app.evaluate(({ app }) => {
    const { readdirSync, readFileSync } = process.getBuiltinModule('node:fs')
    const { join } = process.getBuiltinModule('node:path')
    const assets = join(app.getAppPath(), 'out/renderer/assets')
    return readdirSync(assets).find((name) => name.endsWith('.js') && readFileSync(join(assets, name), 'utf8').includes('AGFzbQEAAAA'))
  })
  if (chunk === undefined) throw new Error('no chunk of the app holds Loro')
  const times: number[] = []
  for (let i = 0; i < 3; i++) {
    const url = new URL(`assets/${chunk}?load=${i}`, ws.page.url()).href
    times.push(
      round(
        await ws.page.evaluate(
          (src) =>
            new Promise<number>((done, fail) => {
              const script = document.createElement('script')
              script.type = 'module'
              script.src = src
              const t0 = performance.now()
              script.onload = () => {
                done(performance.now() - t0)
              }
              script.onerror = () => {
                fail(new Error('the Loro chunk did not load'))
              }
              document.head.append(script)
            }),
          url,
        ),
      ),
    )
  }
  return times
}

test.describe('the shared node measure', () => {
  test.describe.configure({ timeout: 600_000 })

  for (const delayMs of [0, 50] as const) {
    test(`${LETTERS} letters from Ana to Bea, ${GAP_MS} ms apart, ${RUNS} runs, the relay holding each message ${delayMs} ms`, async () => {
      const pair = await sharedPair({ delayMs, checkChanges: false })
      try {
        const { a, b, relay } = pair
        const runs: Array<{ median: number; p95: number; max: number }> = []
        const all: number[] = []
        for (let run = 0; run < RUNS; run++) {
          const base = (await rowEditor(a, FERRY).innerText()).replace(/\u200B/g, '').length
          await selectIn(b, FERRY, base)
          await record(b, false)
          await record(a, true)
          await selectIn(a, FERRY, base)
          await a.keyboard.type(TEXT, { delay: GAP_MS })
          await expect.poll(async () => (await marksOf(b)).at(-1)?.length ?? 0, { timeout: 30_000 }).toBe(base + LETTERS)
          const sent = await marksOf(a)
          const seen = await marksOf(b)
          const delays: number[] = []
          for (let i = 0; i < LETTERS; i++) {
            const typed = sent.find((m) => m.length === base + i + 1)
            const shown = seen.find((m) => m.length >= base + i + 1)
            if (typed === undefined || shown === undefined) throw new Error(`letter ${i + 1} of run ${run + 1} was not paired`)
            delays.push(shown.at - typed.at)
          }
          runs.push(summary(delays))
          all.push(...delays)
          console.log(`[measure] delay ${delayMs} ms, run ${run + 1}: ${JSON.stringify(summary(delays))}; delays ${delays.map(round).join(' ')}`)
          // The relay takes the last letters before the next run starts.
          await a.waitForTimeout(2000)
        }
        const result = {
          relayDelayMs: delayMs,
          letters: LETTERS,
          gapMs: GAP_MS,
          runs,
          all: summary(all),
          loroLoadMs: await loroLoadMs(pair.wa),
          relayFileBytes: relay.bytes(),
        }
        console.log(`[measure] ${JSON.stringify(result)}`)
        expect(result.all.p95, `the 95th percentile with the relay holding each message ${delayMs} ms`).toBeLessThan(P95_UNDER_MS[delayMs])
      } finally {
        await pair.close()
      }
    })
  }
})
