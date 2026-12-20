// One pass of the formulas' keeper (`formula-kept.ts`): what a change set, a
// read that landed or midnight marked stale, before each is worked out once.

import type { FormulaResult } from '@aleph/shared'
import type { KeptF } from './formula-fields.js'

/** One pass's work: the formulas and cells marked stale, each with its value before. */
export class Pass {
  readonly stale = new Set<string>()
  readonly before = new Map<string, FormulaResult | null>()

  constructor(private readonly entry: (id: string) => KeptF | undefined) {}

  /** `id` marked stale, when it is a formula or a cell; whether it was new to the pass. */
  mark(id: string): boolean {
    const f = this.entry(id)
    if (f === undefined || this.stale.has(id)) return false
    this.stale.add(id)
    this.before.set(id, f.value)
    return true
  }
}
