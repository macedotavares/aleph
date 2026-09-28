import { useCallback, useEffect, useState } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { useSearchBlocks } from './useSearchBlocks.js'
import { useSearchTags } from './useSearchTags.js'
import { formatBlockLabel } from '../lib/calendar.js'
import { isModKey } from '../lib/keys.js'

// The `@`-mention and `#`-tag popups: their results, their selection, and the
// keys they capture.
//
// `useBlockEditor` already owns the QUERIES — it is what notices the `@` or
// `#` and tracks the text after it. What was duplicated is everything
// downstream: the two results hooks, the two selection indices with identical
// reset effects, and a ~35-line keydown branch that was byte-identical
// between `OutlineItem` and `PropertyValueOutlineItem`.
//
// Stage 4 of the tag & property outline program. It came out first, when the
// value cell was still a 1,269-line parallel renderer; that renderer has
// since folded into `OutlineItem`, so this has one caller again. It stays
// extracted because ~80 lines of popup state and key capture are worth
// naming on their own, not because two files still need it.
//
// `handlePopupKeys` returns true when it consumed the event, so a caller
// composes it with whatever else it handles:
//
//     const onKeyDown = (e) => {
//       if (popups.handlePopupKeys(e)) return
//       if (mySurfaceSpecificKeys(e)) return
//       handleKeyDown(e)
//     }
//
// Order is the contract: tags first, then mentions. `OutlineItem` runs a
// surface's own `onEditorKeyDown` after both — a property field's saved-value
// suggestions sit behind an open mention list, which is where they sat when
// the value cell owned its own editor.

export interface MentionTagPopups {
  mentionResults: BlockWithPlacement[]
  selectedMentionIndex: number
  setSelectedMentionIndex: (n: number) => void
  tagResults: string[]
  selectedTagIndex: number
  setSelectedTagIndex: (n: number) => void
  /** True when the event was consumed by one of the popups. */
  handlePopupKeys: (e: React.KeyboardEvent<HTMLDivElement>) => boolean
}

export function useMentionTagPopups({
  mentionQuery,
  tagQuery,
  insertMention,
  applyTagAndAdd,
  createTagFromQuery,
  createAndMentionBlock,
}: {
  mentionQuery: string | null
  tagQuery: string | null
  insertMention: (blockId: string, label: string) => void
  /** Apply an existing tag. Differs per surface — a value cell tags its own block. */
  applyTagAndAdd: (tag: string) => void | Promise<void>
  /** Create the tag the user has typed and apply it. */
  createTagFromQuery: () => void
  /** Cmd+Enter, or Enter with nothing highlighted: mint a block and mention it. */
  createAndMentionBlock: () => void | Promise<void>
}): MentionTagPopups {
  const mentionResults = useSearchBlocks(mentionQuery)
  const [selectedMentionIndex, setSelectedMentionIndex] = useState(0)
  useEffect(() => {
    setSelectedMentionIndex(mentionResults.length > 0 ? 0 : -1)
  }, [mentionResults])

  const { tags: tagResults } = useSearchTags(tagQuery)
  const [selectedTagIndex, setSelectedTagIndex] = useState(-1)
  useEffect(() => {
    setSelectedTagIndex(tagResults.length > 0 ? 0 : -1)
  }, [tagResults])

  const handlePopupKeys = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>): boolean => {
      if (tagQuery !== null) {
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          setSelectedTagIndex(i => Math.min(i + 1, tagResults.length - 1))
          return true
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          setSelectedTagIndex(i => Math.max(i - 1, -1))
          return true
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          if (selectedTagIndex === -1 || tagResults.length === 0) {
            createTagFromQuery()
          } else {
            const tag = tagResults[selectedTagIndex]
            if (tag) void applyTagAndAdd(tag)
          }
          return true
        }
        // Escape is deliberately NOT consumed: it bubbles to the editor's own
        // handler, which is what closes the tag query.
      }
      if (mentionQuery !== null) {
        if (e.key === 'Enter' && isModKey(e)) {
          e.preventDefault()
          void createAndMentionBlock()
          return true
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          setSelectedMentionIndex(i => Math.min(i + 1, mentionResults.length - 1))
          return true
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          setSelectedMentionIndex(i => Math.max(i - 1, -1))
          return true
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          if (selectedMentionIndex === -1) {
            void createAndMentionBlock()
          } else {
            const r = mentionResults[selectedMentionIndex]
            // Same label as a click on the suggestion (`MentionAutocomplete`).
            if (r) insertMention(r.block.id, formatBlockLabel(r.block.content, r.ancestors) || r.block.id.slice(0, 8))
          }
          return true
        }
      }
      return false
    },
    [
      tagQuery,
      tagResults,
      selectedTagIndex,
      applyTagAndAdd,
      createTagFromQuery,
      mentionQuery,
      mentionResults,
      selectedMentionIndex,
      insertMention,
      createAndMentionBlock,
    ],
  )

  return {
    mentionResults,
    selectedMentionIndex,
    setSelectedMentionIndex,
    tagResults,
    selectedTagIndex,
    setSelectedTagIndex,
    handlePopupKeys,
  }
}
