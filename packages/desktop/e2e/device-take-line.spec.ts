// Another device's large change (EA15d part 5,
// docs/plans/ea15d-waiting-screens.md, §4.3; design-system D145): a quiet
// line while the window stays editable. Two sessions on one folder stand for
// two computers (`launchPeer`, as the audit harness's `joinPeer` does). The
// first removes a tag from 600 pages; the second, the one under test, takes
// the change in the jobs process and lands it in the index in steps of ten
// nodes with 100 ms between two (`ALEPH_TAKE_JOB_BYTES=0`,
// `ALEPH_TAKE_TICK_MS=0`, `ALEPH_TAKE_PAUSE_MS=100`), about six seconds.
//
// What the second window shows: from 0.3 s a pill, `Taking in 1,200 of 4,300
// nodes from <the device>…` (the name Settings › Workspace shows for it, read
// from the folder), no Cancel, no bar, no time left; a key typed into a row
// lands while the line shows (the root is not inert, nothing is held); at
// its end `Took in 4,300 nodes from <the device>`, held 3 s, then fading out.
// The pill rises 8px and fades in over `base`, and leaves over `slow`; under
// reduced motion it fades alone. Its capital stands on the pill's middle
// within 0.75 px, read from pixels, in both themes.

import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { textInk } from './ink.js'
import { gotoSection, launchPeer, launchWith } from './workspace.js'

const PEER_ENV = { ALEPH_TAKE_JOB_BYTES: '0', ALEPH_TAKE_TICK_MS: '0', ALEPH_TAKE_PAUSE_MS: '100' }

const STAMP = '[2026-11-02 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const id = (n: number) => `1c000000-0000-4000-a000-${n.toString(16).padStart(12, '0')}`
const TAGGED = 600
const HOME_ROW = 'A row on Home'

/** Home with one row, and 600 Library pages that carry #proj. */
const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Home\n${drawer('00000000-0000-0000-0000-000000000008')}*** ${HOME_ROW}\n${drawer(id(10))}` +
  `** Library\n${drawer('00000000-0000-0000-0000-000000000002')}` +
  Array.from({ length: TAGGED }, (_, i) => `*** Page ${String(i + 1)}  :proj:\n${drawer(id(2000 + i))}`).join('') +
  `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}*** proj\n${drawer(id(1))}`

/** An IPC call from a window, as the app's own code makes it. */
const invokeOn = (page: Page, channel: string, args: Record<string, unknown>): Promise<unknown> =>
  page.evaluate(([c, a]) => (window as unknown as { aleph: { invoke(channel: string, args: unknown): Promise<unknown> } }).aleph.invoke(c, a), [
    channel,
    args,
  ] as const)

/** `value`, or a failure naming what was missing: the spec reads nothing it did not find. */
function need<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new Error(`no ${what}`)
  return value
}

async function setTheme(page: Page, theme: string): Promise<void> {
  await page.evaluate((t) => {
    document.documentElement.setAttribute('data-theme', t)
  }, theme)
  await page.waitForTimeout(400)
}

/** The folder's device directories: the first session's alone, before the second opens. */
const deviceIds = (dir: string): string[] =>
  readdirSync(join(dir, '.aleph', 'devices'), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)

/** A device's name as the folder holds it, which Settings › Workspace shows. */
const deviceName = (dir: string, device: string): string =>
  (JSON.parse(readFileSync(join(dir, '.aleph', 'devices', device, 'device.json'), 'utf8')) as { name: string }).name

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')

/** One frame of the pill: its time, its text, its opacity and how far it stands below its place. */
interface PillFrame {
  t: number
  text: string
  opacity: number
  below: number
  leaving: boolean
}

/** From here on, the pill a frame at a time, in `window.__pill`. */
const recordPill = (page: Page) =>
  page.evaluate(() => {
    const frames: PillFrame[] = []
    Reflect.set(window, '__pill', frames)
    const look = () => {
      const el = document.querySelector<HTMLElement>('.toast')
      if (el !== null) {
        const style = getComputedStyle(el)
        const m = new DOMMatrixReadOnly(style.transform === 'none' ? undefined : style.transform)
        frames.push({
          t: performance.now(),
          text: (el.querySelector('.toast-text') ?? el).textContent,
          opacity: Number(style.opacity),
          below: m.m42,
          leaving: el.classList.contains('is-leaving'),
        })
      } else if (frames.length > 0 && frames[frames.length - 1]?.text !== '(none)') {
        frames.push({ t: performance.now(), text: '(none)', opacity: 0, below: 0, leaving: false })
      }
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
const pillFrames = (page: Page): Promise<PillFrame[]> => page.evaluate(() => Reflect.get(window, '__pill') as PillFrame[])

/** The pill's words through its states: a count is one state, whatever it reads. */
function statesOf(frames: readonly PillFrame[]): string[] {
  const out: string[] = []
  for (const f of frames) {
    const state = f.text.startsWith('Taking in') ? 'taking' : f.text.startsWith('Took in') ? 'took' : f.text.startsWith('Reading changes') ? 'reading' : f.text
    if (out.at(-1) !== state) out.push(state)
  }
  return out
}

/** The whole peer's run: the first computer makes the change, the second takes it. */
async function takeOf(
  reduced: boolean,
): Promise<{ states: string[]; frames: PillFrame[]; name: string; total: number; typed: boolean; ink: Record<string, number>; open: boolean[] }> {
  const ws = await launchWith(SOURCE)
  const known = deviceIds(ws.dir)
  const peer = await launchPeer(ws, { env: PEER_ENV })
  try {
    const { page } = peer
    expect(known).toHaveLength(1)
    const name = deviceName(ws.dir, need(known[0], 'device in the folder'))
    if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' })
    await setTheme(page, 'light')
    await gotoSection(page, 'Notebook')
    const row = page.locator('.app-main .outline-item-row .block-editor-input', { hasText: HOME_ROW }).first()
    await expect(row).toBeVisible()
    await recordPill(page)

    // The first computer removes the tag from every page: a large change.
    const ids = Array.from({ length: TAGGED }, (_, i) => id(2000 + i))
    void invokeOn(ws.page, 'remove_tag_from_blocks', { tag: 'proj', blockIds: ids })

    const toast = page.locator('.toast')
    await expect(toast).toHaveText(new RegExp(`^Taking in [\\d,]+ of [\\d,]+ nodes from ${escaped(name)}…$`, 'u'), { timeout: 45_000 })
    // Quiet: a plain status pill, with no Cancel and no bar, and nothing shut.
    expect(await toast.locator('.toast-action').count()).toBe(0)
    expect(await toast.locator('[role="progressbar"]').count()).toBe(0)
    const open: boolean[] = []
    const windowOpen = async () =>
      page.evaluate(() => document.getElementById('root')?.hasAttribute('inert') !== true && !document.documentElement.hasAttribute('data-long-write'))
    open.push(await windowOpen())

    // A key typed into a row lands while the line shows.
    await row.click()
    await page.keyboard.press('End')
    await page.keyboard.type(' typed', { delay: 20 })
    const typed = (await row.textContent())?.includes(`${HOME_ROW} typed`) === true
    await expect(toast).toHaveText(/^Taking in /u)
    open.push(await windowOpen())

    // The capital on the pill's middle, from pixels, in both themes.
    const ink: Record<string, number> = {}
    for (const theme of ['light', 'dark']) {
      await setTheme(page, theme)
      await expect(toast).toHaveText(/^Taking in /u)
      const box = need(await toast.boundingBox(), 'pill')
      // The "T" of "Taking": the line's first glyph, a capital with no descender.
      const capital = await textInk(page, toast, 'T')
      const off = (capital.top + capital.bottom) / 2 - (box.y + box.height / 2)
      ink[theme] = off
      console.log(
        `[ink] ${theme}: the capital against the pill's middle, ${off.toFixed(2)} px (pill ${String(box.height)}px high, ink ${capital.top.toFixed(2)} to ${capital.bottom.toFixed(2)}, box ${box.y.toFixed(2)})`,
      )
    }
    await setTheme(page, 'light')

    // Its end, held, then gone.
    await expect(toast).toHaveText(new RegExp(`^Took in [\\d,]+ nodes from ${escaped(name)}$`, 'u'), { timeout: 45_000 })
    open.push(await windowOpen())
    await expect(toast).toHaveCount(0, { timeout: 8_000 })
    const frames = await pillFrames(page)
    const last = [...frames].reverse().find((f) => f.text.startsWith('Took in'))
    const total = Number(/Took in ([\d,]+) nodes/u.exec(last?.text ?? '')?.[1]?.replace(/,/gu, ''))
    return { states: statesOf(frames), frames, name, total, typed, ink, open }
  } finally {
    await peer.close()
    await ws.close()
  }
}

/** The pill's motion from its frames: how it rose, how long it held its end, how it left. */
function motionOf(frames: readonly PillFrame[]) {
  const end = frames.findIndex((f) => f.opacity >= 0.999 && Math.abs(f.below) < 0.01)
  const rise = frames.slice(0, end + 1)
  const first = need(rise[0], 'first frame of the rise')
  const last = need(rise.at(-1), 'last frame of the rise')
  const leaving = frames.filter((f) => f.leaving)
  const left = need(leaving[0], 'first frame of the leaving')
  const gone = need(leaving.at(-1), 'last frame of the leaving')
  const took = need(
    frames.find((f) => f.text.startsWith('Took in')),
    'frame of its end',
  )
  return {
    timeline: rise.map((f) => `${(f.t - first.t).toFixed(0)}ms ${f.opacity.toFixed(2)} ${f.below.toFixed(1)}`).join(', '),
    startsBelow: first.below,
    startsOpacity: first.opacity,
    riseMs: last.t - first.t,
    leaveMs: gone.t - left.t,
    heldMs: left.t - took.t,
    leavesInPlace: leaving.every((f) => f.text.startsWith('Took in') && Math.abs(f.below) < 0.01),
    neverBelow: frames.every((f) => Math.abs(f.below) < 0.01),
  }
}

test('a large change from another device shows a quiet line while the window stays editable (a key typed lands; no Cancel, no bar; the capital on the pill’s middle in both themes; the pill rises and leaves by frame)', async () => {
  test.setTimeout(150_000)
  const run = await takeOf(false)
  // Its words, in order: an optional reading, the count, what it took in, gone.
  expect(run.states.filter((s) => s !== 'reading')).toEqual(['taking', 'took', '(none)'])
  expect(run.total).toBeGreaterThanOrEqual(TAGGED)
  // The window took the key while the line showed, and was never shut.
  expect(run.typed).toBe(true)
  expect(run.open.every(Boolean)).toBe(true)
  for (const theme of ['light', 'dark']) {
    const off = need(run.ink[theme], `ink of ${theme}`)
    expect(Math.abs(off), `the capital against the pill's middle, ${theme}: ${off.toFixed(2)} px`).toBeLessThanOrEqual(0.75)
  }
  const motion = motionOf(run.frames)
  // The rise: below its place and transparent at first, in place and drawn about 180 ms later.
  console.log(`[rise] ${motion.timeline}`)
  expect(motion.startsBelow).toBeGreaterThan(2)
  expect(motion.startsOpacity).toBeLessThan(0.9)
  expect(motion.riseMs).toBeGreaterThan(80)
  expect(motion.riseMs).toBeLessThan(400)
  // It held its end about 3 s, then faded over about 280 ms with no travel.
  expect(motion.leavesInPlace).toBe(true)
  console.log(`[leave] ${motion.leaveMs.toFixed(0)} ms`)
  expect(motion.leaveMs).toBeGreaterThan(150)
  expect(motion.leaveMs).toBeLessThan(600)
  expect(motion.heldMs).toBeGreaterThan(2_800)
})

test('under reduced motion the quiet line fades in and out with no rise', async () => {
  test.setTimeout(150_000)
  const run = await takeOf(true)
  const motion = motionOf(run.frames)
  expect(motion.neverBelow).toBe(true)
  expect(motion.startsOpacity).toBeLessThan(0.9)
  expect(run.states.filter((s) => s !== 'reading')).toEqual(['taking', 'took', '(none)'])
})
