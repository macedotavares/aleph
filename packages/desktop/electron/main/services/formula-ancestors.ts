// Who reads the nodes above them, as the formulas' keeper indexes it (#1576,
// docs/plans/formula-ancestors.md D13). A read of PARENT or ANCESTOR records
// the nodes it walked below the one it found (THIS among them), the nodes
// whose tags it checked, and for a tag the tag's block with those at or
// below it by Extends. A change set naming one of them makes the formula run
// again: a node walked moved (`places`, which names a node's children when
// it is trashed or restored), a node checked tagged or untagged (`tags`), a
// tag of the lineage renamed, trashed, moved or given another Extends
// (`blocks`, `places`, `formulaTags`). A change set naming none of them costs
// Map lookups and no statement.

import type { Ancestry } from './formula-fields.js'
import { Readers } from './formula-readers.js'

/** What a change set names that the reads of the nodes above hear. */
export interface AncestryChanges {
  readonly blocks: readonly string[]
  readonly places: readonly string[]
  readonly tags?: readonly string[] | undefined
  readonly formulaTags?: readonly string[] | undefined
}

/** The keeper's reverse maps for the reads of the nodes above. */
export class KeptAncestors {
  private readonly byPlaced = new Readers()
  private readonly byTagged = new Readers()
  private readonly byLineage = new Readers()

  /** How many nodes the maps hold: for the keeper's `sizes`. */
  get size(): number {
    return this.byPlaced.size + this.byTagged.size + this.byLineage.size
  }

  /** `id`'s walks indexed, or let go with `add` false. */
  index(id: string, ancestry: Ancestry, add: boolean): void {
    const keep = add ? 'add' : 'remove'
    for (const node of ancestry.placed) this.byPlaced[keep](node, id)
    for (const node of ancestry.tagged) this.byTagged[keep](node, id)
    for (const node of ancestry.lineage) this.byLineage[keep](node, id)
  }

  /** The readers whose walks a change set changed, each handed to `mark`. */
  take(changes: AncestryChanges, mark: (id: string) => unknown): void {
    for (const node of changes.places) {
      for (const r of this.byPlaced.of(node)) mark(r)
      for (const r of this.byLineage.of(node)) mark(r)
    }
    for (const node of changes.tags ?? []) for (const r of this.byTagged.of(node)) mark(r)
    for (const node of [...changes.blocks, ...(changes.formulaTags ?? [])]) for (const r of this.byLineage.of(node)) mark(r)
  }

  clear(): void {
    this.byPlaced.clear()
    this.byTagged.clear()
    this.byLineage.clear()
  }
}
