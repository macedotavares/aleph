import { canonicalTagName, displayTagName } from '@aleph/shared'
import { localDataService, rawLocalDataService } from './local-data-service.js'
import { historyStore } from './history/index.js'
import { recordReplaceTag } from './history/record.js'
import { askTagJoin } from '../lib/tag-join.js'

/** The main process's refusal of a tag name another tag has (`updateBlock`). */
const TAG_NAME_TAKEN = /Tag ".*" already exists/

/**
 * A tag's name, once the user leaves the text it was typed in: a row in the
 * Tags outline, or a tag page's title. The name is canonicalised the way the
 * # menu does it and stored; a changed name renames the tag on every block
 * carrying it (C4), since renaming the row alone left them on the old name.
 * A name another tag has asks first whether to join them (your answer of
 * 2026-11-18): joined, that tag's rows take this one, which then takes the
 * name, keeping its colour, fields and what Aleph uses it for, in one undo
 * step. Not joined, or a rename the main process refuses otherwise, puts the
 * old name back: a half-renamed tag is two tags.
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
  } catch (err) {
    if (before === '') return null
    if (before !== canonical && TAG_NAME_TAKEN.test(String(err))) {
      const rows = (await localDataService.getTagUsage(canonical).catch(() => /* why: no usage count, so the join is asked with none. */ null))?.blockCount ?? 0
      if (await askTagJoin({ from: before, into: canonical, rows })) {
        await joinOnRename(blockId, before, canonical)
        return displayTagName(canonical)
      }
    }
    // why: back to the name it had, as if never typed: the typing leaves no step.
    await rawLocalDataService.updateBlock(blockId, before, null)
    historyStore.dropTyping(blockId)
    return displayTagName(before)
  }
}

/**
 * `before`, the tag `blockId` is, joined into `after`, another tag's name:
 * that tag is replaced with this one (its rows take it, and it goes to the
 * Trash), then this one takes its name. One undo step, the typing that named
 * it included; its undo renames this tag back first, then brings the other
 * back as it was.
 */
async function joinOnRename(blockId: string, before: string, after: string): Promise<void> {
  historyStore.dropTyping(blockId)
  await historyStore.batch(
    'joinTag',
    async () => {
      // The typing left the tag's block on part of the new name ("luga"):
      // it takes its own name back first, so the replace finds it by that
      // name. Found by no name, the replace made a second tag of the new
      // name (your two #lugar, 2026-11-18).
      await rawLocalDataService.updateBlock(blockId, before, null)
      await recordReplaceTag(after, before)
      await rawLocalDataService.updateBlock(blockId, after, null)
      await localDataService.renameTag(before, after)
      historyStore.run({ kind: 'renameTag', blockId, before, after }, blockId)
    },
    blockId,
  )
}
