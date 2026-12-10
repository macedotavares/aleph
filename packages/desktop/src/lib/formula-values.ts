// The formulas' values in this window (FX2, docs/plans/fx2-formula-rows.md
// 2.4): one store, read by each formula cell through `useFormulaValue`, so a
// value that changes re-renders that cell alone. A value comes first from the
// row's facts (`RowFacts.formula`, read with its list), then from the main
// process (`read_formula_values`) each time a change set names its formula
// (`formula:<id>`) or the keeper is rebuilt (`formulas`). A value once held is
// heard for the window's life: a row scrolled away and back shows the newest.
// A property's computed value (FX4) is kept under its cell's key, the node
// and the definition (`formulaCellKey`), and passes through here unchanged.

import type { KeptFormula } from '@aleph/shared'
import { readFormulaValues } from './formula-ipc.js'
import { FORMULA_PREFIX, FORMULAS_TOPIC } from './land-changes.js'

type Subscribe = (topic: string, callback: () => void) => () => void

const values = new Map<string, KeptFormula>()
const listeners = new Set<() => void>()
/** The ids heard, and the `subscribe` they are heard through: a new one (a new provider) starts the store afresh. */
const heard = new Map<string, () => void>()
let heardThrough: Subscribe | null = null
let rebuilt: (() => void) | null = null
/** Ids to read at the next microtask, in one call. */
let asking: Set<string> | null = null

function notify(): void {
  for (const l of listeners) l()
}

/** The value held for `id`; undefined while none is. */
export function formulaValueOf(id: string): KeptFormula | undefined {
  return values.get(id)
}

export function subscribeFormulaValues(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Take values read: each replaces what was held, and the cells showing them draw again. */
export function noteFormulaValues(read: Readonly<Record<string, KeptFormula>>): void {
  let changed = false
  for (const [id, kept] of Object.entries(read)) {
    if (sameKept(values.get(id), kept)) continue
    values.set(id, kept)
    changed = true
  }
  if (changed) notify()
}

/** Read `ids` again from the main process, with every other id asked before the next microtask, in one call. */
function readFormulaValuesSoon(ids: Iterable<string>): void {
  const first = asking === null
  asking ??= new Set()
  for (const id of ids) asking.add(id)
  if (!first) return
  queueMicrotask(() => {
    const now = [...(asking ?? [])]
    asking = null
    if (now.length === 0) return
    readFormulaValues(now)
      .then(noteFormulaValues)
      .catch(() => {
        // why: a cell keeps the value it shows; the next change set naming it reads it again.
      })
  })
}

/**
 * Hold `id`'s value: `fact` (its row's, from its list) when none is held yet,
 * and its formula heard from then on through `subscribe`. A pending fact asks
 * at once, since its value may have landed after its list was read.
 */
export function holdFormulaValue(id: string, fact: KeptFormula | undefined, subscribe: Subscribe): void {
  if (heardThrough !== subscribe) {
    for (const off of heard.values()) off()
    heard.clear()
    values.clear()
    rebuilt?.()
    heardThrough = subscribe
    rebuilt = subscribe(FORMULAS_TOPIC, () => {
      readFormulaValuesSoon(heard.keys())
    })
  }
  if (!values.has(id) && fact !== undefined) values.set(id, fact)
  if (!heard.has(id)) {
    heard.set(
      id,
      subscribe(`${FORMULA_PREFIX}${id}`, () => {
        readFormulaValuesSoon([id])
      }),
    )
  }
  if (!values.has(id) || 'pending' in (values.get(id) ?? {})) readFormulaValuesSoon([id])
}

/** Two kept values the same: the same object, or both pending, or the same value. */
function sameKept(a: KeptFormula | undefined, b: KeptFormula): boolean {
  if (a === undefined) return false
  if (a === b) return true
  if ('pending' in a || 'pending' in b) return 'pending' in a && 'pending' in b
  return JSON.stringify(a.value) === JSON.stringify(b.value)
}

/** Forget every value and every subscription: for tests. */
export function forgetFormulaValues(): void {
  for (const off of heard.values()) off()
  heard.clear()
  rebuilt?.()
  rebuilt = null
  heardThrough = null
  values.clear()
  asking = null
}
