// A row whose text its tag's formula builds (backlog #31,
// docs/plans/built-text.md): what you typed in it, and where that stands in
// the text the formula built (D11). Carried by a row's reads, so the row's
// editor holds the typed text and no list works out a formula to draw it.

/** Where the typed text stands in the built text: once, between `before` and `after` (`around`); nowhere (`none`); twice or more, or where the build can't say (`alone`). */
export type BuiltPlace = 'around' | 'none' | 'alone'

/** A built row's typed text, and the parts of its built text around it. */
export interface BuiltText {
  /** What you typed: the text the formula reads as THIS, and what the row's editor holds. */
  typed: string
  place: BuiltPlace
  /** Around the typed text in the built text, for `around`; empty otherwise. */
  before: string
  after: string
}
