// The words a node is called by: what a link to it says, and what a note
// about the import calls it. Two nodes can mention each other in their
// names, so a name being read says "…" to one that asks for it meanwhile.

import { readJournalDate } from './dates.js'
import type { TifNode, TifReference } from './format.js'
import type { TanaGraph } from './graph.js'
import { namePieces, periodWords, plainText } from './names.js'

/** The most a node's words add to the name that mentions it: names that mention names would otherwise grow without end. */
const MOST_NESTED = 200

const nested = (label: string): string => (label.length > MOST_NESTED ? `${label.slice(0, MOST_NESTED).trimEnd()}…` : label)

export class Labels {
  private readonly known = new Map<TifNode, string>()

  constructor(
    private readonly graph: TanaGraph,
    private readonly zone: string,
  ) {}

  of(node: TifNode, file: number): string {
    const known = this.known.get(node)
    if (known !== undefined) return known
    this.known.set(node, '…')
    const words = plainText(namePieces(node), {
      zone: this.zone,
      mention: (ref) => ({ label: nested(this.ofReference(ref, file)) }),
    })
    const label = words === '' ? this.unnamed(node) : words
    this.known.set(node, label)
    return label
  }

  /** The target's words, else those the reference itself carries. */
  ofReference(ref: TifReference, file: number): string {
    const target = this.graph.target(ref, file)
    if (target !== null) return this.of(target.node, target.file)
    return typeof ref === 'string' ? '' : this.of(ref, file)
  }

  private unnamed(node: TifNode): string {
    if (node.url !== undefined) return node.url
    if (node.type !== 'journalPart' || node.date === undefined) return ''
    const date = readJournalDate(node.date, node.granularity, this.zone)
    return date === null || date.period === 'day' ? node.date : periodWords(date)
  }
}
