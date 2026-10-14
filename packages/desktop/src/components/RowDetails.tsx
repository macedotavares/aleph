import { dateValueLabel, parseDateValue, type ViewDetail } from '@aleph/shared'
import { contentToPlainText } from '../lib/render-links.js'

// What a list shows of each row besides its text (docs/plans/views.md,
// `:SHOW:`): the values of the fields its view shows, muted at the row's
// end, after its tags. A date reads as its cell does, a value that is a
// block by its text; a field's values are joined by commas, fields by a
// middle dot, each field's name in the tooltip.

/** A shown field's values as its cell shows them. */
export function detailTexts(detail: ViewDetail): string[] {
  return detail.values
    .map((v) => {
      const date = detail.type === 'date' ? parseDateValue(v) : null
      return date !== null ? dateValueLabel(date) : contentToPlainText(v).trim()
    })
    .filter((t) => t !== '')
}

export function RowDetails({ details }: { details: readonly ViewDetail[] }) {
  const parts = details.map((d) => ({ name: d.name, text: detailTexts(d).join(', ') })).filter((p) => p.text !== '')
  if (parts.length === 0) return null
  return (
    <span className="row-details" title={parts.map((p) => `${p.name}: ${p.text}`).join(' · ')}>
      {parts.map((p) => p.text).join(' · ')}
    </span>
  )
}
