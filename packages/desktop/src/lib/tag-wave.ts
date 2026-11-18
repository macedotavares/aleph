// The tag wave (design-system D41): when a tag lands on a block, a band of
// the tag's colour sweeps once over the characters, left to right. The band
// is a gradient as wide as the text's box, clipped to the glyphs, each line
// taking its own copy (`box-decoration-break: clone`, outliner.css), so a
// block that wraps takes the wave as one column, every line at once.

const reducedMotion =
  typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null

/** The gradient is three text-widths wide; the band sits in its middle
 *  fifth, so it starts clear of the text's left edge and ends clear of its
 *  right one, and the gradient covers the text the whole way. */
const SPAN = 3
const START = -1.7
const END = -0.3

const running = new WeakMap<HTMLElement, Animation>()

function settle(el: HTMLElement): void {
  running.delete(el)
  delete el.dataset['tagWave']
  for (const p of ['--wave-ink', '--wave-tint', '--wave-width']) el.style.removeProperty(p)
}

/** The sweep's length: unhurried on a short row, a little longer across a
 *  wide block, so the band travels at a steady pace. Twice the first
 *  600–1000 ms, at your word of 2026-11-17: a subtle delight, no flash. */
export function tagWaveDuration(width: number): number {
  return Math.round(Math.min(2000, Math.max(1200, 1000 + width * 1.2)))
}

export function playTagWave(el: HTMLElement, tint: string): void {
  if (reducedMotion?.matches === true) return
  const previous = running.get(el)
  if (previous) {
    previous.cancel()
    settle(el)
  }
  const text = document.createRange()
  text.selectNodeContents(el)
  const box = text.getBoundingClientRect()
  if (box.width === 0) return
  const width = box.width
  const left = box.left - el.getBoundingClientRect().left - el.clientLeft
  el.style.setProperty('--wave-ink', getComputedStyle(el).color)
  el.style.setProperty('--wave-tint', tint)
  el.style.setProperty('--wave-width', `${width * SPAN}px`)
  el.dataset['tagWave'] = ''
  const wave = el.animate(
    [
      { backgroundPosition: `${left + START * width}px 0` },
      { backgroundPosition: `${left + END * width}px 0` },
    ],
    // Symmetric, so the band crosses the middle of the text at the middle
    // of the sweep; `--ease-in-out` is front-loaded and spent its second
    // half past the last character.
    { duration: tagWaveDuration(width), easing: 'cubic-bezier(0.45, 0, 0.55, 1)' },
  )
  running.set(el, wave)
  const done = () => {
    if (running.get(el) === wave) settle(el)
  }
  wave.addEventListener('finish', done)
  wave.addEventListener('cancel', done)
}
