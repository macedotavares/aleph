// pdf.js when a PDF is drawn (#2317): `pdf.ts` and the library behind it are
// no part of the window's startup script, so a launch never reads them in a
// workspace with no PDF. A PDF's figure, its chip's thumbnail and its
// clipping's mark each load them as they are drawn, so the press that opens
// the viewer usually finds them in hand.

type PdfJs = typeof import('./pdf.js')

let loading: Promise<PdfJs> | null = null
let held: PdfJs | null = null

/** pdf.js, read on the first call; each later call has it. */
export function loadPdfJs(): Promise<PdfJs> {
  loading ??= import('./pdf.js').then(
    (module) => {
      held = module
      return module
    },
    (e: unknown) => {
      // A failure is not kept: the next call asks again.
      loading = null
      throw e
    },
  )
  return loading
}

/** pdf.js, once read; null before. */
export function heldPdfJs(): PdfJs | null {
  return held
}

const ratios = new Map<string, number>()

/** The first page's width over its height, for the figure's frame before it draws. */
export async function firstPageRatio(url: string): Promise<number> {
  const { loadPdf } = await loadPdfJs()
  const page = await (await loadPdf(url)).getPage(1)
  const { width, height } = page.getViewport({ scale: 1 })
  ratios.set(url, width / height)
  return width / height
}

/** The ratio `firstPageRatio` found, read as the figure renders; A4's until then. */
export function knownPageRatio(url: string): number {
  return ratios.get(url) ?? 210 / 297
}

/** Draws page `number` into `canvas`, `cssWidth` wide (the figure, MD1, and the viewer's thumbnails, MD2). */
export async function drawPage(url: string, number: number, canvas: HTMLCanvasElement, cssWidth: number): Promise<void> {
  await (await loadPdfJs()).drawPage(url, number, canvas, cssWidth)
}
