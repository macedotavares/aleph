// The formulas' calls to the main process (FX2, docs/plans/fx2-formula-rows.md
// 2.4), beside the bridge's others in `ipc.ts`, through its one `invoke`.

import type { KeptFormula } from '@aleph/shared'
import { invoke } from './ipc.js'

/** Each id's value as a link to it yields it: a formula's kept result or pending, any other node's own. */
export async function readFormulaValues(ids: string[]): Promise<Record<string, KeptFormula>> {
  return invoke<Record<string, KeptFormula>>('read_formula_values', { ids })
}
