// A node's icon (docs/plans/page-icons-and-covers.md): read through its own
// channel (`lib/looks-ipc.ts`), and set or taken away as one undo step, which
// replays through the same channel (History's `setNodeIcon`).

import type { NodeIconEntry } from '@aleph/shared'
import { historyStore } from './history/index.js'
import { rawLocalDataService } from './local-data-service.js'
import { listNodeIcons as readIcons, setNodeIcon as writeIcon } from '../lib/looks-ipc.js'

/** Every node's icon that draws, by its node. */
export function listNodeIcons(): Promise<NodeIconEntry[]> {
  return readIcons()
}

/** A node's icon, one emoji, or none with null: one undo step, none when it was already so. */
export async function setNodeIcon(id: string, icon: string | null): Promise<void> {
  const before = (await rawLocalDataService.getBlock(id)).icon ?? null
  if (before === icon) return
  await writeIcon(id, icon)
  historyStore.run({ kind: 'setNodeIcon', id, before, after: icon }, id)
}
