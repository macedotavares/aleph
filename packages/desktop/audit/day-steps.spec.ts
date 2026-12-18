// The probe of the day page's Previous and Next (backlog #1502, docs/plans/day-page-steps.md):
// what a press of Previous day or Next day costs a person, frame by frame, on the paged
// Calendar. For each of five cases, ten runs: the time from each press to the first frame
// whose title reads its day, from the last press to the first frame with that title and no
// fade, the longest frame gap and the frames over 33 ms between the first press and that
// frame, the count of fades, the day landed on against the day expected, the title against
// the rows in each frame, the focused element after the landing, and each run's
// get_or_create_date calls and the main process's longest hold.
//
//   A  one press, onto a made day.            B  one press, onto a day never made.
//   C  three presses 80 ms apart.             D  three presses 40 ms apart.
//   E  case C, through days never made.
//
// Run it on the Mac, before the change (a build of e251266) and after it, on `small` and on `grown`:
//
//   env -u ELECTRON_RUN_AS_NODE AUDIT_INDEX_MINUTES=0 AUDIT_SPEC=day-steps.spec.ts \
//     AUDIT_APP=<build> AUDIT_WORKSPACE=~/.aleph-budgets/small AUDIT_LABEL=steps-<before|after> pnpm efficiency

import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from '@playwright/test'
import type { Page } from 'playwright'
import { calendarLabel, dayHeading, present, type CalendarPath } from '@aleph/shared'
import { openSession, invokeIn, sourceFolder, type Session } from './harness.js'
import { findTargets } from './targets.js'
import { addDays, dateParts } from '../src/lib/day-stream.js'

const label = process.env['AUDIT_LABEL'] ?? 'steps'
const outDir = resolve(import.meta.dirname, 'results')
const RUNS = 10

interface Frame {
  at: number
  title: string
  fading: boolean
  rows: number
  /** The first row's text: the page's rows, to hold the title against. */
  first: string
  active: string
}

interface Recorded {
  frames: Frame[]
  downs: number[]
  fades: number
}

interface Case {
  name: string
  slug: string
  presses: number
  gap: number
  /** The day pressed from is made, and the days pressed onto are never made. */
  fresh: boolean
}

const CASES: Case[] = [
  { name: 'A: one press, a made day', slug: 'A', presses: 1, gap: 0, fresh: false },
  { name: 'B: one press, a day never made', slug: 'B', presses: 1, gap: 0, fresh: true },
  { name: 'C: three presses, 80 ms apart', slug: 'C', presses: 3, gap: 80, fresh: false },
  { name: 'D: three presses, 40 ms apart', slug: 'D', presses: 3, gap: 40, fresh: false },
  { name: 'E: three presses, 80 ms apart, days never made', slug: 'E', presses: 3, gap: 80, fresh: true },
]

const openUrl = (s: Session, url: string) =>
  s.app.evaluate(
    ({ app }, u) =>
      app.emit(
        'open-url',
        {
          preventDefault() {
            /* a stand-in event: there is no default to prevent */
          },
        },
        u,
      ),
    url,
  )

const median = (xs: number[]) => {
  const sorted = [...xs].sort((a, b) => a - b)
  return sorted.length === 0 ? null : Math.round(present(sorted[Math.floor(sorted.length / 2)]) * 10) / 10
}
const worst = (xs: number[]) => (xs.length === 0 ? null : Math.round(Math.max(...xs) * 10) / 10)

/** The title a day's page shows. */
const titleOf = (iso: string) => {
  const [y, m, d] = dateParts(iso)
  return present(calendarLabel('day', dayHeading(y, m, d)))
}

/** Starts the recorder in the page: the fades counted, every pointerdown stamped, and each frame's view. */
async function startRecorder(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as Window & { __steps?: { on: boolean; frames: Frame[]; downs: number[]; fades: number } }
    const rec = { on: true, frames: [] as Frame[], downs: [] as number[], fades: 0 }
    w.__steps = rec
    const start = document.startViewTransition.bind(document)
    document.startViewTransition = ((callback?: ViewTransitionUpdateCallback) => {
      rec.fades++
      return start(callback)
    }) as typeof document.startViewTransition
    window.addEventListener('pointerdown', () => rec.downs.push(performance.now()), true)
    const tick = () => {
      rec.frames.push({
        at: performance.now(),
        title: (document.querySelector('.app-main .section-title')?.textContent ?? '').trim(),
        fading: document.documentElement.classList.contains('view-fading'),
        rows: document.querySelectorAll('.app-main .outline-item-row[data-placement-id]').length,
        first: (document.querySelector('.app-main .outline-item-row[data-placement-id] .block-editor-input')?.textContent ?? '').trim(),
        active: (document.activeElement?.textContent ?? '').trim().slice(0, 40),
      })
      if (rec.on) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}

async function stopRecorder(page: Page): Promise<Recorded> {
  return page.evaluate(() => {
    const rec = (window as Window & { __steps?: { on: boolean; frames: Frame[]; downs: number[]; fades: number } }).__steps
    if (rec === undefined) throw new Error('the recorder was never started')
    rec.on = false
    return { frames: rec.frames, downs: rec.downs, fades: rec.fades }
  })
}

/** A press by where the button is, as a hand's. */
async function pressAt(page: Page, button: string): Promise<void> {
  const box = present(await page.locator('.calendar-nav .calendar-nav-btn', { hasText: button }).boundingBox())
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

/** One run's numbers, from what the recorder saw. */
function read(rec: Recorded, titles: string[]) {
  const downs = rec.downs
  const first = present(downs[0])
  const last = present(downs.at(-1))
  const finalTitle = present(titles.at(-1))
  const perPress = titles.map((t, i) => {
    const f = rec.frames.find((fr) => fr.at >= present(downs[i]) && fr.title === t)
    return f === undefined ? null : Math.round((f.at - present(downs[i])) * 10) / 10
  })
  const landed = rec.frames.find((f) => f.at >= last && f.title === finalTitle && !f.fading)
  const span = rec.frames.filter((f) => f.at >= first && (landed === undefined || f.at <= landed.at))
  let gap = 0
  let over33 = 0
  for (let i = 1; i < span.length; i++) {
    const g = present(span[i]).at - present(span[i - 1]).at
    gap = Math.max(gap, g)
    if (g > 33) over33++
  }
  // A title ahead of its rows: a frame whose title shows rows other than the ones its last frame shows.
  const settled = new Map<string, string>()
  for (const f of rec.frames) if (f.title !== '') settled.set(f.title, f.first)
  const ahead = rec.frames.filter((f) => f.title !== '' && settled.get(f.title) !== f.first).length
  const lastFrame = present(rec.frames.at(-1))
  return {
    perPress,
    toLanding: landed === undefined ? null : Math.round((landed.at - last) * 10) / 10,
    longestGap: Math.round(gap * 10) / 10,
    framesOver33: over33,
    fades: rec.fades,
    landedOn: lastFrame.title,
    expected: finalTitle,
    rightDay: lastFrame.title === finalTitle,
    titleAheadOfRows: ahead,
    blankFrames: rec.frames.filter((f) => f.title === '' || f.rows === 0).length,
    focused: lastFrame.active,
  }
}

test('the day page steps', async () => {
  const s = await openSession(label, sourceFolder(), { measure: false })
  const text = s.text()
  const t = findTargets(text)
  const days = [...text.matchAll(/^\*+ (\d{4}-\d{2}-\d{2}) \w+$/gm)].map((m) => present(m[1])).sort()
  const latest = present(days.at(-1))
  const start = present(/^(\d{4}-\d{2}-\d{2})/.exec(t.day.title)?.[1])
  console.log(`[probe] ${s.run.blocks} blocks; the busiest day ${t.day.title} (${t.day.rows} rows); the latest day ${latest}`)
  mkdirSync(outDir, { recursive: true })
  const results: Array<Record<string, unknown>> = []
  try {
    // The paged Calendar, as e2e/calendar-days.ts' `continuous` sets the other.
    await s.page.evaluate(() =>
      (window as Window & { aleph?: { setWorkspaceSettings(settings: unknown): Promise<unknown> } }).aleph?.setWorkspaceSettings({
        calendar: { continuous: false },
      }),
    )
    await s.page.reload()
    await s.page.waitForSelector('.sidebar-item-label', { timeout: 60_000 })

    /** The day's page open on `id`, its title read. */
    const openDay = async (id: string, iso: string) => {
      await openUrl(s, `aleph://id/${id}`)
      await s.page.waitForFunction(
        (title) =>
          (document.querySelector('.app-main .section-title')?.textContent ?? '').includes(title) &&
          !document.documentElement.classList.contains('view-fading'),
        titleOf(iso),
        { timeout: 30_000 },
      )
      await s.page.locator('.calendar-nav .calendar-nav-btn', { hasText: 'Previous day' }).waitFor({ timeout: 30_000 })
      await s.page.waitForTimeout(500)
    }

    let farther = 0
    for (const c of CASES) {
      const runs: Array<Record<string, unknown>> = []
      for (let i = 0; i < RUNS; i++) {
        const dir = i % 2 === 0 ? -1 : 1
        // Never made: a day far ahead of the latest, made for the run alone, and the presses go on from it.
        let from = start
        let id = t.day.id
        if (c.fresh) {
          farther++
          from = addDays(latest, 30 + farther * 10)
          const [y, m, d] = dateParts(from)
          id = (await invokeIn<CalendarPath>(s.page, 'get_or_create_date', { year: y, month: m, day: d })).dayId
        }
        const button = dir < 0 ? 'Previous day' : 'Next day'
        const titles = Array.from({ length: c.presses }, (_, k) => titleOf(addDays(from, dir * (k + 1))))
        await openDay(id, from)
        const taken: { rec?: Recorded } = {}
        const m = await s.measure(
          `${c.name} (${i + 1})`,
          async () => {
            await startRecorder(s.page)
            await s.page.waitForTimeout(40)
            for (let k = 0; k < c.presses; k++) {
              await pressAt(s.page, button)
              if (k < c.presses - 1) await s.page.waitForTimeout(c.gap)
            }
            await s.page
              .waitForFunction(
                (title) =>
                  (document.querySelector('.app-main .section-title')?.textContent ?? '').includes(title) &&
                  !document.documentElement.classList.contains('view-fading'),
                present(titles.at(-1)),
                { timeout: 5_000 },
              )
              .catch(() => {
                /* why: a run that never lands is a result, read from the frames. */
              })
            await s.page.waitForTimeout(300)
            taken.rec = await stopRecorder(s.page)
          },
          { max: 60_000 },
        )
        const got = invokedChannel(m, 'get_or_create_date')
        const one = { run: i + 1, direction: dir, ...read(present(taken.rec), titles), getOrCreateDate: got, longestHold: m.main.held ?? null }
        runs.push(one)
        // A recorder's wrappers stack on a page's reload: the next run starts clean.
        await s.page.reload()
        await s.page.waitForSelector('.sidebar-item-label', { timeout: 60_000 })
      }
      const num = (key: string) => runs.map((r) => r[key]).filter((v): v is number => typeof v === 'number')
      const press1 = runs.map((r) => (r['perPress'] as Array<number | null>)[0]).filter((v): v is number => v !== null && v !== undefined)
      const summary = {
        case: c.name,
        pressToItsDay: { median: median(press1), worst: worst(press1) },
        lastPressToLanding: { median: median(num('toLanding')), worst: worst(num('toLanding')) },
        longestGap: { median: median(num('longestGap')), worst: worst(num('longestGap')) },
        framesOver33: { median: median(num('framesOver33')), worst: worst(num('framesOver33')) },
        fades: { median: median(num('fades')), worst: worst(num('fades')) },
        landedOnTheDayExpected: `${runs.filter((r) => r['rightDay'] === true).length}/${runs.length}`,
        titleAheadOfRows: worst(num('titleAheadOfRows')),
        blankFrames: worst(num('blankFrames')),
        longestHold: { median: median(num('longestHold')), worst: worst(num('longestHold')) },
      }
      console.log(`[probe] ${JSON.stringify(summary)}`)
      results.push({ ...summary, runs })
    }
  } finally {
    const file = join(outDir, `${label}-day-steps.json`)
    writeFileSync(file, JSON.stringify({ label, blocks: s.run.blocks, results, log: s.run.log }, null, 1))
    console.log(`[probe] saved ${file}`)
    await s.close()
  }
})

/** The calls to one channel in a measured run: their count and total time, ms. */
function invokedChannel(m: { main: { calls: Record<string, { count: number; ms: number }> } }, channel: string): { count: number; ms: number } {
  const call = m.main.calls[channel]
  return { count: call?.count ?? 0, ms: Math.round((call?.ms ?? 0) * 10) / 10 }
}
