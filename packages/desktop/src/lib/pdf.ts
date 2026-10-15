import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

// pdf.js (Mozilla, Apache-2.0), for a PDF's figure (MD1,
// docs/plans/media-figures.md): its first page drawn on a canvas; and for
// the viewer's thumbnails (MD2), any page drawn small. Loaded once per file
// while the app runs; the bytes come over `aleph-asset:`.

GlobalWorkerOptions.workerSrc = workerUrl

const documents = new Map<string, Promise<PDFDocumentProxy>>()

export function loadPdf(url: string): Promise<PDFDocumentProxy> {
  let doc = documents.get(url)
  if (doc === undefined) {
    doc = getDocument({ url }).promise
    // A failure is not kept: the next figure asks again.
    doc.catch(() => documents.delete(url))
    documents.set(url, doc)
  }
  return doc
}

const ratios = new Map<string, number>()

/** The first page's width over its height, for the figure's frame before it draws. */
export async function firstPageRatio(url: string): Promise<number> {
  const page = await (await loadPdf(url)).getPage(1)
  const { width, height } = page.getViewport({ scale: 1 })
  ratios.set(url, width / height)
  return width / height
}

/** The ratio `firstPageRatio` found, read as the figure renders; A4's until then. */
export function knownPageRatio(url: string): number {
  return ratios.get(url) ?? 210 / 297
}

/** Draws page `number` into `canvas`, `cssWidth` wide, sharp at the screen's pixel ratio. */
export async function drawPage(url: string, number: number, canvas: HTMLCanvasElement, cssWidth: number): Promise<void> {
  const page = await (await loadPdf(url)).getPage(number)
  const base = page.getViewport({ scale: 1 })
  const ratio = window.devicePixelRatio || 1
  const viewport = page.getViewport({ scale: (cssWidth / base.width) * ratio })
  canvas.width = Math.floor(viewport.width)
  canvas.height = Math.floor(viewport.height)
  canvas.style.width = `${cssWidth}px`
  canvas.style.height = `${Math.floor(viewport.height / ratio)}px`
  await page.render({ canvas, viewport }).promise
}

/** Draws the first page into `canvas`, `cssWidth` wide (the figure, MD1). */
export function drawFirstPage(url: string, canvas: HTMLCanvasElement, cssWidth: number): Promise<void> {
  return drawPage(url, 1, canvas, cssWidth)
}
