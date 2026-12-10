// One step of a node's path, as a breadcrumb or a picker row shows it: the
// ancestor's id and its text. Its own file, so the block and formula types
// both read it with no cycle between them.

export interface AncestorEntry {
  blockId: string
  content: string
}
