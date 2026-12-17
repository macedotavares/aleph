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

/** Where a cover's band stands on its picture, from 0 (its top) to 100 (its bottom); null for its centre (3b). */
export async function getCoverPosition(id: string, path: string): Promise<number | null> {
  return invoke<number | null>('get_cover_position', { id, path })
}

/** Keeps a cover's place, or puts it back at the centre with null. */
export async function setCoverPosition(id: string, path: string, y: number | null): Promise<void> {
  return invoke<undefined>('set_cover_position', { id, path, y })
}

/** The file chooser for a cover: the picture copied into `assets/`, or null when nothing was chosen. */
export async function pickCover(): Promise<SavedAsset | null> {
  return window.aleph.pickCover()
}

/** Keeps a card's picture drawn small (part 4b) in the app's cache: false when it was refused. */
export async function keepCardThumb(path: string, bytes: ArrayBuffer): Promise<boolean> {
  return window.aleph.keepCardThumb(path, bytes)
}

/** The fields holding an image on any of a list's rows, which View… › Picture offers under Cards (part 4). */
export async function viewPictureFieldIds(blockId: string): Promise<string[]> {
  return invoke<string[]>('view_picture_field_ids', { blockId })
}
