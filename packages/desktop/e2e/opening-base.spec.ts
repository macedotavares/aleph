// The wait for the workspace's base (backlog #1365, #1378,
// docs/plans/seeded-apart-rejoin.md, step 8; design-system D145, revised): a
// computer new to a workspace, finding the base still arriving or another
// computer's folder with no base yet, holds the open on the opening card. Its
// line waits for the other devices' changes, with the base's files counted
// while they arrive. From 5 s a block opens under the line on the row spring,
// its sentence and its Open now button fading in over `base`; the press opens
// the workspace from this computer's own files at once. The base whole, the
// workspace joins it; the limit run out, it opens on its own.
//
// Each test opens a first computer A on a fresh folder, waits for its whole
// base (the manifest and its 64 packs at their sizes) and quits it, then opens
// computer B with its own app data on the same folder.

import { expect, test } from '@playwright/test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, type ElectronApplication, type Page } from 'playwright'
import { APP, HIDDEN_WINDOW, launchWith, quitApp } from './workspace.js'

const STAMP = '[2026-11-02 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Home\n${drawer('00000000-0000-0000-0000-000000000008')}` +
  `*** A row on the first computer\n${drawer('1d000000-0000-4000-a000-000000000001')}`

const WAITING = 'Waiting for your other devices’ changes to sync'
const HELP = 'Aleph adds your other devices’ changes when they arrive, and keeps what you write here.'

interface Manifest {
  version: string
  packs: number
  sizes: number[]
  /** When the seed was made: two computers that seed the same files make the same seed, at their own times. */
  seededAt: number
  /** The device that wrote it. */
  by: string
}

/** The folder's whole base, or null while none is whole. */
function wholeBase(dir: string): Manifest | null {
  const documentDir = join(dir, '.aleph', 'document')
  if (!existsSync(documentDir)) return null
  for (const version of readdirSync(documentDir)) {
    const file = join(documentDir, version, 'manifest.json')
    if (version.endsWith('.partial') || !existsSync(file)) continue
    const manifest = JSON.parse(readFileSync(file, 'utf8')) as Manifest
    const pack = (p: number) => join(documentDir, version, `pack-${String(p).padStart(2, '0')}.loro`)
    const here = manifest.sizes.filter((size, p) => existsSync(pack(p)) && statSync(pack(p)).size === size).length
    if (here === manifest.packs) return manifest
  }
  return null
}

/** Computer A opens the folder, writes its whole base, and quits; the folder stays. */
async function firstWithBase(): Promise<{ dir: string; base: Manifest }> {
  const ws = await launchWith(SOURCE)
  await expect.poll(() => wholeBase(ws.dir), { timeout: 30_000 }).not.toBeNull()
  await quitApp(ws.app)
  const base = wholeBase(ws.dir)
  if (base === null) throw new Error('computer A left no whole base')
  return { dir: ws.dir, base }
}

/** When each device's document was seeded, as its file names it, by device. */
function seeded(dir: string): Map<string, number | undefined> {
  const devices = join(dir, '.aleph', 'devices')
  return new Map(
    readdirSync(devices, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => [d.name, (JSON.parse(readFileSync(join(devices, d.name, 'device.json'), 'utf8')) as { seededAt?: number }).seededAt]),
  )
}

interface Second {
  app: ElectronApplication
  page: Page
  started: number
  /** What its main process printed, a line at a time, from its launch. */
  lines: string[]
  close: () => Promise<void>
}

/** Computer B, with its own app data and temp folder, opening the folder; nothing waited for. */
async function second(dir: string, env: Record<string, string>): Promise<Second> {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'aleph-e2e-base-')))
  const userData = join(root, 'userdata')
  const temp = join(root, 'tmp')
  mkdirSync(userData)
  mkdirSync(temp)
  writeFileSync(join(userData, 'config.json'), JSON.stringify({ workspaceDir: dir }), 'utf8')
  const started = Date.now()
  const app = await electron.launch({
    executablePath: APP,
    args: [`--user-data-dir=${userData}`, ...(process.platform === 'darwin' ? ['--use-mock-keychain'] : [])],
    env: { ...process.env, ALEPH_BACKGROUND: HIDDEN_WINDOW, ALEPH_VERIFY_CHANGES: '0', TMPDIR: temp, ...env } as Record<string, string>,
  })
  const lines: string[] = []
  const keep = (chunk: Buffer) => void lines.push(...chunk.toString().split('\n'))
  app.process().stdout?.on('data', keep)
  app.process().stderr?.on('data', keep)
  const page = await app.firstWindow()
  return {
    app,
    page,
    started,
    lines,
    close: async () => {
      await quitApp(app)
      rmSync(root, { recursive: true, force: true })
    },
  }
}

/**
 * When B's document was seeded, once its device file names it: the device that
 * is not A's. A's time where B joined A's document; its own where it seeded.
 */
async function seededOfB(dir: string, a: Manifest): Promise<number | undefined> {
  let at: number | undefined
  await expect
    .poll(
      () => {
        at = [...seeded(dir)].find(([device]) => device !== a.by)?.[1]
        return at
      },
      { timeout: 20_000 },
    )
    .toBeDefined()
  return at
}

/** One frame of the card's skip block: when, whether it is shown, its height and its content's opacity. */
interface SkipFrame {
  t: number
  shown: boolean
  height: number
  opacity: number
}

/** From here on, the skip block a frame at a time, in `window.__skip`. */
const recordSkip = (page: Page) =>
  page.evaluate(() => {
    const frames: SkipFrame[] = []
    Reflect.set(window, '__skip', frames)
    const look = () => {
      const block = document.querySelector<HTMLElement>('.workspace-opening-skip')
      const inner = block?.firstElementChild
      if (block !== null && inner instanceof HTMLElement) {
        frames.push({
          t: performance.now(),
          shown: block.classList.contains('is-shown'),
          height: block.getBoundingClientRect().height,
          opacity: Number(getComputedStyle(inner).opacity),
        })
      }
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
const skipFrames = (page: Page): Promise<SkipFrame[]> => page.evaluate(() => (Reflect.get(window, '__skip') as SkipFrame[] | undefined) ?? [])

/** The block's opening from its frames: how long its height took to reach its whole, whether it went back, and its fade's length. */
function openingOf(frames: readonly SkipFrame[]): { grew: number; backwards: boolean; faded: number; first: SkipFrame } {
  const shown = frames.filter((f) => f.shown)
  const first = shown[0]
  if (first === undefined) throw new Error('the skip block never showed')
  const whole = Math.max(...shown.map((f) => f.height))
  const grown = shown.find((f) => f.height >= whole - 0.5) ?? first
  const opaque = shown.find((f) => f.opacity >= 0.999) ?? first
  let backwards = false
  for (let i = 1; i < shown.length; i++) if ((shown[i]?.height ?? 0) < (shown[i - 1]?.height ?? 0) - 0.5) backwards = true
  return { grew: grown.t - first.t, backwards, faded: opaque.t - first.t, first }
}

const opened = (page: Page) => expect(page.locator('.sidebar-item-label').first()).toBeVisible({ timeout: 20_000 })

test.describe('the wait for the workspace’s base (#1365, #1378)', () => {
  test.setTimeout(120_000)

  test('waits while the base arrives, offers to open now at 5 s, and joins it once whole', async () => {
    const { dir, base } = await firstWithBase()
    const pack = join(dir, '.aleph', 'document', base.version, 'pack-05.loro')
    const aside = join(dir, '..', `${base.version}-pack-05.loro`)
    renameSync(pack, aside)
    const b = await second(dir, { ALEPH_BASE_WAIT_MS: '20000' })
    try {
      const { page } = b
      const line = page.locator('.workspace-opening-line')
      await expect(line).toHaveText(`${WAITING}: 63 of 64 files…`, { timeout: 15_000 })
      await recordSkip(page)
      // Before 5 s of the card's clock, no offer: the card's first frame is near the launch.
      expect(Date.now() - b.started < 4_000 ? await page.locator('.workspace-opening-skip.is-shown').count() : 0).toBe(0)
      await expect(page.locator('.workspace-opening-skip.is-shown')).toHaveCount(1, { timeout: 10_000 })
      await page.waitForTimeout(800)
      const motion = openingOf(await skipFrames(page))
      console.log(`[motion] the skip block grew to its height in ${motion.grew.toFixed(0)} ms, its content faded in in ${motion.faded.toFixed(0)} ms`)
      expect(motion.backwards, 'the height never went back').toBe(false)
      expect(motion.grew).toBeGreaterThan(250)
      expect(motion.grew).toBeLessThan(650)
      expect(motion.faded).toBeGreaterThan(100)
      expect(motion.faded).toBeLessThan(350)
      await expect(page.locator('.workspace-opening-skip-help')).toHaveText(HELP)
      await expect(page.locator('.workspace-opening-skip button')).toHaveText('Open now')
      // The pack arrives: the card goes, the workspace opens on the base.
      renameSync(aside, pack)
      await opened(page)
      expect(await seededOfB(dir, base), 'B joined A’s document').toBe(base.seededAt)
    } finally {
      await b.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('asks for a pack iCloud keeps online only, and joins once it downloads (#1392)', async () => {
    const { dir, base } = await firstWithBase()
    const pack = join(dir, '.aleph', 'document', base.version, 'pack-05.loro')
    const aside = join(dir, '..', `${base.version}-pack-05.loro`)
    const placeholder = join(dir, '.aleph', 'document', base.version, '.pack-05.loro.icloud')
    // As macOS 13's iCloud leaves a file it keeps online only: a hidden placeholder beside where it was.
    writeFileSync(placeholder, 'bplist00 iCloud placeholder (test)')
    renameSync(pack, aside)
    const b = await second(dir, { ALEPH_BASE_WAIT_MS: '20000' })
    try {
      const { page } = b
      await expect(page.locator('.workspace-opening-line')).toHaveText(`${WAITING}: 63 of 64 files…`, { timeout: 15_000 })
      // Asked for: Aleph's own line, or the system's answer where the folder is not in iCloud.
      const asked = (line: string) =>
        line.includes('pack-05.loro') && (line.includes('is kept online only (') || line.includes('iCloud could not be asked for'))
      await expect.poll(() => b.lines.some(asked), { timeout: 10_000 }).toBe(true)
      renameSync(aside, pack)
      rmSync(placeholder)
      await opened(page)
      expect(await seededOfB(dir, base), 'B joined A’s document').toBe(base.seededAt)
    } finally {
      await b.close()
      rmSync(aside, { force: true })
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('skipped, it opens at once, and starts its own document', async () => {
    const testInfo = test.info()
    const { dir, base } = await firstWithBase()
    renameSync(join(dir, '.aleph', 'document'), join(dir, '..', `${base.version}-held`))
    const b = await second(dir, { ALEPH_BASE_WAIT_MS: '60000' })
    try {
      const { page } = b
      await expect(page.locator('.workspace-opening-line')).toHaveText(new RegExp(`^${WAITING}…`, 'u'), { timeout: 15_000 })
      await expect(page.locator('.workspace-opening-skip.is-shown')).toHaveCount(1, { timeout: 10_000 })
      await page.waitForTimeout(600)
      // The Skip state, in both themes, kept in the test's output.
      for (const theme of ['light', 'dark']) {
        await page.evaluate((t) => {
          document.documentElement.setAttribute('data-theme', t)
        }, theme)
        await page.waitForTimeout(300)
        await page.screenshot({ path: testInfo.outputPath(`opening-base-skip-${theme}.png`) })
      }
      const pressed = Date.now()
      await page.locator('.workspace-opening-skip button').click()
      await opened(page)
      expect(Date.now() - pressed).toBeLessThan(5_000)
      expect(await seededOfB(dir, base), 'B seeded its own document').not.toBe(base.seededAt)
    } finally {
      await b.close()
      rmSync(join(dir, '..', `${base.version}-held`), { recursive: true, force: true })
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('opens on its own at its limit', async () => {
    const { dir, base } = await firstWithBase()
    renameSync(join(dir, '.aleph', 'document'), join(dir, '..', `${base.version}-held`))
    const b = await second(dir, { ALEPH_BASE_WAIT_MS: '3000' })
    try {
      await expect(b.page.locator('.workspace-opening-line')).toHaveText(new RegExp(`^${WAITING}…`, 'u'), { timeout: 15_000 })
      await opened(b.page)
      expect(Date.now() - b.started).toBeGreaterThanOrEqual(3_000)
    } finally {
      await b.close()
      rmSync(join(dir, '..', `${base.version}-held`), { recursive: true, force: true })
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('a first computer that quit before its base holds up no later open, which writes the files (#1435)', async () => {
    const { dir } = await firstWithBase()
    // The folder as a first open that quit before its base leaves it: no base, and no device file naming one.
    rmSync(join(dir, '.aleph', 'document'), { recursive: true, force: true })
    const devices = join(dir, '.aleph', 'devices')
    for (const device of readdirSync(devices)) {
      const file = join(devices, device, 'device.json')
      if (!existsSync(file)) continue
      const facts = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
      delete facts.base
      writeFileSync(file, `${JSON.stringify(facts, null, 2)}\n`)
    }
    const before = new Set(readdirSync(devices))
    const b = await second(dir, { ALEPH_BASE_WAIT_MS: '20000' })
    try {
      await opened(b.page)
      expect(Date.now() - b.started).toBeLessThan(15_000)
      expect(
        b.lines.some((l) => l.includes("for the workspace's base (")),
        'no wait for a base',
      ).toBe(false)
      await expect
        .poll(
          () => {
            const by = wholeBase(dir)?.by
            return by !== undefined && !before.has(by)
          },
          { timeout: 20_000 },
        )
        .toBe(true)
    } finally {
      await b.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('with reduced motion, the block is whole in its first frame and fades quickly', async () => {
    const { dir, base } = await firstWithBase()
    renameSync(join(dir, '.aleph', 'document'), join(dir, '..', `${base.version}-held`))
    const b = await second(dir, { ALEPH_BASE_WAIT_MS: '20000' })
    try {
      const { page } = b
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await expect(page.locator('.workspace-opening-line')).toHaveText(new RegExp(`^${WAITING}…`, 'u'), { timeout: 15_000 })
      await recordSkip(page)
      await expect(page.locator('.workspace-opening-skip.is-shown')).toHaveCount(1, { timeout: 10_000 })
      await page.waitForTimeout(500)
      const frames = await skipFrames(page)
      const motion = openingOf(frames)
      const whole = Math.max(...frames.map((f) => f.height))
      console.log(`[motion] reduced: first frame ${motion.first.height.toFixed(1)} of ${whole.toFixed(1)} px, faded in ${motion.faded.toFixed(0)} ms`)
      expect(motion.first.height).toBeGreaterThanOrEqual(whole - 0.5)
      expect(motion.faded).toBeLessThan(200)
    } finally {
      await b.close()
      rmSync(join(dir, '..', `${base.version}-held`), { recursive: true, force: true })
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
