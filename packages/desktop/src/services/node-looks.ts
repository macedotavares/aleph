// A node's look (docs/plans/page-icons-and-covers.md): its icon read through
// its own channel (`lib/looks-ipc.ts`), and its icon or its cover set or
// taken away as one undo step, which replays through the same channel
// (History's `setNodeIcon` and `setNodeCover`). A cover's place (part 3b) is
// kept as an image's width is: Save position is its commit, with no undo
// step, Cancel and Esc standing before it.

import { isImageFileName, type NodeIconEntry } from '@aleph/shared'
import { historyStore } from './history/index.js'
import { rawLocalDataService } from './local-data-service.js'
import { saveFilesAsAssets } from '../lib/attachments.js'
import {
  getCoverPosition as readCoverPosition,
  keepCardThumb as keepThumb,
  listNodeIcons as readIcons,
  pickCover,
  setCoverPosition as writeCoverPosition,
  setNodeCover as writeCover,
  setNodeIcon as writeIcon,
  viewPictureFieldIds as readPictureFields,
} from '../lib/looks-ipc.js'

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

/** The icon a tag gives its nodes, one emoji, or none with null (docs/plans/tag-icons.md): one undo step. `before`: its own now, as its settings row shows it. */
export async function setTagIcon(tagId: string, before: string | null, icon: string | null): Promise<void> {
  if (before === icon) return
  await writeIcon(tagId, icon)
  historyStore.run({ kind: 'setNodeIcon', id: tagId, before, after: icon }, tagId)
}

/** A node's cover, a picture in `assets/`, or none with null: one undo step, none when it was already so. */
export async function setNodeCover(id: string, path: string | null): Promise<void> {
  const before = (await rawLocalDataService.getBlock(id)).cover?.path ?? null
  if (before === path) return
  await writeCover(id, path)
  historyStore.run({ kind: 'setNodeCover', id, before, after: path }, id)
}

/** A cover from the file chooser: false when nothing was chosen. */
export async function chooseCover(id: string): Promise<boolean> {
  const saved = await pickCover()
  if (saved === null) return false
  await setNodeCover(id, saved.relPath)
  return true
}

/** A cover from files dropped on the page: the first picture among them; false when none is one. */
export async function coverFromFiles(id: string, files: readonly File[]): Promise<boolean> {
  const picture = files.find((f) => isImageFileName(f.name))
  if (picture === undefined) return false
  const [saved] = await saveFilesAsAssets([picture])
  if (saved === undefined) return false
  await setNodeCover(id, saved.relPath)
  return true
}

/** Where a cover's band stands on its picture, from 0 to 100; null for its centre. */
export function getCoverPosition(id: string, path: string): Promise<number | null> {
  return readCoverPosition(id, path)
}

/** Keeps a cover's place, as Save position does; null puts it back at the centre. */
export function setCoverPosition(id: string, path: string, y: number | null): Promise<void> {
  return writeCoverPosition(id, path, y)
}

/** The fields holding an image on any of a list's rows: View… › Picture's choices under Cards (part 4). */
export function viewPictureFieldIds(blockId: string): Promise<string[]> {
  return readPictureFields(blockId)
}

/** A card's picture drawn small (`lib/card-thumbs.ts`), kept in the app's cache, never the folder: no undo step, as nothing in the graph changes. */
export function keepCardThumb(path: string, bytes: ArrayBuffer): Promise<boolean> {
  return keepThumb(path, bytes)
}
