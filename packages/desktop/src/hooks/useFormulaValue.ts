// A formula cell's value (FX2, docs/plans/fx2-formula-rows.md 2.4): the
// window's store (`lib/formula-values.ts`), held and heard for its formula
// once a cell shows it, its row's facts until the store has one.

import { useContext, useEffect, useSyncExternalStore } from 'react'
import type { KeptFormula } from '@aleph/shared'
import { DataVersionContext } from '../contexts/DataVersion.js'
import { readFormulaValues } from '../lib/formula-ipc.js'
import { formulaValueOf, holdFormulaValue, subscribeFormulaValues } from '../lib/formula-values.js'
import { useShownCheck } from '../lib/shown-check.js'

/** The value of the formula `id` shows (null: no formula here), from `fact` until the store holds one. */
export function useFormulaValue(id: string | null, fact: KeptFormula | undefined): KeptFormula | undefined {
  const { subscribe } = useContext(DataVersionContext)
  useEffect(() => {
    if (id !== null) holdFormulaValue(id, fact, subscribe)
  }, [id, fact, subscribe])
  const held = useSyncExternalStore(subscribeFormulaValues, () => (id === null ? undefined : formulaValueOf(id)))
  const kept = held ?? fact
  // The window's check (EA6): the value shown is the one the main process keeps.
  useShownCheck(
    id === null || kept === undefined ? null : `the value of formula ${id}`,
    () => (id === null ? Promise.resolve(null) : readFormulaValues([id]).then((read) => read[id] ?? null)),
    kept ?? null,
  )
  return kept
}
