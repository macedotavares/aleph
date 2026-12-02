// A large write of your own, cancelled (EA15d part 4,
// docs/plans/ea15d-waiting-screens.md, §4.2; design-system D145): a large
// change shows its count and a Cancel, and pressing Cancel or Esc puts
// everything back. A tag on 400 nodes is deleted, a node a slice with 40 ms
// between two (`ALEPH_SLICE_PAUSE_MS`), about 16 s, and cancelled once its
// line shows. The rows keep their tag, in the window and in the files, and
// the cancel leaves no step to undo.
//
// The pill's motion is read a frame at a time: it rises 8px and fades in
// over `base` (a fade alone under reduced motion), its text swaps in place,
// and it fades out over `slow` once the cancelled line has held 3 s. The
// button's ink stands on the line's, within 0.75 px, in both themes.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { textInk } from './ink.js'
import { gotoSection, launchWith, workspaceText, type Workspace } from './workspace.js'

const ENV = { ALEPH_SLICE_MS: '0', ALEPH_SLICE_PAUSE_MS: '40', ALEPH_VERIFY_CHANGES: '1', ALEPH_VERIFY_ORG_WRITES: '1' }

const STAMP = '[2026-11-02 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const id = (n: number) => `1b000000-0000-4000-a000-${n.toString(16).padStart(12, '0')}`
const TAGGED = 400

/** Home, and 400 Library pages that carry #proj. */
const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Home\n${drawer('00000000-0000-0000-0000-000000000008')}*** A row on Home\n${drawer(id(10))}` +
  `** Library\n${drawer('00000000-0000-0000-0000-000000000002')}` +
  Array.from({ length: TAGGED }, (_, i) => `*** Page ${String(i + 1)}  :proj:\n${drawer(id(2000 + i))}`).join('') +
  `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}*** proj\n${drawer(id(1))}`

const carriers = (ws: Workspace) => [...workspaceText(ws.dir).matchAll(/^\*+ Page \d+ +:proj:$/gmu)].length

async function setTheme(page: Page, theme: string): Promise<void> {
  await page.evaluate((t) => {
    document.documentElement.setAttribute('data-theme', t)
  }, theme)
  await page.waitForTimeout(400)
}

/** The tag's row on the Tags page, and its delete asked for, up to the dialog's button. */
async function askToDelete(page: Page) {
  const tagRow = page.locator('.app-main .outline-item-row', { has: page.locator('.block-editor-input', { hasText: /^proj$/u }) }).first()
  await gotoSection(page, 'Tags')
  await tagRow.click({ button: 'right' })
  await page.locator('.block-context-menu').getByText('Delete', { exact: false }).first().click()
  await page.locator('.confirm-dialog').waitFor()
  return { tagRow, confirm: page.locator('.confirm-dialog').getByRole('button', { name: 'Delete tag' }) }
}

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
          // The line's words, without its button's.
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

/** A run of frames: how long it took, its first and last frame. */
interface Run {
  frames: PillFrame[]
  first: PillFrame
  last: PillFrame
  ms: number
}

function runOf(frames: PillFrame[], what: string): Run {
  const first = frames[0]
  const last = frames[frames.length - 1]
  if (first === undefined || last === undefined) throw new Error(`no frame of the pill's ${what}`)
  return { frames, first, last, ms: last.t - first.t }
}

/** The pill's rise: from its first frame until it stands in place, fully drawn. */
function rise(frames: readonly PillFrame[]): Run {
  const end = frames.findIndex((f) => f.opacity >= 0.999 && Math.abs(f.below) < 0.01)
  return runOf(frames.slice(0, end + 1), 'rise')
}

/** The pill's leaving: its frames once it began to fade, to its last. */
function leaving(frames: readonly PillFrame[]): Run {
  return runOf(
    frames.filter((f) => f.leaving),
    'leaving',
  )
}

/** Whether each frame's `key` is no more than the one before's. */
const never = (frames: readonly PillFrame[], key: 'opacity' | 'below'): boolean =>
  frames.every((f, i) => i === 0 || f[key] <= (frames[i - 1]?.[key] ?? 0) + 0.01)

const timeline = (run: Run): string => run.frames.map((f) => `${(f.t - run.first.t).toFixed(0)}ms ${f.opacity.toFixed(2)} ${f.below.toFixed(1)}`).join(', ')

/** The rows and the files keep the tag; and Cmd+Z has no step to undo. */
async function nothingChanged(ws: Workspace, tagRow: ReturnType<Page['locator']>): Promise<void> {
  const { page } = ws
  await expect(tagRow).toHaveCount(1)
  await page.waitForTimeout(1_500)
  expect(carriers(ws)).toBe(TAGGED)
  await gotoSection(page, 'Library')
  await expect(page.locator('.app-main .block-tag-name', { hasText: /^proj$/u }).first()).toBeVisible()
  // No undo step: Cmd+Z undoes nothing, and the tag stays on every row.
  await gotoSection(page, 'Tags')
  await page.keyboard.press('ControlOrMeta+z')
  await page.waitForTimeout(1_500)
  await expect(tagRow).toHaveCount(1)
  expect(carriers(ws)).toBe(TAGGED)
}

/** The pill's text, swapped in place, through each state, ending gone. */
function statesOf(frames: readonly PillFrame[]): string[] {
  const out: string[] = []
  for (const f of frames) {
    const state = f.text.startsWith('Removing the tag from') ? 'running' : f.text
    if (out.at(-1) !== state) out.push(state)
  }
  return out
}

test('Cancel puts everything back: the line says so, then that nothing changed, and the cancel leaves no step (light theme, the pill’s rise and leaving read by frame, the button’s ink on the line’s in both themes)', async () => {
  test.setTimeout(90_000)
  const ws = await launchWith(SOURCE, { env: ENV })
  try {
    const { page } = ws
    await setTheme(page, 'light')
    const toast = page.locator('.toast')
    const button = toast.locator('.toast-action', { hasText: 'Cancel' })
    const { tagRow, confirm } = await askToDelete(page)
    await recordPill(page)
    await confirm.click()

    // From 0.3 s: the count, and Cancel with its keys, at the asking width.
    await expect(toast).toContainText(/Removing the tag from \d+ of 400 nodes…/u, { timeout: 2_000 })
    await expect(button).toBeVisible()
    await expect(button.locator('.toast-action-keys')).toHaveText(/^(⎋|Esc)$/u)
    await expect(page.locator('#root')).toHaveAttribute('inert', '')
    expect(await button.evaluate((el) => getComputedStyle(el).cursor)).toBe('pointer')

    // The button's ink on the line's: its capital beside the line's, within 0.75 px, both themes.
    for (const theme of ['light', 'dark'] as const) {
      await setTheme(page, theme)
      const line = await textInk(page, toast.locator('.toast-text'), 'R')
      const word = await textInk(page, button, 'C')
      const off = (word.top + word.bottom) / 2 - (line.top + line.bottom) / 2
      console.log(`[ink] ${theme}: Cancel's capital against the line's, ${off.toFixed(2)} px`)
      expect(Math.abs(off), `Cancel's capital against the line's, ${theme}: ${off.toFixed(2)} px`).toBeLessThanOrEqual(0.75)
    }
    await setTheme(page, 'light')

    // Pressed: the line says it is putting everything back at once, its button gone, the window still shut.
    await button.click()
    await expect(toast).toHaveText(/^Putting everything back…/u, { timeout: 1_000 })
    // Rolled back: the window takes input again, and the line says nothing changed.
    await expect(page.locator('#root')).not.toHaveAttribute('inert', '', { timeout: 5_000 })
    await expect(toast).toHaveText('Cancelled. Nothing changed.')
    // It holds 3 s, then fades out over `slow` and goes.
    await expect(toast).toHaveCount(0, { timeout: 6_000 })

    const frames = await pillFrames(page)
    expect(statesOf(frames)).toEqual(['running', 'Putting everything back…', 'Cancelled. Nothing changed.', '(none)'])
    // The rise: 8px below its place and transparent at first, in place and drawn about 180 ms later.
    const up = rise(frames)
    console.log(`[rise] ${timeline(up)}`)
    expect(up.first.below).toBeGreaterThan(2)
    expect(up.first.opacity).toBeLessThan(0.9)
    expect(up.ms).toBeGreaterThan(80)
    expect(up.ms).toBeLessThan(400)
    expect(never(up.frames, 'below')).toBe(true)
    // The leaving: the cancelled line, fading from drawn to gone over about 280 ms, no travel.
    const out = leaving(frames)
    console.log(`[leave] ${timeline(out)}`)
    expect(out.frames.every((f) => f.text === 'Cancelled. Nothing changed.' && Math.abs(f.below) < 0.01)).toBe(true)
    expect(never(out.frames, 'opacity')).toBe(true)
    expect(out.ms).toBeGreaterThan(150)
    expect(out.ms).toBeLessThan(600)
    // It held about 3 s before it began to leave.
    const said = frames.find((f) => f.text === 'Cancelled. Nothing changed.')
    expect(out.first.t - (said?.t ?? out.first.t)).toBeGreaterThan(2_800)

    await nothingChanged(ws, tagRow)
  } finally {
    await ws.close()
  }
})

test('Esc puts everything back the same way (dark theme)', async () => {
  test.setTimeout(90_000)
  const ws = await launchWith(SOURCE, { env: ENV })
  try {
    const { page } = ws
    await setTheme(page, 'dark')
    const toast = page.locator('.toast')
    const { tagRow, confirm } = await askToDelete(page)
    await recordPill(page)
    await confirm.click()
    await expect(toast.locator('.toast-action', { hasText: 'Cancel' })).toBeVisible({ timeout: 2_000 })
    // Another key is held back: no row, no undo, while it runs.
    await page.keyboard.press('ControlOrMeta+z')
    await page.keyboard.press('Escape')
    await expect(toast).toHaveText(/^Putting everything back…/u, { timeout: 1_000 })
    await expect(page.locator('#root')).not.toHaveAttribute('inert', '', { timeout: 5_000 })
    await expect(toast).toHaveText('Cancelled. Nothing changed.')
    await expect(toast).toHaveCount(0, { timeout: 6_000 })
    expect(statesOf(await pillFrames(page))).toEqual(['running', 'Putting everything back…', 'Cancelled. Nothing changed.', '(none)'])
    await nothingChanged(ws, tagRow)
  } finally {
    await ws.close()
  }
})

test('under reduced motion the pill fades in and out with no rise', async () => {
  test.setTimeout(90_000)
  const ws = await launchWith(SOURCE, { env: ENV })
  try {
    const { page } = ws
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const toast = page.locator('.toast')
    const { tagRow, confirm } = await askToDelete(page)
    await recordPill(page)
    await confirm.click()
    await expect(toast.locator('.toast-action', { hasText: 'Cancel' })).toBeVisible({ timeout: 2_000 })
    await page.keyboard.press('Escape')
    await expect(toast).toHaveText('Cancelled. Nothing changed.', { timeout: 5_000 })
    await expect(toast).toHaveCount(0, { timeout: 6_000 })
    const frames = await pillFrames(page)
    // No frame stands below its place; the first is still fading in.
    expect(frames.every((f) => Math.abs(f.below) < 0.01)).toBe(true)
    const up = rise(frames)
    console.log(`[rise, reduced] ${timeline(up)}`)
    expect(up.first.opacity).toBeLessThan(0.9)
    const out = leaving(frames)
    expect(out.frames.length).toBeGreaterThan(3)
    await nothingChanged(ws, tagRow)
  } finally {
    await ws.close()
  }
})
