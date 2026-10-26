// What each change set means for the semantic index (EA9,
// docs/plans/ea9-semantic-index-by-change.md, §1): the main process gathers
// it as change sets go out, and sends it to the worker once the saves
// settle. The worker reads the documents it reaches (`indexer.ts`,
// `reachOf`).

import type { ChangeSetBody } from '../change-sets.js'
import type { SemanticChanges } from './worker-protocol.js'

/** The ids a semantic pass reads again, gathered across change sets. */
export class GatheredChanges {
  private blocks = new Set<string>()
  private renamed = new Set<string>()
  private moved = new Set<string>()
  private lists = new Set<string>()

  get empty(): boolean {
    return this.blocks.size === 0 && this.renamed.size === 0 && this.moved.size === 0 && this.lists.size === 0
  }

  /** What a change set names that a document reads. */
  add(body: ChangeSetBody): void {
    for (const ids of [body.blocks, body.places, body.tags, body.fields]) for (const id of ids) this.blocks.add(id)
    for (const id of body.lists) {
      if (id === null) continue
      this.lists.add(id)
      this.blocks.add(id)
    }
    for (const id of body.places) this.moved.add(id)
    for (const id of body.renamed ?? []) this.renamed.add(id)
  }

  /** What was gathered; it starts again empty. */
  take(): SemanticChanges {
    const changes = { blocks: [...this.blocks], renamed: [...this.renamed], moved: [...this.moved], lists: [...this.lists] }
    this.blocks = new Set()
    this.renamed = new Set()
    this.moved = new Set()
    this.lists = new Set()
    return changes
  }
}
