// An export's nodes by their names: which node each `id` and `uid` declares,
// the id Aleph gives it, and what holds it. A reference can come before the
// node it names, so everything is read once before anything is converted.
//
// Aleph's id for a node comes from Tana's own, so the same node imported
// again, or named by the export of another workspace, is the same node here.

import { present } from '@aleph/shared'
import { isReference, literalOf, readTif, type TifContents, type TifNode, type TifReference } from './format.js'
import { namePieces } from './names.js'

export interface TanaSource {
  /** What the person calls it: the file's name. */
  name: string
  text: string
  /** A name for this file's content, the same whenever it holds the same. */
  key: string
}

/** Where a node is written: a container of the file, a row, a field's value, or beside the outline. */
export type Position = 'root' | 'child' | 'value' | 'inline'

export interface Declared {
  node: TifNode
  file: number
  blockId: string
  /** What `blockId` is made from, and what the parts of the node with no id of their own are named after. */
  key: string
  position: Position
}

export class TanaGraph {
  readonly contents: TifContents[] = []
  /** Every declared node, each before the nodes in it. */
  readonly all: Declared[] = []
  /** Aleph's ids of the nodes something names. */
  readonly named = new Set<string>()
  private readonly declared = new Map<TifNode, Declared>()
  private readonly byId = new Map<string, Declared>()
  private readonly byUid: Array<Map<string, Declared>> = []

  constructor(
    sources: readonly TanaSource[],
    readonly idOf: (key: string) => string,
  ) {
    for (const [file, source] of sources.entries()) {
      const contents = readTif(source.name, source.text)
      this.contents.push(contents)
      this.byUid.push(new Map())
      const roots: Array<[string, TifNode | undefined]> = [
        ['schema', contents.schema],
        ['workspace', contents.workspace],
        ['inbox', contents.inbox],
        ['library', contents.library],
      ]
      for (const [place, node] of roots) if (node !== undefined) this.declare(node, file, 'root', `file:${source.key}/${place}`)
      for (const [i, node] of (contents.additionalRoots ?? []).entries()) this.declare(node, file, 'child', `file:${source.key}/root/${String(i)}`)
    }
    for (const { node, file } of this.all) this.readNamed(node, file)
  }

  /** What a node is here, or null for a reference and for a second copy of a node. */
  of(node: TifNode): Declared | null {
    return this.declared.get(node) ?? null
  }

  /** The node a reference names, or null when the export doesn't hold it. */
  target(ref: TifReference, file: number): Declared | null {
    const uid = typeof ref === 'string' ? ref : ref.uid
    const id = typeof ref === 'string' ? ref : ref.id
    const local = uid === undefined ? undefined : this.byUid[file]?.get(uid)
    return local ?? (id === undefined ? null : (this.byId.get(id) ?? null))
  }

  /** The id Aleph gives what a reference names, in the export or not. */
  blockIdOf(ref: TifReference, file: number): string {
    const id = typeof ref === 'string' ? ref : (ref.id ?? ref.uid ?? '')
    return this.target(ref, file)?.blockId ?? this.idOf(`tana:${id}`)
  }

  /** `key` names the node when the export gives it no id: its place under the nearest one that has. */
  private declare(node: TifNode, file: number, position: Position, key: string): void {
    if (isReference(node)) return
    const uids = present(this.byUid[file])
    if ((node.id !== undefined && this.byId.has(node.id)) || (node.uid !== undefined && uids.has(node.uid))) return
    const own = node.id !== undefined ? `tana:${node.id}` : node.uid !== undefined ? `${key.split('/')[0] ?? key}/uid/${node.uid}` : key
    const made: Declared = { node, file, blockId: this.idOf(own), key: own, position }
    this.declared.set(node, made)
    this.all.push(made)
    if (node.id !== undefined) this.byId.set(node.id, made)
    if (node.uid !== undefined) uids.set(node.uid, made)
    for (const [i, held] of heldBy(node).entries()) this.declare(held.node, file, held.position, `${own}/${String(i)}`)
  }

  /** Marks what `node` names: in its name, among its rows, in its fields' values. */
  private readNamed(node: TifNode, file: number): void {
    const mark = (ref: TifReference): void => {
      const target = this.target(ref, file)
      if (target !== null) this.named.add(target.blockId)
    }
    for (const piece of namePieces(node)) if (piece.kind === 'node') mark(piece.ref)
    for (const held of heldBy(node)) if (this.of(held.node) === null) mark(held.node)
  }
}

/** The nodes written inside `node`. */
function heldBy(node: TifNode): Array<{ node: TifNode; position: Position }> {
  const values = (node.values ?? []).filter((v): v is TifNode => literalOf(v) === null)
  const content = Array.isArray(node.content) ? node.content : []
  return [
    ...Object.values(node.inlineNodes ?? {}).map((n) => ({ node: n, position: 'inline' as const })),
    ...values.map((n) => ({ node: n, position: 'value' as const })),
    ...[...(node.children ?? []), ...content, ...(node.replies ?? [])].map((n) => ({ node: n, position: 'child' as const })),
  ]
}
