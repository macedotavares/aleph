// A row whose text its tag's formula builds (backlog #31,
// docs/plans/built-text.md): what you typed in it, and where that stands in
// the text the formula built (D11). Carried by a row's reads, so the row's
// editor holds the typed text and no list works out a formula to draw it.

import type { FormulaErrorCode, FormulaWhy, TitleRead } from './formula.js'

/** Where the typed text stands in the built text: once, between `before` and `after` (`around`); nowhere (`none`); twice or more, or where the build can't say (`alone`). */
export type BuiltPlace = 'around' | 'none' | 'alone'

/** A built row's typed text, and the parts of its built text around it. */
export interface BuiltText {
  /** The tag block whose formula builds the row: the one the row had first (D8). Null only while a tag gone for good waits for the row's next build. */
  tag: string | null
  /** What you typed: the text the formula reads as THIS, and what the row's editor holds. */
  typed: string
  place: BuiltPlace
  /** Around the typed text in the built text, for `around`; empty otherwise. */
  before: string
  after: string
  /** Why the last build failed, the row keeping its text: the row shows the error's token after it. Null after a build that gave text. */
  error: FormulaWhy | null
}

/** A row whose building an edit outside Aleph stopped (D6): the tag that builds it again, from the row's menu. */
export interface StoppedBuild {
  tag: string
}

/**
 * What a tag's text formula builds, shown after it while it is edited
 * (backlog #1748): the text of the newest row the tag builds, or, while no row
 * has the tag, of a stand-in for the typed text (`sample` false); or the
 * error the build gives.
 */
export type BuiltTextPreview =
  | { readonly text: string; readonly sample: boolean }
  | { readonly error: FormulaErrorCode; readonly why: FormulaWhy; readonly read?: TitleRead }
