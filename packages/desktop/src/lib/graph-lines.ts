// The Graph's lines by edge slot, read as they are lit or shown close up
// (docs/plans/graph-line-names.md): each line's fields, and whether a link in
// text joins it too (`SlotReads`, `services/graph-lines.ts` in the main
// process). A line reads its source's own rows, so a change set that names a
// node forgets the lines leaving it, and one that names a slot, that line; a
// change of a field's name or settings forgets them all.

import { GRAPH_LINES_MOST, type GraphLine, type GraphLines as LinesAnswer } from '@aleph/shared'
import { SlotReads } from './slot-reads.js'

export class GraphLines extends SlotReads<GraphLine> {
  constructor(read: (slots: number[]) => Promise<LinesAnswer>, most = 50_000) {
    super((slots) => read(slots).then((answer) => answer.lines), GRAPH_LINES_MOST, most)
  }

  /** The line at the slot, undefined while it isn't read. */
  line(slot: number): GraphLine | undefined {
    return this.held.get(slot)
  }

  /** The lines leaving the nodes named, by `sourceOf` each line's slot, forgotten. */
  forgetFrom(nodes: ReadonlySet<number>, sourceOf: (slot: number) => number): void {
    this.forget([...new Set(this.known())].filter((slot) => nodes.has(sourceOf(slot))))
  }
}

/** A line's words: its fields' names, each once, by its own name or, read from the value's end, by the name that end gives it. */
export function lineName(line: GraphLine, fromValue: boolean): string {
  return [...new Set(line.fields.map((f) => (fromValue ? (f.inverse ?? f.name) : f.name)))].join(', ')
}
