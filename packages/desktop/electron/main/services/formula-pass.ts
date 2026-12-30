// One pass of the formulas' keeper (`formula-kept.ts`): what a change set, a
// read that landed or midnight marked stale, before each is worked out once.

import type { FormulaResult } from '@aleph/shared'
import { sameValue, type KeptF } from './formula-fields.js'
import { everyReader, type WhoReads } from './formula-readers.js'

/** A formula, a cell or a computed column as the keeper holds it, by its id or key. */
export type EntryOf = (id: string) => KeptF | undefined

/** The formulas and cells among `before`, each with a value it had, whose value is another now, added to `out`; a formula value's holders with it, which show it too (FX4 2.14). */
export function addChanged(out: Set<string>, before: Iterable<readonly [string, FormulaResult | null]>, entry: EntryOf): Set<string> {
  for (const [id, was] of before) {
    const f = entry(id)
    if (f === undefined || was === f.value || sameValue(was, f.value)) continue
    out.add(id)
    for (const key of f.holders ?? []) out.add(key)
  }
  return out
}

/** One pass's work: the formulas and cells marked stale, each with its value before. */
export class Pass {
  readonly stale = new Set<string>()
  readonly before = new Map<string, FormulaResult | null>()

  constructor(private readonly entry: EntryOf) {}

  /** `id` marked stale, when it is a formula or a cell; whether it was new to the pass. */
  mark(id: string): boolean {
    const f = this.entry(id)
    if (f === undefined || this.stale.has(id)) return false
    this.stale.add(id)
    this.before.set(id, f.value)
    return true
  }

  /** Everything that reads a stale formula's value, or a list holding it, marked stale too, and so on. */
  close(readers: WhoReads): void {
    // An array's iterator walks what is pushed onto it as it goes.
    const queue = [...this.stale]
    for (const id of queue) for (const r of everyReader(readers, id)) if (this.mark(r)) queue.push(r)
  }
}
