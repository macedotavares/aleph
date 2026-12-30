// A rebuild of the formulas' keeper (`formula-kept.ts`, backlog #1638): the
// index built again, a rollback, a take landed. Each comes with a change set
// that has every window read everything (`sendEverything`), so the windows
// hear only the formulas whose values differ from before the rebuild, and
// the ids the keeper answered pending while it was out: nothing, with no
// formula before and after.

import type { FormulaResult, KeptFormula } from '@aleph/shared'
import { sameValue } from './formula-fields.js'

type Values = Iterable<readonly [string, { value: FormulaResult | null }]>

/** What a rebuild out has to name at its end. */
export class Rebuilding {
  private before: Map<string, FormulaResult | null> | null = null
  private readonly asked = new Set<string>()

  /** A rebuild begins, `values` the formulas as the windows hold them, but for those in `untold`, by the values they do hold (#1713). One begun while another is out keeps the first's. */
  begin(values: Values, untold: ReadonlyMap<string, FormulaResult | null> = new Map()): void {
    if (this.before !== null) return
    this.before = new Map()
    for (const [id, f] of values) this.before.set(id, untold.has(id) ? (untold.get(id) ?? null) : f.value)
  }

  /** No rebuild out: the session closed, or every value goes to the windows. */
  drop(): void {
    this.before = null
    this.asked.clear()
  }

  /** Values a window was answered: those pending are named at the rebuild's end. */
  answered(out: Readonly<Record<string, KeptFormula>>): void {
    if (this.before === null) return
    for (const [id, v] of Object.entries(out)) if ('pending' in v) this.asked.add(id)
  }

  /** A build's end, `values` the formulas now: the windows hear what a rebuild out names, or every value (an open, the numbers changed). */
  end(values: Values, heard: (ids: readonly string[] | 'all') => void): void {
    const named = this.named(values)
    if (named === null) heard('all')
    else if (named.length > 0) heard(named)
  }

  private named(values: Values): string[] | null {
    const before = this.before
    if (before === null) return null
    const named = new Set(this.asked)
    this.drop()
    for (const [id, f] of values) {
      const was = before.get(id)
      if (was === undefined || !sameValue(was, f.value)) named.add(id)
      before.delete(id)
    }
    // A formula gone with the rebuild: a window still holding it reads it again.
    for (const id of before.keys()) named.add(id)
    return [...named]
  }
}
