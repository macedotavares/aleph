// The file nodes, read synchronously by whatever draws a link
// (docs/plans/clones-pills-links.md, the image mention). A file node is a
// block whose whole text is one `[[file:…]]` link: an image row, a file row.
// A mention of one draws as its chip, the same chip as every other place the
// file shows, so a renderer drawing `[[id:X][…]]` asks here first.
//
// Filled by `FileNodesProvider` before the outline paints, and again after
// writes, since an editor draws its first paint from text alone.

import type { FileNode } from '@aleph/shared'

let byId = new Map<string, FileNode>()
let byPath = new Map<string, FileNode>()

/**
 * The file nodes as the main process lists them. Returns the ids of the nodes
 * that came, went or changed their file or label: the mentions of them are
 * drawn from the old list, and an editor showing one draws it again.
 */
export function setFileNodes(nodes: readonly FileNode[]): Set<string> {
  const before = byId
  byId = new Map(nodes.map((n) => [n.id, n]))
  byPath = new Map()
  for (const n of nodes) if (!byPath.has(n.path)) byPath.set(n.path, n)
  const changed = new Set<string>()
  for (const [id, n] of byId) {
    const old = before.get(id)
    if (old?.path !== n.path || old.label !== n.label) changed.add(id)
  }
  for (const id of before.keys()) if (!byId.has(id)) changed.add(id)
  return changed
}

/**
 * Block texts a write outside the editors changed (a file's rename): each
 * one that is a file node's holds its new file now, so an editor redrawn
 * from them draws the new chip.
 */
export function updateFileNodes(texts: ReadonlyArray<{ id: string; file: { path: string; label: string } | null }>): void {
  let changed = false
  const next = new Map(byId)
  for (const { id, file } of texts) {
    if (file === null || !next.has(id)) continue
    next.set(id, { id, path: file.path, label: file.label })
    changed = true
  }
  if (changed) setFileNodes([...next.values()])
}

/** The file node `id` names, if it is one. */
export function fileNodeOf(id: string): FileNode | undefined {
  return byId.get(id)
}

/** A file node holding the file at `path`, if any: a chip's page. */
export function fileNodeAt(path: string): FileNode | undefined {
  return byPath.get(path)
}

/**
 * The page a chip opens: the file node a mention names, the row the chip is
 * the text of when that row is the file node, or a file node holding the
 * same file. Null for a file no node holds alone.
 */
export function chipPageId(chip: HTMLElement, hostBlockId: string | undefined): string | null {
  const linked = chip.dataset['linkId']
  if (linked) return linked
  const path = chip.dataset['filePath']
  if (!path) return null
  if (hostBlockId !== undefined && byId.get(hostBlockId)?.path === path) return hostBlockId
  return byPath.get(path)?.id ?? null
}
