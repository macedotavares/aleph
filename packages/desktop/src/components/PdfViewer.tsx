import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnnotationMode, type PDFDocumentProxy } from 'pdfjs-dist'
import { EventBus, PDFFindController, PDFLinkService, PDFViewer as PdfJsViewer } from 'pdfjs-dist/web/pdf_viewer.mjs'
import '../assets/pdfjs/pdf-viewer-vendor.css'
import { formatNoterPage, passageText, type NoterPlace } from '@aleph/shared'
import { effectiveKeys, eventMatches } from '../lib/keymap.js'
import { drawPage, loadPdf } from '../lib/pdf.js'
import { assetUrl } from '../lib/render-links.js'
import { bridgeBump } from '../services/data-version-bridge.js'
import { localDataService } from '../services/local-data-service.js'
import { Icon } from './Icon.js'

// Aleph's PDF viewer (MD2, docs/plans/media-figures.md), in the lightbox's
// place for a PDF: pdf.js's component viewer (the pages drawn as they
// scroll into view, the text layer for selection and search, the
// annotation layer for a PDF's own links) under Aleph's chrome: a toolbar
// with the thumbnails toggle, the find field, the page and the zoom; a rail
// of thumbnails Aleph draws itself; and, on a selection, one button that
// clips the passage as a quote block under the host row. Opened with a
// place and a passage, it scrolls there and washes the passage for a moment.

/** How long the Clip button shows its tick. */
const CLIPPED_MS = 1200
/** How long the passage stays washed after the viewer opened on it. */
const MARK_MS = 1800
/** A thumbnail's width, in the rail. */
const THUMB_WIDTH = 148
/** Pinch steps once this much wheel delta adds up. */
const PINCH_STEP = 24
/** The Clip button's height, and its gap from the selection. */
const CLIP_BUTTON_HEIGHT = 28
const CLIP_BUTTON_GAP = 8

/** Whether the rail shows, remembered while the app runs. */
let railShown = false

/** pdf.js's find states (`FindState`). */
const FIND_NOT_FOUND = 1
const FIND_PENDING = 3

interface Selected {
  text: string
  place: NoterPlace
  /** Where the button pops: the selection's last rectangle's end. */
  x: number
  y: number
}

interface PdfViewerProps {
  path: string
  label: string
  /** The row whose PDF this is: a clipping lands under it. */
  hostId: string
  /** Open there, scrolled to the place; with `passage`, the passage washed. */
  place?: NoterPlace | undefined
  passage?: string | undefined
  /** A passage was clipped under the host: the host's row shows its children. */
  onClipped?: (() => void) | undefined
  onClose: () => void
}

/** Scroll `place` into view: the page, at the height down it, in the page's own units. */
async function scrollTo(viewer: PdfJsViewer, pdf: PDFDocumentProxy, place: NoterPlace): Promise<void> {
  const pageNumber = Math.min(Math.max(1, place.page), pdf.numPages)
  const page = await pdf.getPage(pageNumber)
  const [x0, y0, x1, y1] = page.view as [number, number, number, number]
  const top = y1 - (place.top ?? 0) * (y1 - y0)
  const left = place.left === null ? null : x0 + place.left * (x1 - x0)
  viewer.scrollPageIntoView({ pageNumber, destArray: [null, { name: 'XYZ' }, left, top, null] })
}

/**
 * Wash the passage's spans on a page's text layer for a moment: its first
 * words found in the page's text, case and spacing aside. Not found (the
 * text was edited), nothing is washed.
 */
function markPassage(container: HTMLElement, pageNumber: number, passage: string): void {
  const layer = container.querySelector<HTMLElement>(`.page[data-page-number="${pageNumber}"] .textLayer`)
  if (layer === null) return
  const spans = [...layer.querySelectorAll<HTMLElement>(':scope > span')]
  // The page's text, the spans joined by spaces, folded for the search, each
  // folded character mapped back to the raw text.
  let raw = ''
  const ranges: Array<{ el: HTMLElement; start: number; end: number }> = []
  for (const el of spans) {
    const t = el.textContent ?? ''
    ranges.push({ el, start: raw.length, end: raw.length + t.length })
    raw += `${t} `
  }
  let folded = ''
  const map: number[] = []
  for (let i = 0; i < raw.length; i += 1) {
    const c = raw[i]!
    if (/\s/u.test(c)) {
      if (folded.endsWith(' ') || folded === '') continue
      folded += ' '
    } else {
      folded += c.toLowerCase()
    }
    map.push(i)
  }
  const wanted = passageText(passage).toLowerCase()
  if (wanted === '') return
  let at = -1
  for (const length of [48, 24, 12]) {
    at = folded.indexOf(wanted.slice(0, length))
    if (at !== -1) break
  }
  if (at === -1) return
  const start = map[at]!
  const end = map[Math.min(at + wanted.length, map.length) - 1]! + 1
  const marked = ranges.filter(r => r.start < end && r.end > start).map(r => r.el)
  for (const el of marked) el.classList.add('pdf-clip-mark')
  marked[0]?.scrollIntoView({ block: 'center' })
  setTimeout(() => {
    for (const el of marked) el.classList.remove('pdf-clip-mark')
  }, MARK_MS)
}

/** One thumbnail in the rail, drawn once it scrolls into view. */
function Thumb({ url, page, current, onClick }: { url: string; page: number; current: boolean; onClick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawn = useRef(false)
  useEffect(() => {
    const el = ref.current
    const canvas = canvasRef.current
    if (!el || !canvas) return
    const observer = new IntersectionObserver(entries => {
      if (drawn.current || !entries.some(e => e.isIntersecting)) return
      drawn.current = true
      void drawPage(url, page, canvas, THUMB_WIDTH).catch(() => {})
      observer.disconnect()
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [url, page])
  useEffect(() => {
    if (current) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [current])
  return (
    <button
      ref={ref}
      type="button"
      className={current ? 'pdf-viewer-thumb is-current' : 'pdf-viewer-thumb'}
      aria-label={`Page ${page}`}
      aria-current={current ? 'page' : undefined}
      onClick={onClick}
    >
      <canvas ref={canvasRef} />
      <span>{page}</span>
    </button>
  )
}

export function PdfViewer({ path, label, hostId, place, passage, onClipped, onClose }: PdfViewerProps) {
  const url = assetUrl(path)
  const containerRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<PdfJsViewer | null>(null)
  const busRef = useRef<EventBus | null>(null)
  const docRef = useRef<PDFDocumentProxy | null>(null)
  const findInputRef = useRef<HTMLInputElement>(null)
  // Where to open, read once: the viewer is made anew each time it opens.
  const openAt = useRef<{ place: NoterPlace; passage: string | undefined } | null>(place ? { place, passage } : null)
  const pendingMark = useRef<{ page: number; passage: string } | null>(place && passage ? { page: place.page, passage } : null)
  const [pageCount, setPageCount] = useState(0)
  const [currentPage, setCurrentPage] = useState(place?.page ?? 1)
  const [pageInput, setPageInput] = useState(String(place?.page ?? 1))
  const [scale, setScale] = useState<number | null>(null)
  const [rail, setRail] = useState(railShown)
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<{ current: number; total: number } | null>(null)
  const [findState, setFindState] = useState<number | null>(null)
  const [selected, setSelected] = useState<Selected | null>(null)
  const [clipped, setClipped] = useState(false)
  const pointerDown = useRef(false)
  const backdropPress = useRef(false)
  // Whether the zoom is the fit to the pane's width, which the rail and a
  // resize change; a stepped zoom stays as stepped.
  const fitsWidth = useRef(true)

  // pdf.js's viewer, wired to the pane; the document comes from the figure's load.
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const eventBus = new EventBus()
    const linkService = new PDFLinkService({ eventBus })
    const findController = new PDFFindController({ eventBus, linkService })
    // Annotations drawn on the page, a PDF's own links as a layer over it; no
    // form widgets, whose chrome the vendor sheet leaves out.
    const viewer = new PdfJsViewer({ container, eventBus, linkService, findController, textLayerMode: 1, annotationMode: AnnotationMode.ENABLE })
    linkService.setViewer(viewer)
    viewerRef.current = viewer
    busRef.current = eventBus
    let cancelled = false
    const onPagesInit = () => {
      viewer.currentScaleValue = 'page-width'
      const at = openAt.current
      const pdf = docRef.current
      if (at && pdf) void scrollTo(viewer, pdf, at.place).catch(() => {})
    }
    const onPage = (e: { pageNumber: number }) => {
      setCurrentPage(e.pageNumber)
      setPageInput(String(e.pageNumber))
    }
    const onScale = (e: { scale: number; presetValue?: string | undefined }) => {
      setScale(e.scale)
      fitsWidth.current = e.presetValue === 'page-width'
    }
    const onCount = (e: { matchesCount: { current: number; total: number } }) => setMatches(e.matchesCount)
    const onFindState = (e: { state: number; matchesCount: { current: number; total: number } }) => {
      setFindState(e.state)
      setMatches(e.matchesCount)
    }
    const onTextLayer = (e: { pageNumber: number }) => {
      const mark = pendingMark.current
      if (mark !== null && mark.page === e.pageNumber) {
        pendingMark.current = null
        markPassage(container, mark.page, mark.passage)
      }
    }
    eventBus.on('pagesinit', onPagesInit)
    eventBus.on('pagechanging', onPage)
    eventBus.on('scalechanging', onScale)
    eventBus.on('updatefindmatchescount', onCount)
    eventBus.on('updatefindcontrolstate', onFindState)
    eventBus.on('textlayerrendered', onTextLayer)
    void loadPdf(url)
      .then(pdf => {
        if (cancelled) return
        docRef.current = pdf
        setPageCount(pdf.numPages)
        viewer.setDocument(pdf)
        linkService.setDocument(pdf, null)
      })
      .catch(() => {})
    return () => {
      cancelled = true
      eventBus.off('pagesinit', onPagesInit)
      eventBus.off('pagechanging', onPage)
      eventBus.off('scalechanging', onScale)
      eventBus.off('updatefindmatchescount', onCount)
      eventBus.off('updatefindcontrolstate', onFindState)
      eventBus.off('textlayerrendered', onTextLayer)
      viewer.setDocument(null)
      linkService.setDocument(null)
      viewerRef.current = null
      busRef.current = null
      docRef.current = null
    }
  }, [url])

  // A selection in the pages: the Clip button at its end, once the pointer is up.
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const read = () => {
      if (pointerDown.current) return
      const sel = window.getSelection()
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        setSelected(null)
        return
      }
      const range = sel.getRangeAt(0)
      if (!container.contains(range.commonAncestorContainer)) {
        setSelected(null)
        return
      }
      const text = passageText(sel.toString())
      const rects = range.getClientRects()
      const startEl = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement
      const pageEl = startEl?.closest<HTMLElement>('.page') ?? null
      if (text === '' || rects.length === 0 || pageEl === null) {
        setSelected(null)
        return
      }
      const first = rects[0]!
      const last = rects[rects.length - 1]!
      const box = pageEl.getBoundingClientRect()
      const page = Number(pageEl.dataset['pageNumber'])
      // The button stands under the selection's end, where the pointer
      // let go, and above the selection's top near the pane's bottom; on
      // screen when a dragged selection ends past the pane's edge. The
      // place is the page and the height down it, org-noter's
      // `(page . top)`; the passage's own text finds the spot again.
      const pane = container.getBoundingClientRect()
      const below = last.bottom + CLIP_BUTTON_GAP
      const above = first.top - CLIP_BUTTON_GAP - CLIP_BUTTON_HEIGHT
      setSelected({
        text,
        place: { page, top: (first.top - box.top) / box.height, left: null },
        x: Math.min(Math.max(last.right, pane.left + 96), pane.right - 8),
        y: below + CLIP_BUTTON_HEIGHT <= pane.bottom - 8 ? below : Math.max(above, pane.top + 4),
      })
    }
    const down = () => {
      pointerDown.current = true
    }
    const up = () => {
      pointerDown.current = false
      read()
    }
    document.addEventListener('selectionchange', read)
    container.addEventListener('pointerdown', down)
    window.addEventListener('pointerup', up)
    return () => {
      document.removeEventListener('selectionchange', read)
      container.removeEventListener('pointerdown', down)
      window.removeEventListener('pointerup', up)
    }
  }, [])

  // The fit to the pane's width follows the pane: the rail opening or
  // closing, the window resizing. A stepped zoom is left as it is.
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let width = container.clientWidth
    const observer = new ResizeObserver(() => {
      if (container.clientWidth === width) return
      width = container.clientWidth
      const viewer = viewerRef.current
      if (viewer && fitsWidth.current && viewer.pdfDocument) viewer.currentScaleValue = 'page-width'
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  // Pinch (Ctrl+wheel) steps the zoom; a passive listener could not stop the page's own zoom.
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let acc = 0
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      acc += e.deltaY
      const viewer = viewerRef.current
      if (!viewer) return
      if (acc <= -PINCH_STEP) {
        viewer.increaseScale({ steps: 1 })
        acc = 0
      } else if (acc >= PINCH_STEP) {
        viewer.decreaseScale({ steps: 1 })
        acc = 0
      }
    }
    container.addEventListener('wheel', onWheel, { passive: false })
    return () => container.removeEventListener('wheel', onWheel)
  }, [])

  const dispatchFind = useCallback((type: '' | 'again', findPrevious = false) => {
    busRef.current?.dispatch('find', {
      source: null,
      type,
      query: findInputRef.current?.value ?? '',
      caseSensitive: false,
      entireWord: false,
      highlightAll: true,
      findPrevious,
      matchDiacritics: false,
    })
  }, [])

  const clearFind = useCallback(() => {
    if (findInputRef.current) findInputRef.current.value = ''
    setQuery('')
    setMatches(null)
    setFindState(null)
    busRef.current?.dispatch('findbarclose', { source: null })
  }, [])

  // Keys while it is open, captured at the window as the lightbox's Escape is.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const viewer = viewerRef.current
      const find = findInputRef.current
      const inFind = e.target === find
      if (e.key === 'Escape') {
        e.stopPropagation()
        e.preventDefault()
        // In the find field with text: the field clears and the pages take
        // the keys again; the next Escape closes.
        if (inFind && find !== null && find.value !== '') {
          clearFind()
          containerRef.current?.focus()
          return
        }
        onClose()
        return
      }
      if (eventMatches(effectiveKeys('go.search') ?? 'Mod+F', e)) {
        e.stopPropagation()
        e.preventDefault()
        find?.focus()
        find?.select()
        return
      }
      if ((e.metaKey || e.ctrlKey) && !e.altKey && viewer) {
        if (e.key === '=' || e.key === '+') {
          e.stopPropagation()
          e.preventDefault()
          viewer.increaseScale()
        } else if (e.key === '-') {
          e.stopPropagation()
          e.preventDefault()
          viewer.decreaseScale()
        } else if (e.key === '0') {
          e.stopPropagation()
          e.preventDefault()
          viewer.currentScaleValue = 'page-width'
        }
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose, clearFind])

  const clip = useCallback(async () => {
    if (selected === null) return
    try {
      await localDataService.clipPassage(hostId, selected.text, formatNoterPage(selected.place))
    } catch {
      return
    }
    bridgeBump([`children:${hostId}`, `block:${hostId}`])
    onClipped?.()
    setClipped(true)
    setTimeout(() => setClipped(false), CLIPPED_MS)
  }, [selected, hostId, onClipped])

  const goToPage = (n: number) => {
    const viewer = viewerRef.current
    if (!viewer || !Number.isFinite(n)) return
    viewer.currentPageNumber = Math.min(Math.max(1, Math.round(n)), pageCount || 1)
  }

  const countLabel =
    query === '' || matches === null
      ? ''
      : findState === FIND_NOT_FOUND || (matches.total === 0 && findState !== FIND_PENDING)
        ? 'No matches'
        : matches.total === 0
          ? ''
          : `${matches.current} of ${matches.total}`

  return createPortal(
    <div
      className="attachment-lightbox attachment-lightbox--pdf"
      role="dialog"
      aria-label={label}
      // A click beside the sheet closes; a selection dragged out of the
      // pages ends on the backdrop too, and must not.
      onMouseDown={(e) => {
        backdropPress.current = e.target === e.currentTarget
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && backdropPress.current) onClose()
        backdropPress.current = false
      }}
    >
      <div className="pdf-viewer">
        <div className="pdf-viewer-toolbar">
          <button
            type="button"
            className="btn btn--ghost pdf-viewer-btn"
            aria-pressed={rail}
            title="Thumbnails"
            aria-label="Thumbnails"
            onClick={() => {
              railShown = !rail
              setRail(!rail)
            }}
          >
            <Icon name="document_multiple" size={16} />
          </button>
          <div className="pdf-viewer-find">
            <Icon name="search" size={16} className="pdf-viewer-find-icon" />
            <input
              ref={findInputRef}
              className="input pdf-viewer-find-input"
              type="text"
              placeholder="Find in the PDF"
              aria-label="Find in the PDF"
              spellCheck={false}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                if (e.target.value === '') clearFind()
                else dispatchFind('')
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  dispatchFind('again', e.shiftKey)
                }
              }}
            />
            <span className={countLabel === 'No matches' ? 'pdf-viewer-find-count is-none' : 'pdf-viewer-find-count'} aria-live="polite">
              {countLabel}
            </span>
            <button
              type="button"
              className="btn btn--ghost pdf-viewer-btn"
              title="Previous match"
              aria-label="Previous match"
              disabled={query === ''}
              onClick={() => dispatchFind('again', true)}
            >
              <Icon name="chevron_up" size={16} />
            </button>
            <button
              type="button"
              className="btn btn--ghost pdf-viewer-btn"
              title="Next match"
              aria-label="Next match"
              disabled={query === ''}
              onClick={() => dispatchFind('again')}
            >
              <Icon name="chevron_down" size={16} />
            </button>
          </div>
          <div className="pdf-viewer-pages">
            <input
              className="input pdf-viewer-page-input"
              type="text"
              inputMode="numeric"
              aria-label="Page"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  goToPage(Number(pageInput))
                  containerRef.current?.focus()
                }
              }}
              onBlur={() => setPageInput(String(currentPage))}
            />
            <span className="pdf-viewer-page-count">/ {pageCount}</span>
          </div>
          <div className="pdf-viewer-zoom">
            <button
              type="button"
              className="btn btn--ghost pdf-viewer-btn"
              title="Zoom out"
              aria-label="Zoom out"
              onClick={() => viewerRef.current?.decreaseScale()}
            >
              <Icon name="zoom_out" size={16} />
            </button>
            <button
              type="button"
              className="pdf-viewer-zoom-value"
              title="Fit the width"
              onClick={() => {
                if (viewerRef.current) viewerRef.current.currentScaleValue = 'page-width'
              }}
            >
              {scale === null ? '' : `${Math.round(scale * 100)}%`}
            </button>
            <button
              type="button"
              className="btn btn--ghost pdf-viewer-btn"
              title="Zoom in"
              aria-label="Zoom in"
              onClick={() => viewerRef.current?.increaseScale()}
            >
              <Icon name="zoom_in" size={16} />
            </button>
          </div>
        </div>
        <div className="pdf-viewer-body">
          {rail && (
            <div className="pdf-viewer-rail" role="list" aria-label="Pages">
              {Array.from({ length: pageCount }, (_, i) => (
                <Thumb key={i + 1} url={url} page={i + 1} current={i + 1 === currentPage} onClick={() => goToPage(i + 1)} />
              ))}
            </div>
          )}
          <div ref={containerRef} className={rail ? 'pdf-viewer-pane has-rail' : 'pdf-viewer-pane'} tabIndex={-1}>
            <div className="pdfViewer" />
          </div>
        </div>
      </div>
      {selected !== null && (
        <button
          type="button"
          className="overlay-surface pdf-clip-button"
          style={{ left: selected.x, top: selected.y }}
          title="Clip as a quote under the row"
          // The selection stays.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => void clip()}
        >
          <Icon name={clipped ? 'checkmark' : 'text_quote'} size={16} />
          {clipped ? 'Clipped' : 'Clip'}
        </button>
      )}
      <button type="button" className="attachment-lightbox-close titlebar-btn" aria-label="Close" title="Close" onClick={onClose}>
        <Icon name="dismiss" size={16} />
      </button>
    </div>,
    document.body,
  )
}
