import { useCallback, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { LIBRARY_BLOCK_ID, TAGS_BLOCK_ID, type Placement, type TagUsage, canonicalTagName, displayTagName } from '@aleph/shared'
import { ConfirmDialog } from '../components/ConfirmDialog.js'
import { PickerPopover, type PickerItem } from '../components/picker/PickerPopover.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { contentToPlainText } from '../lib/render-links.js'
import { maybeCollapseWrapper } from '../lib/wrapper-collapse.js'
import {
  historyStore,
  recordDeleteRendering,
  recordDeleteTag,
  recordReplaceTag,
  recordDissolveLibraryNode,
} from '../services/history/index.js'
import { localDataService } from '../services/local-data-service.js'
import { useLibraryDissolve } from './useLibraryDissolve.js'

/** One rendering of a block, as much as deleting it needs. */
export interface RenderingToDelete {
  blockId: string
  /** The block's text. For a tag block, the tag's name. */
  content: string
  placement: Placement
  /** The block this rendering sits under, as the surface renders it. */
  parentBlockId: string
  /** For collapsing a sole-link wrapper parent the delete leaves empty. */
  parentPlacementId: string | null
  grandparentBlockId: string | null
  /** The block's tags, whose listings drop the entry. */
  tags: string[]
}

/**
 * What "Delete block" means for one rendering, for every surface that offers
 * it: an outline row, and a hoisted title standing for its row in the parent
 * view.
 *
 * - The main process decides the rest (`deleteRendering`, O7): another
 *   place remains, or the node is tagged, or a property value uses it →
 *   only this placement goes; otherwise the node is trashed.
 * - A top-level Library row deletes the node, and what used it keeps plain
 *   text (`useLibraryDissolve`); it asks first when anything does.
 * - A tag block deletes the TAG: it is stripped from every block carrying
 *   it. Trashing only the heading left the loader to recreate the tag on the
 *   next sync. That destroys something the user cannot see from here, so it
 *   asks first, through the dialog this hook returns.
 *
 * `deleteRendering` resolves `'deleted'` once the delete has landed, or
 * `'confirming'` when it opened a dialog. `onDeleted` runs after either
 * path completes, the dialog paths included.
 */
export function useDeleteRendering(onDeleted?: () => void): {
  deleteRendering: (r: RenderingToDelete) => Promise<'deleted' | 'confirming'>
  confirmDialog: ReactNode
} {
  const { bump } = useDataVersion()
  // Set when the user asked to delete a tag and has not yet answered for it.
  const [pendingTagDelete, setPendingTagDelete] = useState<{ tag: string; usage: TagUsage } | null>(null)
  const { requestDissolve, confirmDialog: libraryDialog } = useLibraryDissolve()

  const deleteRendering = useCallback(async (r: RenderingToDelete): Promise<'deleted' | 'confirming'> => {
    if (r.placement.parentId === TAGS_BLOCK_ID) {
      const usage = await localDataService.getTagUsage(r.content)
      setPendingTagDelete({ tag: r.content, usage })
      return 'confirming'
    }
    const refresh = () => {
      // Refresh per-tag listings so a delete from a tag-page row removes the
      // entry without a manual reload.
      const tagTopics = r.tags.map((t) => `blocks-by-tag:${t}`)
      bump([`children:${r.parentBlockId}`, `block:${r.blockId}`, ...tagTopics])
      onDeleted?.()
    }
    if (r.placement.parentId === LIBRARY_BLOCK_ID) {
      const outcome = await requestDissolve([r.blockId], [contentToPlainText(r.content)], async () => {
        await historyStore.batch('delete-block', () => recordDissolveLibraryNode(r.blockId), r.blockId)
        refresh()
      })
      return outcome === 'done' ? 'deleted' : 'confirming'
    }
    await historyStore.batch('delete-block', async () => {
      await recordDeleteRendering(r.placement.id, r.blockId, r.parentBlockId, r.placement.position)
      await maybeCollapseWrapper(r.parentBlockId, r.parentPlacementId, r.grandparentBlockId, bump)
    }, r.blockId)
    refresh()
    return 'deleted'
  }, [bump, onDeleted, requestDissolve])

  // A tag in use can go to another in its place (docs/plans/tag-deletion.md,
  // Replace with another tag): picked here, the confirm replaces.
  const [replaceWith, setReplaceWith] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)
  const replaceRef = useRef<HTMLButtonElement>(null)
  const closeTagDialog = () => {
    setPendingTagDelete(null)
    setReplaceWith(null)
    setPicking(false)
  }
  const loadReplacements = async (query: string): Promise<PickerItem[]> => {
    if (pendingTagDelete === null) return []
    const old = pendingTagDelete.tag
    const names = (await localDataService.searchTags(query.trim())).filter((t) => t !== old)
    const items: PickerItem[] = names.map((t) => ({ id: `tag:${t}`, label: `#${displayTagName(t)}` }))
    const typed = canonicalTagName(query)
    if (typed !== '' && typed !== old && !names.includes(typed)) {
      items.push({ id: `create:${typed}`, label: `Create #${displayTagName(typed)}` })
    }
    return items
  }

  const confirmDialog = pendingTagDelete && (
    <ConfirmDialog
      title={
        replaceWith === null
          ? `Delete #${displayTagName(pendingTagDelete.tag)}?`
          : `Replace #${displayTagName(pendingTagDelete.tag)} with #${displayTagName(replaceWith)}?`
      }
      body={
        replaceWith === null
          ? <TagDeleteWarning tag={pendingTagDelete.tag} usage={pendingTagDelete.usage} />
          : <TagReplaceWarning tag={pendingTagDelete.tag} next={replaceWith} usage={pendingTagDelete.usage} />
      }
      confirmLabel={replaceWith === null ? 'Delete tag' : `Replace with #${displayTagName(replaceWith)}`}
      destructive={replaceWith === null}
      other={
        pendingTagDelete.usage.blockCount + pendingTagDelete.usage.searchNodeCount + pendingTagDelete.usage.extendedByCount > 0 ? (
          <>
            <button
              ref={replaceRef}
              type="button"
              className="btn"
              aria-haspopup="listbox"
              onClick={() => setPicking((p) => !p)}
            >
              {replaceWith === null ? 'Replace with…' : 'Another tag…'}
            </button>
            {picking && (
              <PickerPopover
                anchorEl={replaceRef.current}
                trigger={replaceRef.current}
                load={loadReplacements}
                isSelected={(item) => replaceWith !== null && item.id === `tag:${replaceWith}`}
                onPick={(item) => {
                  setPicking(false)
                  setReplaceWith(item.id.slice(item.id.indexOf(':') + 1))
                }}
                onClose={() => setPicking(false)}
                placeholder="search or create a tag"
                emptyText="No other tags. Type a name to create one."
              />
            )}
          </>
        ) : undefined
      }
      onCancel={closeTagDialog}
      onConfirm={() => {
        const tag = pendingTagDelete.tag
        const next = replaceWith
        closeTagDialog()
        void (next === null ? recordDeleteTag(tag) : recordReplaceTag(tag, next)).then(() => {
          bump()
          onDeleted?.()
        })
      }}
    />
  )

  return { deleteRendering, confirmDialog: confirmDialog || libraryDialog }
}

/**
 * What replacing a tag does, in sentences: its blocks take the other, the
 * searches and the tags that named it name the other, and its template rows
 * nobody edited go with it.
 */
function TagReplaceWarning({ tag, next, usage }: { tag: string; next: string; usage: TagUsage }) {
  const { blockCount, searchNodeCount, extendedByCount } = usage
  const name = `#${displayTagName(next)}`
  const clauses: ReactNode[] = []
  if (blockCount > 0) {
    clauses.push(
      <span key="blocks">
        Its <strong>{blockCount} {blockCount === 1 ? 'block takes' : 'blocks take'}</strong> {name}
      </span>,
    )
  }
  if (searchNodeCount > 0) {
    clauses.push(
      <span key="searches">
        <strong>{searchNodeCount} {searchNodeCount === 1 ? 'search node filters' : 'search nodes filter'}</strong> on {name} now
      </span>,
    )
  }
  if (extendedByCount > 0) {
    clauses.push(
      <span key="extends">
        <strong>{extendedByCount} {extendedByCount === 1 ? 'tag extends' : 'tags extend'}</strong> {name} now
      </span>,
    )
  }
  return (
    <>
      {clauses.length > 0 && (
        <p>
          {clauses.map((c, i) => (
            <span key={i}>
              {i > 0 && '; '}
              {c}
            </span>
          ))}
          .
        </p>
      )}
      <p>
        #{displayTagName(tag)} is deleted. Its fields that {name} binds keep their values; the others stay as plain
        fields. Its template rows go where nobody edited them.
      </p>
    </>
  )
}

/**
 * What deleting a tag costs, in sentences.
 *
 * Both counts appear because they are affected differently: the blocks lose
 * the tag, the search nodes keep a filter naming a tag nothing carries and go
 * on returning nothing until someone edits them. A zero drops its clause
 * entirely — "It is on 0 blocks" is a sentence about nothing.
 */
function TagDeleteWarning({ tag, usage }: { tag: string; usage: TagUsage }) {
  const { blockCount, searchNodeCount, extendedByCount } = usage
  const clauses: ReactNode[] = []
  if (blockCount > 0) {
    clauses.push(
      <span key="blocks">
        It is on <strong>{blockCount} {blockCount === 1 ? 'block' : 'blocks'}</strong>
      </span>,
    )
  }
  if (searchNodeCount > 0) {
    clauses.push(
      <span key="searches">
        <strong>{searchNodeCount} {searchNodeCount === 1 ? 'search node' : 'search nodes'}</strong>
        {' '}filter on it
      </span>,
    )
  }
  if (extendedByCount > 0) {
    clauses.push(
      <span key="extends">
        <strong>{extendedByCount} {extendedByCount === 1 ? 'tag extends' : 'tags extend'}</strong> it
      </span>,
    )
  }
  return (
    <>
      {clauses.length > 0 && (
        <p>
          {clauses.map((c, i) => (
            <span key={i}>
              {i > 0 && ', and '}
              {c}
            </span>
          ))}
          .
        </p>
      )}
      <p>
        {clauses.length === 0
          ? `Nothing carries #${tag}.`
          : 'The tag is removed everywhere. Property values are kept.'}
      </p>
      {searchNodeCount > 0 && (
        <p>Those searches will stop matching until you edit them.</p>
      )}
      {extendedByCount > 0 && (
        // T7: what they inherited from it goes with it.
        <p>{extendedByCount === 1 ? 'That tag loses' : 'Those tags lose'} the fields it gave them. Their template rows stay.</p>
      )}
    </>
  )
}
