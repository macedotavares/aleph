// ---------------------------------------------------------------------------
// Inline link rendering helpers (shared by OutlineItem and HoistTitle)
// ---------------------------------------------------------------------------

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function hasLinks(content: string): boolean {
  return content.includes('[[id:')
}

/** Replace [[id:uuid][label]] with just the label (plain text, for breadcrumbs etc.). */
export function contentToPlainText(content: string): string {
  return content.replace(/\[\[id:[^\]]+\]\[([^\]]*)\]\]/g, '$1')
}

/** Replace [[id:uuid][label]] with styled spans. All other text is HTML-escaped. */
export function renderLinksHTML(content: string): string {
  const re = /\[\[id:([^\]]+)\]\[([^\]]*)\]\]/g
  const parts: string[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = re.exec(content)) !== null) {
    if (match.index > lastIndex) parts.push(escapeHtml(content.slice(lastIndex, match.index)))
    parts.push(`<span class="inline-link" data-link-id="${escapeHtml(match[1] ?? '')}">${escapeHtml(match[2] ?? '')}</span>`)
    lastIndex = match.index + match[0].length
  }
  if (lastIndex < content.length) parts.push(escapeHtml(content.slice(lastIndex)))
  return parts.join('')
}
