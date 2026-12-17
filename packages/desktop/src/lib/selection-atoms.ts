// The atoms a text selection covers (design-system D56). Chips and links are
// `user-select: none`, which keeps the caret out of them, and so the
// selection's band (D39) skipped them: Cmd+A or a drag across a row read as
// a band with holes where its chips and links were. The atoms a selection
// covers are marked `data-in-selection`, and the stylesheet lays the band
// over them.

const ATOMS = '.file-chip, .inline-link, .web-link, .auto-link, .inline-formula, .formula-field:not(.is-open)'

/**
 * The atoms `range` covers whole. One holding an end of the range is not
 * covered: the selection is inside it (a chip's label while it is renamed).
 */
export function atomsInRange(range: Range): HTMLElement[] {
  if (range.collapsed) return []
  const common = range.commonAncestorContainer
  const root = common instanceof Element ? common : common.parentElement
  if (!root) return []
  const atoms: HTMLElement[] = []
  for (const atom of root.querySelectorAll<HTMLElement>(ATOMS)) {
    if (!range.intersectsNode(atom)) continue
    if (atom.contains(range.startContainer) || atom.contains(range.endContainer)) continue
    // A pill in a closed chip (a reference's, a sentence's formula): the chip takes the band, once (backlog #1562, #1653); open, its pills take their own (#1640).
    if (atom.parentElement?.closest('.formula-field:not(.is-open), .inline-formula:not(.is-open)') != null) continue
    atoms.push(atom)
  }
  return atoms
}

/** The atoms every range of `selection` covers. */
function coveredAtoms(selection: Selection | null): Set<HTMLElement> {
  const covered = new Set<HTMLElement>()
  if (selection && selection.rangeCount > 0) {
    for (let i = 0; i < selection.rangeCount; i++) {
      for (const atom of atomsInRange(selection.getRangeAt(i))) covered.add(atom)
    }
  }
  return covered
}

/**
 * Mark the atoms the document's selection covers, and unmark the ones it
 * left. `marked` is the set marked last time, updated in place. A link
 * that wraps is marked `wrapped`: its band is drawn per line (outliner.css).
 */
export function markSelectionAtoms(selection: Selection | null, marked: Set<HTMLElement>): void {
  const covered = coveredAtoms(selection)
  for (const atom of marked) {
    if (!covered.has(atom)) {
      atom.removeAttribute('data-in-selection')
      marked.delete(atom)
    }
  }
  for (const atom of covered) {
    const wraps = !atom.classList.contains('file-chip') && atom.getClientRects().length > 1
    const value = wraps ? 'wrapped' : ''
    if (atom.getAttribute('data-in-selection') !== value) atom.setAttribute('data-in-selection', value)
    marked.add(atom)
  }
}
