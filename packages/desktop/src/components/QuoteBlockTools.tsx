import { useEffect, useState } from 'react'
import { figureKindOf, noterPage, present } from '@aleph/shared'
import { fileNodeAt } from '../lib/file-nodes.js'
import { loadPdfJs } from '../lib/pdf-load.js'
import { fileLinksIn } from '../lib/render-links.js'
import type { Point } from '../lib/zoom-pan.js'
import { localDataService } from '../services/local-data-service.js'
import { Icon } from './Icon.js'

interface QuoteBlockToolsProps {
  blockId: string
  /** The `:NOTER_PAGE:` value, as the block carries it; none on a quote made by hand. */
  clipPlace: string | undefined
  /** The PDF the clipping came from (MD2b), as the block carries it; none from before it carried one. */
  clipDocument: string | undefined
  /** The rows above this one, root first. */
  ancestorIds: readonly string[]
  /** Open the PDF at the clipping's place; `hostId` is the row further clips land under. */
  onOpen: (hostId: string, path: string, label: string, from: Point) => void
  /** After the passage on the clipping's own page, sized to the title's text. */
  title?: boolean
}

const basename = (path: string) => path.slice(path.lastIndexOf('/') + 1)

/**
 * A clipping's mark (MD2, MD2b, docs/plans/media-figures.md): an arrow at
 * the row's right, beside the reference count, that opens the PDF at the
 * clipping's place, wherever the row is. The PDF is the one the clipping
 * carries; a clipping from before it carried one, or an org-noter note,
 * finds it up the tree, the nearest row above whose text holds one. The
 * host for further clips is the nearest row above holding that PDF, else
 * the PDF's file node, else the row's parent. With no PDF to be found, the
 * tooltip says so and nothing opens. On the clipping's own page it follows
 * the passage's last word in the title (`title`).
 */
export function QuoteBlockTools({ blockId, clipPlace, clipDocument, ancestorIds, onOpen, title = false }: QuoteBlockToolsProps) {
  const [missing, setMissing] = useState(false)
  const place = noterPage(clipPlace)
  // Its PDF may have no figure or chip on screen: pdf.js is read as the mark is drawn.
  const namesPdf = place !== null && clipDocument !== undefined && figureKindOf(clipDocument) === 'pdf'
  useEffect(() => {
    if (namesPdf) void loadPdfJs().catch((e: unknown) => { console.error('[pdf] pdf.js could not be loaded', e) })
  }, [namesPdf])
  if (place === null) return null

  const open = async (from: Point) => {
    // The rows above, nearest first, each read once.
    const above: Array<{ id: string; content: string }> = []
    for (let i = ancestorIds.length - 1; i >= 0; i -= 1) {
      const id = present(ancestorIds[i])
      try {
        above.push({ id, content: (await localDataService.getBlock(id)).content })
      } catch {
        // why: an ancestor that is gone has no text to quote; the others still do.
        continue
      }
    }
    if (clipDocument !== undefined) {
      const holder = above.find(row => fileLinksIn(row.content).some(f => f.path === clipDocument))
      const hostId = holder?.id ?? fileNodeAt(clipDocument)?.id ?? ancestorIds[ancestorIds.length - 1] ?? blockId
      setMissing(false)
      onOpen(hostId, clipDocument, basename(clipDocument), from)
      return
    }
    for (const row of above) {
      const pdf = fileLinksIn(row.content).find(f => figureKindOf(f.path) === 'pdf')
      if (pdf !== undefined) {
        setMissing(false)
        onOpen(row.id, pdf.path, pdf.label, from)
        return
      }
    }
    setMissing(true)
  }

  const where = clipDocument !== undefined ? `Open ${basename(clipDocument)} at page ${place.page}` : `Open the PDF at page ${place.page}`
  const label = missing ? 'No link to a PDF above this quote' : where
  return (
    <button
      type="button"
      className={['quote-page-mark', title ? 'quote-page-mark--title' : null, missing ? 'is-missing' : null].filter(Boolean).join(' ')}
      title={label}
      aria-label={label}
      // The caret stays where it is, and the press is the button's alone.
      onMouseDown={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
      onClick={(e) => {
        e.stopPropagation()
        void open({ x: e.clientX, y: e.clientY })
      }}
    >
      <Icon name="arrow_up_right" size={title ? 20 : 16} />
    </button>
  )
}
