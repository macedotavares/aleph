// The rows a search lists for what was typed may have meant (S5,
// docs/plans/s5-one-search.md, The rule 5): a typo's neighbours, or a word
// holding a typed one inside it. A picker and the @ menu list them under a
// label after the rest, and Enter alone never picks one (your answer of
// 2026-10-27).

/** The label above the rows found by what was typed may have meant. */
export const NEAR_LABEL = 'Close to what you typed'

/** The row the keyboard starts on: the first found as typed, or none when every row is near (-1). */
export function firstActive(items: ReadonlyArray<{ near?: boolean }>): number {
  return items.findIndex((item) => item.near !== true)
}
