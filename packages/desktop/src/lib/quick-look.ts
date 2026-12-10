// Quick Look (#146): Space on a selected row whose text holds an image or a
// PDF opens it large, as the Finder's Quick Look does, and Space again
// closes it. Other files have no viewer in Aleph, so Space leaves them be.

import { figureKindOf } from '@aleph/shared'
import { fileLinksIn } from './render-links.js'

/**
 * A plain Space, not held, typed into no form field. A row's editor left
 * focused under a selection doesn't count: the selection has the keys, as
 * it has Delete's and Tab's (`useSelectionActions`).
 */
export function isQuickLookSpace(e: KeyboardEvent): boolean {
  if (e.key !== ' ' || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return false
  const active = document.activeElement
  return active?.tagName !== 'INPUT' && active?.tagName !== 'TEXTAREA'
}

/** The first image or PDF `content` links, the file Space opens. */
export function quickLookFile(content: string): { path: string; label: string } | null {
  for (const file of fileLinksIn(content)) {
    const kind = figureKindOf(file.path)
    if (kind === 'image' || kind === 'pdf') return file
  }
  return null
}
