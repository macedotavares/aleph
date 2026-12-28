// The caret's line, read in every painted frame: how the typewriter scroll's
// cases (writing-mode.spec.ts, writing-mode-glide.spec.ts) see that it glides
// to its height, and under reduced motion never leaves it.

import { expect } from '@playwright/test'
import type { Page } from 'playwright'

/** The window's page, the side pane's left out. */
export const PAGE = '.app-main:not(.app-main--side)'

/** One painted frame: where the caret's line stood, and where it ought to. */
export interface LineFrame {
  /** The caret line's middle, in client pixels; null with no caret in the page. */
  mid: number | null
  /** 45% of the window's height. */
  at: number
  scroll: number
  /** When it was read, in ms. */
  t: number
  /** Which line the caret was on: its text and its top in it, so two frames on the same line can be told from a move to another. */
  line: string | null
}

declare global {
  interface Window {
    /** The frames `startLineFrames` has read so far. */
    lineFrames?: LineFrame[]
    stopLineFrames?: () => void
  }
}

/**
 * Starts reading every painted frame: a 1 px probe changes width on every
 * animation frame, and a ResizeObserver made last reads the caret's line once
 * the frame's layout is done, just before it paints. The app's own observers
 * move the page in that same step, in rounds, so each round's read changes the
 * next probe's width, and the last read stands for the frame. The probes sit
 * deeper than anything in the page: a round reports only what is deeper than
 * the last round's shallowest, so a probe at the top of the document let the
 * page's own column answer in a frame where, unwatched, it answers a frame late
 * (backlog #2021). The line is read as the app reads it: the character after
 * the caret, else the one before, else the empty row's own box.
 */
export async function startLineFrames(page: Page): Promise<void> {
  await page.evaluate((selector) => {
    const frames: LineFrame[] = []
    const side = (node: Node, offset: number, after: boolean): DOMRect | null => {
      const r = document.createRange()
      if (node.nodeType === Node.TEXT_NODE) {
        const length = (node as Text).length
        if (after ? offset >= length : offset <= 0) return null
        r.setStart(node, after ? offset : offset - 1)
        r.setEnd(node, after ? offset + 1 : offset)
      } else {
        const child = node.childNodes[after ? offset : offset - 1]
        if (child === undefined) return null
        r.selectNode(child)
      }
      const rects = [...r.getClientRects()].filter((b) => b.height > 0)
      return (after ? rects[0] : rects[rects.length - 1]) ?? null
    }
    // Each text the caret goes into gets a number, the order it was first seen in.
    const texts = new WeakMap<Element, number>()
    let seen = 0
    const read = (): LineFrame => {
      const main = document.querySelector<HTMLElement>(selector)
      const el = document.activeElement
      const sel = window.getSelection()
      const at = window.innerHeight * 0.45
      const scroll = main?.scrollTop ?? 0
      const t = performance.now()
      if (!(el instanceof HTMLElement) || !el.isContentEditable || main === null || !main.contains(el) || !sel?.focusNode || !el.contains(sel.focusNode))
        return { mid: null, at, scroll, t, line: null }
      const own = el.getBoundingClientRect()
      const box = side(sel.focusNode, sel.focusOffset, true) ?? side(sel.focusNode, sel.focusOffset, false) ?? own
      const id = texts.get(el) ?? seen++
      texts.set(el, id)
      return { mid: box.top + box.height / 2, at, scroll, t, line: `${id}:${Math.round(box.top - own.top)}` }
    }
    let going = true
    const box = document.createElement('div')
    box.style.cssText = 'position:fixed;left:-50px;top:0;width:10px;height:10px;pointer-events:none;contain:strict'
    let deep = box
    for (let i = 0; i < 100; i++) deep = deep.appendChild(document.createElement('div'))
    const ROUNDS = 4
    const probes = Array.from({ length: ROUNDS }, () => {
      deep = deep.appendChild(document.createElement('div'))
      deep.style.cssText = 'width:1px;height:1px'
      return deep
    })
    document.body.appendChild(box)
    const flip = (probe: HTMLElement | undefined) => {
      if (probe !== undefined) probe.style.width = probe.style.width === '1px' ? '2px' : '1px'
    }
    const ro = new ResizeObserver((entries) => {
      if (!going) return
      const round = Math.max(...entries.map((e) => probes.findIndex((probe) => probe === e.target)))
      if (entries.some((e) => e.target === probes[0])) frames.push(read())
      else frames[frames.length - 1] = read()
      flip(probes[round + 1])
    })
    for (const probe of probes) ro.observe(probe)
    const tick = () => {
      if (!going) return
      flip(probes[0])
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    window.lineFrames = frames
    window.stopLineFrames = () => {
      going = false
      ro.disconnect()
      box.remove()
    }
  }, PAGE)
}

/** The frames read since `startLineFrames`, the reading stopped. */
export async function stopLineFrames(page: Page): Promise<LineFrame[]> {
  return page.evaluate(() => {
    window.stopLineFrames?.()
    return window.lineFrames ?? []
  })
}

/** How far the caret's line stood from its height in the frames that had one, at most, and how many frames had one. */
export function worst(frames: LineFrame[]): { off: number; frames: number } {
  const lined = frames.filter((f) => f.mid !== null)
  return { off: Math.max(0, ...lined.map((f) => Math.abs((f.mid ?? 0) - f.at))), frames: lined.length }
}

/** How the line glided: its furthest from its height, the frames it stood over 1 px off, its fastest on screen in px a ms while the caret stayed on it, how far it stood in the last frame, and the frames that had one. */
export interface Glide {
  off: number
  away: number
  speed: number
  last: number
  frames: number
}

export function glideOf(frames: LineFrame[]): Glide {
  const lined = frames.filter((f) => f.mid !== null)
  let speed = 0
  for (let i = 1; i < lined.length; i++) {
    const a = lined[i - 1]
    const b = lined[i]
    if (a === undefined || b?.line !== a.line) continue
    speed = Math.max(speed, Math.abs((b.mid ?? 0) - (a.mid ?? 0)) / Math.max(b.t - a.t, 1))
  }
  const offs = lined.map((f) => Math.abs((f.mid ?? 0) - f.at))
  return { off: Math.max(0, ...offs), away: offs.filter((o) => o > 1).length, speed, last: offs[offs.length - 1] ?? Infinity, frames: lined.length }
}

/**
 * The line glided in `away` frames at least, never faster on screen than
 * 1 px a ms (a row is about 26 px: a jump in one frame is 1.6 px a ms), never
 * further than 3 rows from its height, and stood at it in the last frame.
 */
export function expectGlide(glide: Glide, away: number): void {
  expect(glide.away).toBeGreaterThanOrEqual(away)
  expect(glide.speed).toBeLessThan(1)
  expect(glide.off).toBeLessThan(80)
  expect(glide.last).toBeLessThanOrEqual(1)
}

/** The caret's line now, one frame read. */
export async function lineNow(page: Page): Promise<LineFrame> {
  await startLineFrames(page)
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const frames = await stopLineFrames(page)
  return frames[frames.length - 1] ?? { mid: null, at: 0, scroll: 0, t: 0, line: null }
}

/** How far the caret's line stands from 45% of the window's height, once the page is still. */
export async function offNow(page: Page): Promise<number> {
  const f = await lineNow(page)
  return f.mid === null ? Infinity : Math.abs(f.mid - f.at)
}
