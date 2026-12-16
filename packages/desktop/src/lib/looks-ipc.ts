// A node's icon (docs/plans/page-icons-and-covers.md): its calls to the main
// process, beside the bridge's others in `ipc.ts`, through its one `invoke`.

import type { NodeIconEntry } from '@aleph/shared'
import { invoke } from './ipc.js'

/** Every node's icon that draws: none of a tag, a field, the Calendar's or an image's. */
export async function listNodeIcons(): Promise<NodeIconEntry[]> {
  return invoke<NodeIconEntry[]>('list_node_icons')
}

/** Sets a node's icon, one emoji, or takes it away with null. */
export async function setNodeIcon(id: string, icon: string | null): Promise<void> {
  return invoke<undefined>('set_node_icon', { id, icon })
}
