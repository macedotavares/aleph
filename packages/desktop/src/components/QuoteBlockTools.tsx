import { useState } from 'react'
import { figureKindOf, noterPage } from '@aleph/shared'
import { fileLinksIn } from '../lib/render-links.js'
import { localDataService } from '../services/local-data-service.js'

interface QuoteBlockToolsProps {
  /** The `:NOTER_PAGE:` value, as the block carries it; none on a quote made by hand. */
  clipPlace: string | undefined
  /** The rows above this one, root first: the PDF is the nearest whose text holds one. */
  ancestorIds: readonly string[]
  /** Open the PDF at the clipping's place; `hostId` is the row holding it, where further clips land. */
  onOpen: (hostId: string, path: string, label: string) => void
}

/**
 * A clipping's page mark (MD2, docs/plans/media-figures.md), after the
 * quote's text: "p. 3", always shown since it carries information. A click
 * opens the PDF there: the PDF is the nearest row above whose text holds
 * one, as org-noter walks up to the document's heading, so a clipping can
 * sit under a heading of your own under the PDF. With no PDF above, the
 * tooltip says so and nothing opens.
 */
export function QuoteBlockTools({ clipPlace, ancestorIds, onOpen }: QuoteBlockToolsProps) {
  const [missing, setMissing] = useState(false)
  const place = noterPage(clipPlace)
  if (place === null) return null

  const open = async () => {
    for (let i = ancestorIds.length - 1; i >= 0; i -= 1) {
      const id = ancestorIds[i]!
      let content: string
      try {
        content = (await localDataService.getBlock(id)).content
      } catch {
        continue
      }
      const pdf = fileLinksIn(content).find(f => figureKindOf(f.path) === 'pdf')
      if (pdf !== undefined) {
        setMissing(false)
        onOpen(id, pdf.path, pdf.label)
        return
      }
    }
    setMissing(true)
  }

  return (
    <span className="quote-block-tools" contentEditable={false}>
      <button
        type="button"
        className={missing ? 'quote-page-mark is-missing' : 'quote-page-mark'}
        title={missing ? 'No PDF above this row' : 'Open in the PDF'}
        aria-label={`Page ${place.page}: open in the PDF`}
        // The caret stays where it is.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => void open()}
      >
        p. {place.page}
      </button>
    </span>
  )
}
