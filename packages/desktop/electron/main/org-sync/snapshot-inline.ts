// The formulas in sentences as the phone's snapshot carries them (FX5,
// docs/plans/fx5-formulas-in-a-sentence.md 2.17). The build writes each as a
// `text` run holding an empty `formula`, its `s` the formula as plain text;
// the main process's keeper works the values out, as it does a formula
// node's (`withFormulas`), and the write fills the runs.

import type { GraphSnapshot, SnapshotInline, SnapshotRun } from '@aleph/shared'

const holdsFormula = (run: SnapshotRun): run is SnapshotRun & { t: 'text' } => run.t === 'text' && run.formula !== undefined

/** The nodes of a snapshot whose text holds a formula, whose values the formulas' keeper answers. */
export function inlineNodesOf(snapshot: GraphSnapshot): string[] {
  return Object.entries(snapshot.nodes).flatMap(([id, node]) => (node.runs?.some(holdsFormula) === true ? [id] : []))
}

/**
 * `snapshot` with each formula run of the nodes `worked` names holding what
 * the keeper worked out, the runs and the formulas taken in the text's
 * order. A run takes a value only while its text is the formula's: a row
 * edited between the build and the write keeps its runs empty from the first
 * that differs, and the snapshot after its save fills them.
 */
export function withInline(snapshot: GraphSnapshot, worked: ReadonlyMap<string, readonly SnapshotInline[]>): GraphSnapshot {
  for (const [id, formulas] of worked) {
    const runs = (Object.hasOwn(snapshot.nodes, id) ? snapshot.nodes[id]?.runs : undefined) ?? []
    let at = 0
    for (const run of runs) {
      if (!holdsFormula(run)) continue
      const next = formulas[at++]
      if (next?.s !== run.s) break
      run.formula = { ...next.formula }
    }
  }
  return snapshot
}
