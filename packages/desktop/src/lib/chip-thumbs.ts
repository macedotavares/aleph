// A PDF chip's thumbnail: its first page, drawn small once per file while
// the app runs (TASKS.md, Outliner, your answers of 2026-10-18), as an image
// chip shows its image. A chip is HTML an editor holds, drawn from its text
// alone (`fileChipHtml`), so the picture comes after it: a chip drawn
// before shows the PDF's mark, and the picture goes onto every chip of the
// file on the page as it arrives. pdf.js draws from the file's bytes, so
// the canvas can be read back as an image. pdf.js loads with the first
// PDF chip (`pdf-load.ts`), not with every text that draws a link.

import { loadPdfJs } from './pdf-load.js'

/** The thumbnail's side in device pixels: the 14px square at three times. */
const SIDE = 42

const made = new Map<string, string | null>()
const making = new Set<string>()

/** The first page of the PDF at `url`, as an image for `.file-chip-thumb`; null while it is drawn, or when it can't be. */
export function pdfChipThumb(path: string, url: string): string | null {
  const done = made.get(path)
  if (done !== undefined) return done
  if (!making.has(path)) {
    making.add(path)
    void draw(url).then((image) => {
      making.delete(path)
      made.set(path, image)
      if (image === null) return
      for (const el of document.querySelectorAll<HTMLElement>(`.file-chip-thumb[data-thumb-for="${CSS.escape(path)}"]`)) {
        el.style.backgroundImage = `url("${image}")`
      }
    })
  }
  return null
}

/** The top of the first page, as wide as the square, read as a PNG. */
async function draw(url: string): Promise<string | null> {
  try {
    const { loadPdf } = await loadPdfJs()
    const page = await (await loadPdf(url)).getPage(1)
    const base = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: SIDE / base.width })
    const canvas = document.createElement('canvas')
    canvas.width = SIDE
    canvas.height = Math.max(1, Math.ceil(viewport.height))
    await page.render({ canvas, viewport }).promise
    const square = document.createElement('canvas')
    square.width = SIDE
    square.height = SIDE
    const ctx = square.getContext('2d')
    if (ctx === null) return null
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, SIDE, SIDE)
    ctx.drawImage(canvas, 0, 0)
    return square.toDataURL('image/png')
  } catch {
    // why: a picture that can't be cut gives no thumbnail.
    return null
  }
}
