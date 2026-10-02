// Files arriving from the OS (a paste, a drop, docs/plans/attachments.md):
// each one's bytes into the workspace folder's assets/ through the data
// service. A raw clipboard image (a screenshot) has no name of its own —
// Chromium calls it image.png — so it is named by its moment; a file keeps
// its name. Sequential on purpose: several files land in order.

import { pastedAssetName, type SavedAsset } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

export async function saveFilesAsAssets(files: File[]): Promise<SavedAsset[]> {
  const saved: SavedAsset[] = []
  for (const file of files) {
    const unnamed = file.name === '' || /^image\.[a-z0-9]+$/i.test(file.name)
    const ext = file.name.includes('.')
      ? file.name.slice(file.name.lastIndexOf('.') + 1)
      : (file.type.split('/')[1] ?? '')
    const name = unnamed ? pastedAssetName(ext) : file.name
    const bytes = await file.arrayBuffer()
    saved.push(await localDataService.saveAsset(name, bytes))
  }
  return saved
}
