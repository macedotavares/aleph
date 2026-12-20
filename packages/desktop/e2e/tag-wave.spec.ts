// The tag wave (design-system D41): adding a tag sweeps a band of the tag's
// colour over the row's text once, left to right, and a wrapped block takes
// it as one block. Read through a MutationObserver installed before the add,
// since the wave only lasts well under a second.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'
import { lineEndKey } from './line-keys.js'
import { present } from '@aleph/shared'
import { madeAt } from '../test-support/org-headings.js'

const STAMP = '[2026-10-04 Sun 10:00]'
const { drawer } = madeAt(STAMP, STAMP)
const LONG =
  'A long note about the trip to the north in May: the train from Lisbon, two nights in Porto, ' +
  'a day on the Douro, and back through Coimbra to see the old university and the library'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Plans for May
${drawer('aa000000-0000-4000-a000-000000000a01')}*** ${LONG}
${drawer('aa000000-0000-4000-a000-000000000a02')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** trip
${drawer('aa000000-0000-4000-a000-000000000a10', ':COLOR: green\n')}`

const editorOf = (page: Page, text: string) =>
  page.locator('.block-editor-input', { hasText: new RegExp(`^${text}`) }).first()

async function caretAtEnd(page: Page, text: string) {
  await editorOf(page, text).click()
  await page.evaluate(() => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const el = document.activeElement as HTMLElement
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    const sel = inPage(window.getSelection())
    sel.removeAllRanges()
    sel.addRange(range)
  })
}

/** Records every wave that starts from now on: the element's text, the
 *  tint, the gradient's width, the text box's width and the line count. */
async function watchWaves(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { waves: unknown[] }
    w.waves = []
    new MutationObserver((records) => {
      for (const r of records) {
        const el = r.target as HTMLElement
        if (r.attributeName !== 'data-tag-wave' || !el.hasAttribute('data-tag-wave')) continue
        const range = document.createRange()
        range.selectNodeContents(el)
        const style = getComputedStyle(el)
        w.waves.push({
          text: el.textContent.slice(0, 20),
          tint: el.style.getPropertyValue('--wave-tint'),
          gradientWidth: parseFloat(el.style.getPropertyValue('--wave-width')),
          textWidth: range.getBoundingClientRect().width,
          lines: range.getClientRects().length,
          clip: style.backgroundClip,
        })
      }
    }).observe(document.body, { attributes: true, subtree: true, attributeFilter: ['data-tag-wave'] })
  })
}

interface Wave { text: string; tint: string; gradientWidth: number; textWidth: number; lines: number; clip: string }
const waves = (page: Page) =>
  page.evaluate(() => (window as unknown as { waves: Wave[] }).waves)

test('adding a tag sweeps its colour over the text once, a wrapped block as one', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await watchWaves(page)

    // An existing tag, with its colour: the wave runs in it, and ends.
    await caretAtEnd(page, 'Plans for May')
    await page.keyboard.type(' #tri')
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('trip')
    await page.keyboard.press('Enter')
    await expect.poll(() => waves(page)).toHaveLength(1)
    const [first] = await waves(page)
    expect(first).toMatchObject({ text: 'Plans for May', tint: 'var(--tag-green)', clip: 'text' })
    expect(present(first).gradientWidth).toBeCloseTo(present(first).textWidth * 3, 0)
    await expect(editorOf(page, 'Plans for May')).not.toHaveAttribute('data-tag-wave', /.*/, { timeout: 2000 })

    // A tag this add creates: the wave waits for its colour, so it never
    // sweeps in the accent when a colour is coming.
    await caretAtEnd(page, 'Plans for May')
    await page.keyboard.type(' #fresh')
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('fresh')
    await page.keyboard.press('Enter')
    await expect.poll(() => waves(page)).toHaveLength(2)
    expect(present((await waves(page))[1]).tint).toMatch(/^var\(--tag-[a-z]+\)$/)

    // A block that wraps: one gradient across the whole text box, so every
    // line takes the band at the same moment.
    await caretAtEnd(page, 'A long note')
    await page.keyboard.type(' #tri')
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('trip')
    await page.keyboard.press('Enter')
    await expect.poll(() => waves(page)).toHaveLength(3)
    const long = present((await waves(page))[2])
    expect(long.lines).toBeGreaterThan(1)
    expect(long.gradientWidth).toBeCloseTo(long.textWidth * 3, 0)
  } finally {
    await ws.close()
  }
})

const LONGER = Array.from({ length: 6 }, () => LONG).join('. ')
const WRAPPED = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** ${LONGER}
${drawer('aa000000-0000-4000-a000-000000000a03')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** trip
${drawer('aa000000-0000-4000-a000-000000000a10', ':COLOR: green\n')}`

/**
 * Each full line of `el`'s text, frozen mid-wave: its ink's right edge, and
 * where the band stands on it, the middle of its glyph pixels nearer the
 * tag's colour than the ink. Read from the screenshot's pixels.
 */
async function bandByLine(page: Page, el: ReturnType<typeof editorOf>) {
  const lines = await el.evaluate((root) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const range = document.createRange()
    range.selectNodeContents(root)
    // A line's rects joined: the space a line ends on has a rect of its own.
    const byTop = new Map<number, { left: number; right: number; top: number; height: number }>()
    for (const r of range.getClientRects()) {
      if (r.width === 0) continue
      const line = byTop.get(Math.round(r.top))
      byTop.set(Math.round(r.top), {
        left: Math.min(line?.left ?? r.left, r.left),
        right: Math.max(line?.right ?? r.right, r.right),
        top: r.top,
        height: Math.max(line?.height ?? 0, r.height),
      })
    }
    // A colour as sRGB bytes, whatever space the style writes it in.
    const bytes = (css: string) => {
      const g = inPage(new OffscreenCanvas(1, 1).getContext('2d'))
      g.fillStyle = css
      g.fillRect(0, 0, 1, 1)
      return [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)]
    }
    const probe = document.createElement('span')
    probe.style.color = 'var(--tag-green)'
    root.appendChild(probe)
    const tint = bytes(getComputedStyle(probe).color)
    probe.remove()
    const rects = [...byTop.values()].sort((a, b) => a.top - b.top)
    return {
      rects: rects.slice(0, -1).map((r) => ({ x: r.left, y: r.top, width: r.right - r.left, height: r.height })),
      tint,
      ink: bytes(root.style.getPropertyValue('--wave-ink')),
    }
  })
  const out: Array<{ inkRight: number | null; band: number | null }> = []
  for (const r of lines.rects) {
    const clip = { x: Math.floor(r.x), y: Math.floor(r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) }
    const png = await page.screenshot({ clip, scale: 'device', animations: 'allow', caret: 'hide' })
    out.push(
      await page.evaluate(
        async ({ b64, clip, tint: t, ink: k }) => {
          const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
          const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
          const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
          const g = inPage(canvas.getContext('2d'))
          g.drawImage(bitmap, 0, 0)
          const d = g.getImageData(0, 0, bitmap.width, bitmap.height).data
          const scale = bitmap.width / clip.width
          const bg = [inPage(d[0]), inPage(d[1]), inPage(d[2])]
          const dist = (i: number, c: number[]) => Math.abs(inPage(d[i]) - inPage(c[0])) + Math.abs(inPage(d[i + 1]) - inPage(c[1])) + Math.abs(inPage(d[i + 2]) - inPage(c[2]))
          // A glyph's pixel is the background blended with one colour: how
          // far the pixel lies off the blend line toward `c`, and how much of
          // `c` it holds. A grey edge of a dark letter fits the ink's line,
          // though its distance to a green may be the shorter.
          const fit = (i: number, c: number[]) => {
            const v = [0, 1, 2].map((j) => inPage(c[j]) - inPage(bg[j]))
            const w = [0, 1, 2].map((j) => inPage(d[i + j]) - inPage(bg[j]))
            const a = (inPage(w[0]) * inPage(v[0]) + inPage(w[1]) * inPage(v[1]) + inPage(w[2]) * inPage(v[2])) / (inPage(v[0]) ** 2 + inPage(v[1]) ** 2 + inPage(v[2]) ** 2)
            return { off: [0, 1, 2].reduce((s, j) => s + (inPage(w[j]) - a * inPage(v[j])) ** 2, 0), share: a }
          }
          let right = -1
          let sum = 0
          let n = 0
          for (let y = 0; y < bitmap.height; y++) {
            for (let x = 0; x < bitmap.width; x++) {
              const i = (y * bitmap.width + x) * 4
              if (dist(i, bg) <= 120) continue
              right = Math.max(right, x + 1)
              const [tinted, inked] = [fit(i, t), fit(i, k)]
              if (tinted.share > 0.6 && tinted.off < inked.off) {
                sum += x
                n++
              }
            }
          }
          return { inkRight: right < 0 ? null : clip.x + right / scale, band: n === 0 ? null : clip.x + sum / n / scale }
        },
        { b64: png.toString('base64'), clip, tint: lines.tint, ink: lines.ink },
      ),
    )
  }
  return { lines: lines.rects, out }
}

/**
 * Tags the row that starts with `start`, freezes its wave at the middle of
 * the sweep, where the band crosses the text's middle, and holds every full
 * line to it: ink to the line's end, the band in one column. The sweep's
 * length, for the caller.
 */
async function tagAndHoldColumn(page: Page, start: string): Promise<number> {
  await caretAtEnd(page, start)
  await page.keyboard.type(' #tri')
  await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('trip')
  await page.keyboard.press('Enter')
  const editor = editorOf(page, start)
  await expect(editor).toHaveAttribute('data-tag-wave', '')
  // Its tags follow its last word: the text is an inline run.
  expect(await editor.evaluate((el) => getComputedStyle(el).display)).toBe('inline')
  const duration = await editor.evaluate((el) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const wave = inPage(el.getAnimations().find((a) => 'backgroundPosition' in ((a.effect as KeyframeEffect).getKeyframes()[0] ?? {})))
    wave.pause()
    const total = Number(inPage(wave.effect).getTiming().duration)
    wave.currentTime = total / 2
    return total
  })
  const { lines, out } = await bandByLine(page, editor)
  expect(lines.length).toBeGreaterThanOrEqual(3)
  const middle = present(lines[0]).x + present(lines[0]).width / 2
  for (const [i, line] of out.entries()) {
    // Ink to the line's end: a line past the gradient's reach drew none.
    expect(line.inkRight, `line ${i + 1}'s ink`).not.toBeNull()
    expect(present(line.inkRight), `line ${i + 1}'s ink`).toBeGreaterThan(present(lines[i]).x + present(lines[i]).width - 12)
    // The band on every line, in one column at the text's middle.
    expect(line.band, `line ${i + 1}'s band`).not.toBeNull()
    expect(Math.abs(present(line.band) - middle), `line ${i + 1}'s band`).toBeLessThan(present(lines[0]).width * 0.08)
  }
  return duration
}

test('a wrapped row takes the wave as one column: every line keeps its ink, the band at one place on each', async () => {
  const ws = await launchWith(WRAPPED)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const duration = await tagAndHoldColumn(page, 'A long note')
    // Unhurried: 1.2 s on the shortest row, up to 2 s across a wide one.
    expect(duration).toBeGreaterThanOrEqual(1200)
  } finally {
    await ws.close()
  }
})

const UNKNOWN = Array.from({ length: 8 }, () => 'Zorblet quaxim vrennad plotharin skeevo mirtangle').join(' ')
const MISSPELT = WRAPPED.replace(LONGER, UNKNOWN)

/** The spell checker's dots under `el`'s text: its red pixels, the ink and the ground being grey. */
async function spellingDots(page: Page, el: ReturnType<typeof editorOf>): Promise<number> {
  const b = present(await el.boundingBox())
  const clip = { x: Math.floor(b.x), y: Math.floor(b.y), width: Math.ceil(b.width), height: Math.ceil(b.height) + 4 }
  const png = await page.screenshot({ clip, scale: 'device', caret: 'hide' })
  return page.evaluate(async (b64) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const g = inPage(new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d'))
    g.drawImage(bitmap, 0, 0)
    const d = g.getImageData(0, 0, bitmap.width, bitmap.height).data
    let red = 0
    for (let i = 0; i < d.length; i += 4) if (inPage(d[i]) - inPage(d[i + 1]) > 80) red++
    return red
  }, png.toString('base64'))
}

test('a word the spell checker marks takes the band as the words around it do', async () => {
  const ws = await launchWith(MISSPELT)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page.keyboard.press('ControlOrMeta+,')
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Appearance' }).click()
    await page.getByRole('switch', { name: 'Spellcheck' }).click()
    await page.keyboard.press('Escape')
    // Every word made up, so every word marked: the checker reads a row once it's focused.
    const editor = editorOf(page, 'Zorblet')
    await caretAtEnd(page, 'Zorblet')
    // Chromium checks a focused row when the caret lands in it and again at the next caret move or edit.
    // A first check can come before the macOS checker is ready, so each try moves the caret and reads again.
    await expect.poll(async () => {
      await page.keyboard.press('ArrowLeft')
      await page.keyboard.press(lineEndKey)
      return spellingDots(page, editor)
    }, { timeout: 10000 }).toBeGreaterThan(200)
    await tagAndHoldColumn(page, 'Zorblet')
  } finally {
    await ws.close()
  }
})
