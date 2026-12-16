// A node's icon and cover (docs/plans/page-icons-and-covers.md): their calls
// to the main process, beside the bridge's others in `ipc.ts`, through its
// one `invoke`, and the cover's file chooser through the bridge.

import type { NodeIconEntry, SavedAsset } from '@aleph/shared'
import { invoke } from './ipc.js'

/** Every node's icon that draws: none of a tag, a field, the Calendar's or an image's. */
export async function listNodeIcons(): Promise<NodeIconEntry[]> {
  return invoke<NodeIconEntry[]>('list_node_icons')
}

/** Sets a node's icon, one emoji, or takes it away with null. */
export async function setNodeIcon(id: string, icon: string | null): Promise<void> {
  return invoke<undefined>('set_node_icon', { id, icon })
}

/** Sets a node's cover to a picture in `assets/`, or takes it away with null. */
export async function setNodeCover(id: string, path: string | null): Promise<void> {
  return invoke<undefined>('set_node_cover', { id, path })
}

/** The file chooser for a cover: the picture copied into `assets/`, or null when nothing was chosen. */
export async function pickCover(): Promise<SavedAsset | null> {
  return window.aleph.pickCover()
}
