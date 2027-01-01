import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

// pdf.js (Mozilla, Apache-2.0), for a PDF's figure (MD1,
// docs/plans/media-figures.md): its first page drawn on a canvas; and for
// the viewer (MD2), its pages and its thumbnails. Loaded once per file
// while the app runs; the bytes come over `aleph-asset:`. Only `pdf-load.ts`
// imports this module, on demand (#2317): a static import of it, or of
// pdfjs-dist, fails the build (scripts/app-page-script.ts).

// The viewer's parts (`PdfViewer`). The library's import above runs first:
// its component viewer reads the library from the global the library sets as
// it is evaluated.
export { AnnotationMode } from 'pdfjs-dist'
export { EventBus, PDFFindController, PDFLinkService, PDFViewer } from 'pdfjs-dist/web/pdf_viewer.mjs'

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
