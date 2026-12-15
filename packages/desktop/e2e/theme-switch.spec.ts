// The theme switch is one cross-fade of the whole window (design-system
// D116; the Inbox of 2026-11-13, with a recording: the sidebar's material
// changed first, the page 270 to 420 ms later in one frame, and the chips
// and buttons eased to their colours after it; then, with the next build's,
// the traffic lights changing after the fade, and a call for a longer
// crossfade, 300 ms or more). At once, over 400 ms on an even curve, every
// part together: the root pictured before and after, no element running a
// transition of its own meanwhile, and the native theme (the traffic
// lights, the sidebar's material) told as the fade starts, the material
// covered in both pictures.

import { test, expect, type Page } from '@playwright/test'
import { launchWith, ONE_PROPERTY_ONE_TAG, type Workspace } from './workspace.js'
import { present } from '@aleph/shared'

interface Frame {
  t: number
  theme: string | null
  switching: boolean
  cover: boolean
  transitions: number
  rootFade: number | null
  coverOpacity: number
}

/** Each animation frame's state of the switch, until `stop` is called. */
async function sampleFrames(page: Page): Promise<() => Promise<Frame[]>> {
  await page.evaluate(() => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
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
        // The sidebar's veil and its cover ease live, beneath the pictures.
        transitions: animations.filter(
          (a) => a instanceof CSSTransition && !((a.effect as KeyframeEffect | null)?.target as Element | null)?.classList.contains('sidebar-backdrop'),
        ).length,
        rootFade: fade === undefined ? null : Number(inPage(fade.effect).getComputedTiming().duration),
        coverOpacity: Number(getComputedStyle(inPage(document.querySelector('.sidebar-backdrop')), '::after').opacity),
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
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const g = globalThis as unknown as { __native: Array<{ t: number; source: string }>; __nativeTimer: ReturnType<typeof setInterval> }
    clearInterval(g.__nativeTimer)
    g.__native = [{ t: performance.timeOrigin + performance.now(), source: nativeTheme.themeSource }]
    g.__nativeTimer = setInterval(() => {
      const last = inPage(g.__native[g.__native.length - 1])
      if (nativeTheme.themeSource !== last.source) g.__native.push({ t: performance.timeOrigin + performance.now(), source: nativeTheme.themeSource })
    }, 2)
  })
  return () => ws.app.evaluate(() => (globalThis as unknown as { __native: Array<{ t: number; source: string }> }).__native)
}

/**
 * The frames the window paints, each as the mean brightness of its right
 * half (the page, clear of the sidebar), and the spread of brightness in
 * the sidebar's top items (its text over its veil).
 */
async function paintedFrames(page: Page): Promise<() => Promise<Array<{ t: number; luma: number; sideSpread: number }>>> {
  const cdp = await page.context().newCDPSession(page)
  const shots: Array<{ t: number; data: string }> = []
  cdp.on('Page.screencastFrame', (f) => {
    shots.push({ t: (f.metadata.timestamp ?? 0) * 1000, data: f.data })
    void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId })
  })
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1, maxWidth: 400, maxHeight: 400 })
  return async () => {
    await cdp.send('Page.stopScreencast')
    await cdp.detach()
    const lumas = await page.evaluate(async (frames) => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const out: Array<{ luma: number; sideSpread: number }> = []
      const luma = (d: Uint8ClampedArray, i: number) => 0.2126 * inPage(d[i]) + 0.7152 * inPage(d[i + 1]) + 0.0722 * inPage(d[i + 2])
      for (const b64 of frames) {
        const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
        const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
        const g = inPage(canvas.getContext('2d'))
        g.drawImage(bitmap, 0, 0)
        const x0 = Math.floor(bitmap.width / 2)
        const d = g.getImageData(x0, 0, bitmap.width - x0, bitmap.height).data
        let sum = 0
        for (let i = 0; i < d.length; i += 4) sum += luma(d, i)
        const side = g.getImageData(0, Math.floor(bitmap.height * 0.08), Math.floor(bitmap.width * 0.14), Math.floor(bitmap.height * 0.2)).data
        let m = 0
        for (let i = 0; i < side.length; i += 4) m += luma(side, i)
        m /= side.length / 4
        let v = 0
        for (let i = 0; i < side.length; i += 4) v += (luma(side, i) - m) ** 2
        out.push({ luma: sum / (d.length / 4), sideSpread: Math.sqrt(v / (side.length / 4)) })
      }
      return out
    }, shots.map((s) => s.data))
    return shots.map((s, i) => ({ t: s.t, ...present(lumas[i]) }))
  }
}

/** The switch has ended: the native theme set, the classes gone. */
async function settled(ws: Workspace, source: string): Promise<void> {
  await expect.poll(() => ws.app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe(source)
  await expect
    .poll(() => ws.page.evaluate(() => ['theme-switching', 'theme-cover'].some((c) => document.documentElement.classList.contains(c))))
    .toBe(false)
}

test('a theme switch fades the whole window at once over slow, and the native theme follows under its cover', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Appearance' }).click()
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

    // The root is pictured and fades over `--motion-theme`, 400 ms.
    const fading = seen.filter((f) => f.rootFade !== null)
    expect(fading.length, 'frames of the root fade').toBeGreaterThan(5)
    expect(present(fading[0]).rootFade).toBeGreaterThanOrEqual(300)
    // It starts at once: within a few frames of the click.
    expect(present(fading[0]).t - clickAt).toBeLessThan(150)
    // Nothing runs a transition of its own while it does.
    expect(seen.filter((f) => f.switching).map((f) => f.transitions)).toEqual(seen.filter((f) => f.switching).map(() => 0))
    // The system is told at the fade's midpoint, the traffic lights changing
    // while the rest of the window does, under the cover over the sidebar's
    // material, which rises to full from a third of the fade to two thirds
    // (a native material sits behind it on macOS).
    const toDark = present(changes.find((c) => c.source === 'dark'))
    const start = present(fading[0]).t
    if (process.platform === 'darwin') {
      expect(toDark.t - start).toBeGreaterThan(400 * 0.35 - 20)
      expect(toDark.t - start).toBeLessThan(400 * 0.65)
      // The cover rises and falls through the frames between, full at the
      // midpoint, and is gone after.
      const covers = fading.map((f) => f.coverOpacity)
      expect(Math.max(...covers), covers.join(' ')).toBeGreaterThan(0.99)
      expect(covers.filter((o) => o > 0.05 && o < 0.95).length, covers.join(' ')).toBeGreaterThanOrEqual(4)
      const cover = await page.evaluate(() => { const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }; return getComputedStyle(inPage(document.querySelector('.sidebar-backdrop')), '::after').opacity })
      expect(cover, 'the cover gone after the switch').toBe('0')
    }
    // The veil and its cover draw beneath the window's pictures: the
    // sidebar's text shows from the fade's first frames, where a veil drawn
    // over it would leave the strip flat. (Midway the old dark text and the
    // new light one meet the veil's grey, as the whole page's do.)
    const spreads = shots.map((x) => Math.round(x.sideSpread)).join(' ')
    const early = shots.filter((x) => x.t >= start && x.t < start + 80)
    expect(early.length, spreads).toBeGreaterThan(0)
    for (const x of early) expect(x.sideSpread, spreads).toBeGreaterThan(present(shots[0]).sideSpread * 0.7)

    // The pixels: from light to dark through the frames between, each a
    // step further, over at least 200 ms. Before, one frame went all the way.
    const first = present(shots[0]).luma
    const last = present(shots[shots.length - 1]).luma
    expect(first - last, 'light to dark').toBeGreaterThan(100)
    const between = shots.filter((s) => s.luma < first - 4 && s.luma > last + 4)
    const lumas = shots.map((s) => Math.round(s.luma)).join(' ')
    expect(between.length, `frames between: ${lumas}`).toBeGreaterThanOrEqual(8)
    expect(present(between[between.length - 1]).t - present(between[0]).t, lumas).toBeGreaterThanOrEqual(250)
    for (let i = 1; i < between.length; i++) expect(present(between[i]).luma).toBeLessThanOrEqual(present(between[i - 1]).luma + 1)
    // An even curve: no frame takes a quarter of the change (on ease-out the
    // first frame took 60%, which read as a snap).
    for (let i = 1; i < shots.length; i++) expect(present(shots[i - 1]).luma - present(shots[i]).luma, lumas).toBeLessThan((first - last) / 4)

    // Auto paints the system's scheme by name for the fade, and gives the
    // page back to the media query once the native theme follows the system.
    const system = await ws.app.evaluate(({ systemPreferences }) =>
      process.platform === 'darwin' && systemPreferences.getUserDefault('AppleInterfaceStyle', 'string') === 'Dark' ? 'dark' : 'light',
    )
    // Auto starts from the appearance opposite the system's, so it fades
    // whichever appearance the computer is in: the case ran Dark above, and a
    // dark system goes through Light first.
    if (system === 'dark') {
      await page.getByRole('radio', { name: 'Light' }).click()
      await settled(ws, 'light')
      await page.waitForTimeout(300)
    }
    const autoFrames = await sampleFrames(page)
    await page.getByRole('radio', { name: 'Auto' }).click()
    await settled(ws, 'system')
    const auto = await autoFrames()
    const during = auto.filter((f) => f.rootFade !== null)
    expect(during.length, 'frames of the fade to Auto').toBeGreaterThan(0)
    for (const f of during) expect(f.theme).toBe(system)
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', /./)
  } finally {
    await ws.close()
  }
})
