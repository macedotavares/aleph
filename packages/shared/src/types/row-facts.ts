// What a row draws beside its text, brought by its list's read (EA6): the
// facts every list read attaches (`services/row-facts.ts` in the desktop's
// main process), so a row reads nothing for itself as it mounts.

import type { KeptFormula } from './formula.js'

/**
 * What a row draws beside its text that its list's read brings (EA6,
 * docs/plans/ea6-every-write-says-what-it-changed.md §3), with the counts
 * and the clone mark the row carries already (`placementCount`,
 * `propValueRefCount`, `referenceCount`, `isClone`).
 */
export interface RowFacts {
  /** The places an edit reaches: its renderings less its Library entry and its pin (D3). */
  places: number
  /** How many rows its own list shows (its view's `hideDone` counted), for its bullet. */
  children: number
  /** Its rows that are tasks, and the done ones among them: the count the row draws ("2/5"). */
  tasks: { done: number; total: number }
  /**
   * How many private nodes its list in a shared node keeps a place for
   * (docs/plans/private-rows.md), which `children` leaves out. Present only
   * above zero: its bullet opens on them.
   */
  privates?: number
  /**
   * Its fields, for its bullet: `held` when one holds a value, `shown` when
   * it has fields and none holds one (a tag's empty fields), `none`.
   */
  fields: 'none' | 'shown' | 'held'
  /**
   * A field its tags bind holds no value, wasn't taken off it, and fills as
   * a tag comes: from the row above, where the field is switched on to
   * (docs/plans/field-from-parent.md), or from its default (FD4). Present
   * only then. A Duplicate at the key leaves such a row to the main process,
   * whose copy fills the field as its tags come, and may tick its box
   * (docs/plans/every-paste-at-the-key.md).
   */
  fills?: true
  /**
   * Each node its text links to, with the tags it carries, in its order:
   * what each link's tint is drawn from (EA6, Question 3). Null for a node
   * in the trash, or one no block is: its link takes no tint.
   */
  links: Record<string, string[] | null>
  /**
   * An open task a tick moves on and leaves open (DT3): a stamp with a
   * repeater on its planning line, in its note or in a Date value. Present
   * only then. A tick at the key (P4) leaves such a task to the main process.
   */
  repeats?: true
  /**
   * A block with dates on its planning line (SCHEDULED, DEADLINE) or a
   * repeat done, which a row's read doesn't bring. Present only then. A
   * Duplicate at the key (P4) leaves such a row to the main process, whose
   * copy keeps them.
   */
  dated?: true
  /**
   * Where the block came from, when it wasn't typed in Aleph, as `:ORIGIN:`
   * writes it (`pasted`, `phone`, `mcp Claude`, each with `, edited` once
   * you edited it), and the app that changed it since your last edit
   * (docs/plans/mcp-and-api.md, F6). Present only then: its bullet's tooltip says it.
   */
  origin?: string
  changedBy?: string
  /**
   * The place it was made in, by id (docs/plans/where-made.md): its bullet's
   * tooltip names it, with the places above it. Present only then.
   */
  madeAt?: string
  /**
   * The instance's domain, on a node the person published and on none under it
   * (docs/plans/n4-publish.md, D7 and D21): its row draws the mark in its first
   * frame. Present only then.
   */
  published?: string
  /**
   * A formula row's value as the main process keeps it, or pending (FX2,
   * docs/plans/fx2-formula-rows.md 2.4): its cell reads nothing as it
   * mounts. Present on formula rows only, where a keeper runs.
   */
  formula?: KeptFormula
  /**
   * The values of the formulas in its text, `{=…}`, each by its key
   * (`inlineCellKey`), as the main process keeps them (FX5,
   * docs/plans/fx5-formulas-in-a-sentence.md 2.15): a formula in a sentence
   * draws its value in the row's first frame. Present only on a row whose
   * text holds a formula, where a keeper runs and is open.
   */
  inline?: Record<string, KeptFormula>
}
