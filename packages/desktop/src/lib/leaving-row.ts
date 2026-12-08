// A merge joins a row's text into its neighbour at the key; the list that
// drops the row lands once the writes are done, a few frames later
// (docs/plans/u3a-one-commit-edits.md). Meanwhile the leaving row's line
// hides and keeps its height, so its text never shows twice and nothing
// moves until the rows close up, in one commit. Its children stay on
// screen until they move, in that same commit.
//
// A data attribute, like the bell's, so a re-render that rewrites the row's
// className can't show the row again early. The look is in primitives.css
// (`[data-leaving]`).

/** Hide the row `from` sits in. Returns what shows it again, for a merge that fails. */
export function hideLeavingRow(from: Element | null | undefined): () => void {
  const row = from?.closest('.outline-item-row')
  if (!(row instanceof HTMLElement)) return () => {}
  row.setAttribute('data-leaving', '')
  return () => {
    row.removeAttribute('data-leaving')
  }
}
