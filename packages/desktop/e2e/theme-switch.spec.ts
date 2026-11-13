// The theme switch is one cross-fade of the whole window (design-system
// D116; your Inbox of 2026-11-13, with a recording: the sidebar's material
// changed first, the page 270 to 420 ms later in one frame, and the chips
// and buttons eased to their colours after it). At once, over at least
// 200 ms, every part together: the root pictured before and after, no
// element running a transition of its own meanwhile, and the native theme
// (the sidebar's material) changed once the fade is over, under its cover.

import { test, expect, type Page } from '@playwright/test'
import { launchWith, ONE_PROPERTY_ONE_TAG, type Workspace } from './workspace.js'

interface Frame {
  t: number
  theme: string | null
  switching: boolean
  cover: boolean
  transitions: number
  rootFade: number | null
}

/** Each animation frame's state of the switch, until `stop` is called. */
async function sampleFrames(page: Page): Promise<() => Promise<Frame[]>> {
  await page.evaluate(() => {
    const w = window as unknown as { __frames: unknown[]; __stop: boolean }
    w.__frames = []
    w.__stop = false
    const read = () => {
      const root = document.documentElement
      const animations = document.getAnimations()
      const fade = animations.find((a) => ((a.effect as KeyframeEffect | null)?.pseudoElement ?? '').includes('view-transition-new(root)'))
      w.__frames.push({
        t: performance.timeOrigin + performance.now(),
        theme: root.getAttribute('data-theme'),
        switching: root.classList.contains('theme-switching'),
        cover: root.classList.contains('theme-cover'),
        transitions: animations.filter((a) => a instanceof CSSTransition).length,
        rootFade: fade === undefined ? null : Number(fade.effect!.getComputedTiming().duration),
      })
      if (!w.__stop) requestAnimationFrame(read)
    }
    requestAnimationFrame(read)
  })
  return () =>
    page.evaluate(() => {
      const w = window as unknown as { __frames: Frame[]; __stop: boolean }
      w.__stop = true
      return w.__frames
    })
}

/** When the main process's native theme changes, read every 2 ms. */
async function watchNative(ws: Workspace): Promise<() => Promise<Array<{ t: number; source: string }>>> {
  await ws.app.evaluate(({ nativeTheme }) => {
    const g = globalThis as unknown as { __native: Array<{ t: number; source: string }>; __nativeTimer: ReturnType<typeof setInterval> }
    clearInterval(g.__nativeTimer)
    g.__native = [{ t: performance.timeOrigin + performance.now(), source: nativeTheme.themeSource }]
    g.__nativeTimer = setInterval(() => {
      const last = g.__native[g.__native.length - 1]!
      if (nativeTheme.themeSource !== last.source) g.__native.push({ t: performance.timeOrigin + performance.now(), source: nativeTheme.themeSource })
    }, 2)
  })
  return () => ws.app.evaluate(() => (globalThis as unknown as { __native: Array<{ t: number; source: string }> }).__native)
}

/** The frames the window paints, each as the mean brightness of its right half (the page, clear of the sidebar). */
async function paintedFrames(page: Page): Promise<() => Promise<Array<{ t: number; luma: number }>>> {
  const cdp = await page.context().newCDPSession(page)
  const shots: Array<{ t: number; data: string }> = []
  cdp.on('Page.screencastFrame', (f: { metadata: { timestamp: number }; data: string; sessionId: number }) => {
    shots.push({ t: f.metadata.timestamp * 1000, data: f.data })
    void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId })
  })
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1, maxWidth: 400, maxHeight: 400 })
  return async () => {
    await cdp.send('Page.stopScreencast')
    await cdp.detach()
    const lumas = await page.evaluate(async (frames) => {
      const out: number[] = []
      for (const b64 of frames) {
        const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
        const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
        const g = canvas.getContext('2d')!
        g.drawImage(bitmap, 0, 0)
        const x0 = Math.floor(bitmap.width / 2)
        const d = g.getImageData(x0, 0, bitmap.width - x0, bitmap.height).data
        let sum = 0
        for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!
        out.push(sum / (d.length / 4))
      }
      return out
    }, shots.map((s) => s.data))
    return shots.map((s, i) => ({ t: s.t, luma: lumas[i]! }))
  }
}

/** The switch has ended: the native theme set, the classes gone. */
async function settled(ws: Workspace, source: string): Promise<void> {
  await expect.poll(() => ws.app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe(source)
  await expect
    .poll(() => ws.page.evaluate(() => ['theme-switching', 'theme-cover', 'theme-settling'].some((c) => document.documentElement.classList.contains(c))))
    .toBe(false)
}

test('a theme switch fades the whole window at once over slow, and the native theme follows under its cover', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('radio', { name: 'Light' }).click()
    await settled(ws, 'light')
    await page.waitForTimeout(300)

    const frames = await sampleFrames(page)
    const native = await watchNative(ws)
    const painted = await paintedFrames(page)
    const clickAt = await page.evaluate(() => performance.timeOrigin + performance.now())
    await page.getByRole('radio', { name: 'Dark' }).click()
    await settled(ws, 'dark')
    await page.waitForTimeout(200)
    const seen = await frames()
    const changes = await native()
    const shots = (await painted()).filter((s) => s.t >= clickAt)

    // The root is pictured and fades over `slow`, 280 ms.
    const fading = seen.filter((f) => f.rootFade !== null)
    expect(fading.length, 'frames of the root fade').toBeGreaterThan(5)
    expect(fading[0]!.rootFade).toBeGreaterThanOrEqual(200)
    // It starts at once: within a few frames of the click.
    expect(fading[0]!.t - clickAt).toBeLessThan(150)
    // Nothing runs a transition of its own while it does.
    expect(seen.filter((f) => f.switching).map((f) => f.transitions)).toEqual(seen.filter((f) => f.switching).map(() => 0))
    // The sidebar's material is covered for the fade (a native material
    // sits behind it on macOS), and the system is told once it is over.
    if (process.platform === 'darwin') expect(fading.every((f) => f.cover)).toBe(true)
    const toDark = changes.find((c) => c.source === 'dark')!
    expect(toDark.t).toBeGreaterThanOrEqual(fading[fading.length - 1]!.t - 20)

    // The pixels: from light to dark through the frames between, each a
    // step further, over at least 200 ms. Before, one frame went all the way.
    const first = shots[0]!.luma
    const last = shots[shots.length - 1]!.luma
    expect(first - last, 'light to dark').toBeGreaterThan(100)
    const between = shots.filter((s) => s.luma < first - 4 && s.luma > last + 4)
    expect(between.length, `frames between: ${shots.map((s) => Math.round(s.luma)).join(' ')}`).toBeGreaterThanOrEqual(6)
    expect(between[between.length - 1]!.t - between[0]!.t).toBeGreaterThanOrEqual(150)
    for (let i = 1; i < between.length; i++) expect(between[i]!.luma).toBeLessThanOrEqual(between[i - 1]!.luma + 1)

    // Auto paints the system's scheme by name for the fade, and gives the
    // page back to the media query once the native theme follows the system.
    const system = await ws.app.evaluate(({ systemPreferences }) =>
      process.platform === 'darwin' && systemPreferences.getUserDefault('AppleInterfaceStyle', 'string') === 'Dark' ? 'dark' : 'light',
    )
    const autoFrames = await sampleFrames(page)
    await page.getByRole('radio', { name: 'Auto' }).click()
    await settled(ws, 'system')
    const auto = await autoFrames()
    const during = auto.filter((f) => f.rootFade !== null)
    if (system !== 'dark') expect(during.length).toBeGreaterThan(0)
    for (const f of during) expect(f.theme).toBe(system)
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', /./)
  } finally {
    await ws.close()
  }
})
