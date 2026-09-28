import { canonicalTagName, displayTagName } from '@aleph/shared'
import { localDataService, rawLocalDataService } from './local-data-service.js'
import { historyStore } from './history/index.js'

/**
 * A tag's name, once the user leaves the text it was typed in: a row in the
 * Tags outline, or a tag page's title. The name is canonicalised the way the
 * # menu does it and stored; a changed name renames the tag on every block
 * carrying it (C4), since renaming the row alone left them on the old name.
 * A rename the main process refuses (the name is another tag's) puts the old
 * name back: a half-renamed tag is two tags.
 *
 * `typed` and `atFocus` are the editor's text, which shows the name in its
 * display form (`displayTagName`). Returns the text the editor should show
 * now, or null when nothing changed.
 */
export async function commitTagName(blockId: string, typed: string, atFocus: string): Promise<string | null> {
  if (typed === atFocus) return null
  const canonical = canonicalTagName(typed)
  if (canonical === '') return null
  const before = canonicalTagName(atFocus)
  try {
    await rawLocalDataService.updateBlock(blockId, canonical, null)
    if (before !== '' && before !== canonical) {
      await localDataService.renameTag(before, canonical)
      // The typing that renamed it is the rename, and the two are one step.
      historyStore.replaceTyping(blockId, { kind: 'renameTag', blockId, before, after: canonical })
    }
    return displayTagName(canonical)
  } catch {
    if (before === '') return null
    await rawLocalDataService.updateBlock(blockId, before, null)
    return displayTagName(before)
  }
}
