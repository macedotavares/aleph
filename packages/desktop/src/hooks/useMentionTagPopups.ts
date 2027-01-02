import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchBlocksRead } from './useSearchBlocks.js'
import { useHeldPick, type PickKey } from './useHeldPick.js'
import { useTagMatches } from './useTagMatches.js'
import { isModKey } from '../lib/keys.js'
import { firstMentionRow, mentionRows, type MentionRow } from '../lib/mention-rows.js'
import { localDataService } from '../services/local-data-service.js'
import { noteLinkTags } from '../lib/link-tags.js'
import { matchActions, type PaletteAction } from '../lib/actions.js'
import { readActions } from '../lib/action-registry.js'
import { refreshGraphMembership, useGraphMembershipVersion } from './useGraphMembership.js'
import { enterTakesTag } from '../lib/trigger-query.js'
import { useReadingOn } from './useRemoteNode.js'
import { nowDate } from '@aleph/shared'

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
  /** The @ menu's rows: a node's own, then one per other name that matched. */
  mentionResults: MentionRow[]
  /** Link a row: its node, or its date's day, made if needed. */
  pickMention: (row: MentionRow) => Promise<void>
  selectedMentionIndex: number
  setSelectedMentionIndex: (n: number) => void
  tagResults: string[]
  selectedTagIndex: number
  setSelectedTagIndex: (n: number) => void
  /** The row's actions a `/` query matches (K1); empty while the menu is shut. */
  slashResults: PaletteAction[]
  selectedSlashIndex: number
  setSelectedSlashIndex: (n: number) => void
  /** Take the `/query` out and run the action. */
  pickSlash: (action: PaletteAction) => void
  /** True when the event was consumed by one of the popups. */
  handlePopupKeys: (e: React.KeyboardEvent<HTMLDivElement>) => boolean
}

export function useMentionTagPopups({
  blockId,
  alsoLeaveOut,
  mentionQuery,
  tagQuery,
  tagWordStart = true,
  insertMention,
  insertReference,
  applyTagAndAdd,
  createTagFromQuery,
  createAndMentionBlock,
  slashQuery = null,
  removeSlashQuery = () => {},
}: {
  /** The row being typed in: never a result of its own @ menu. */
  blockId: string
  /** The block whose field the row is a value of: left out of the menu's list too. */
  alsoLeaveOut?: string
  mentionQuery: string | null
  tagQuery: string | null
  /** Whether the `#` starts a word (`TriggerQuery.wordStart`): its menu's first highlight hangs on it. */
  tagWordStart?: boolean
  insertMention: (blockId: string, label: string) => void
  /** The `@` list's row for a typed reference: the typed form, read as a pasted one is (docs/plans/n5-remote-nodes.md, 4.1). */
  insertReference: (typed: string) => void
  /** Apply an existing tag. Differs per surface — a value cell tags its own block. */
  applyTagAndAdd: (tag: string) => void | Promise<void>
  /** Create the tag the user has typed and apply it. */
  createTagFromQuery: () => void
  /** Cmd+Enter, or Enter with nothing highlighted: mint a block and mention it. */
  createAndMentionBlock: () => void | Promise<void>
  /** The `/` query (K1), and how its text goes before an action runs. */
  slashQuery?: string | null
  removeSlashQuery?: () => void
}): MentionTagPopups {
  // With nothing typed after the `@`, the nodes edited last (the other node
  // pickers' list); a typed character searches as before.
  const leftOut = useMemo(() => (alsoLeaveOut === undefined ? [blockId] : [blockId, alsoLeaveOut]), [blockId, alsoLeaveOut])
  const { results: found, answeredFor } = useSearchBlocksRead(mentionQuery, leftOut, true)
  // With reading on, a query that is the typed form of another person's node puts its row first.
  const reading = useReadingOn()
  const mentionResults = useMemo(() => mentionRows(found, mentionQuery, nowDate(), reading), [found, mentionQuery, reading])

  // A row's link: its node, or a date's day, made first when it has none yet.
  // The node's tags come with the row, so the link draws its tint at once
  // (`lib/link-tags.ts`).
  const pickMention = useCallback(
    async (row: MentionRow) => {
      if (row.remote !== undefined) {
        insertReference(`@${row.remote.handle}@${row.remote.domain}/${row.remote.id}`)
        return
      }
      if (row.result !== null) {
        noteLinkTags({ [row.result.block.id]: row.result.tags ?? [] })
        insertMention(row.result.block.id, row.label); return
      }
      if (row.day === undefined) return
      const path = await localDataService.getOrCreateDate(row.day.y, row.day.m, row.day.d)
      insertMention(path.dayId, row.label)
    },
    [insertMention, insertReference],
  )
  const [selectedMentionIndex, setSelectedMentionIndex] = useState(0)
  useEffect(() => {
    // Nothing typed after the `@`: Enter creates, as with an empty list
    // before the recent nodes came; ↓ reaches them.
    setSelectedMentionIndex(mentionQuery === '' ? -1 : firstMentionRow(mentionResults))
  }, [mentionResults, mentionQuery])

  // The palette's actions on the row (K1, docs/plans/command-palette.md),
  // read while the row holds the caret. None matching, the menu stays shut
  // and the keys stay the row's.
  // The graph's membership is read as the menu opens; the list follows it.
  const slashOpen = slashQuery !== null
  useEffect(() => {
    if (slashOpen) void refreshGraphMembership([blockId])
  }, [slashOpen, blockId])
  const membership = useGraphMembershipVersion(slashOpen)
  const slashResults = useMemo(
    // By the search rule's match alone (S5): with none, the menu stays shut
    // and Enter is the row's.
    () => (slashQuery === null ? [] : matchActions(readActions(['Row', 'Text']), slashQuery, 0).slice(0, 12)),
    // `membership` changes what the row's entries offer.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- membership changes what the row's entries offer
    [slashQuery, membership],
  )
  const [selectedSlashIndex, setSelectedSlashIndex] = useState(0)
  useEffect(() => { setSelectedSlashIndex(0) }, [slashResults])
  const pickSlash = useCallback(
    (action: PaletteAction) => {
      removeSlashQuery()
      requestAnimationFrame(() => { action.run() })
    },
    [removeSlashQuery],
  )

  const { tagResults, tagsBehind, enterTag, selectedTagIndex, setSelectedTagIndex } = useTagMatches(tagQuery, tagWordStart)

  // What a key does to the menu that is open: false when it is the row's, and
  // a promise when the pick takes a while.
  const popupKey = useCallback(
    (e: PickKey | React.KeyboardEvent<HTMLDivElement>): boolean | Promise<unknown> => {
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
          // Nothing typed and nothing highlighted (a `#` inside a word, "C#"):
          // the row's Enter, the `#` as text (`enterTakesTag`).
          if (!enterTakesTag(tagQuery, selectedTagIndex)) return false
          e.preventDefault()
          return Promise.resolve(enterTag(applyTagAndAdd, createTagFromQuery))
        }
        // Escape is deliberately NOT consumed: it bubbles to the editor's own
        // handler, which is what closes the tag query.
      }
      if (slashResults.length > 0) {
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          setSelectedSlashIndex(i => Math.min(i + 1, slashResults.length - 1))
          return true
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          setSelectedSlashIndex(i => Math.max(i - 1, 0))
          return true
        }
        if (e.key === 'Enter' && !isModKey(e)) {
          e.preventDefault()
          const action = slashResults[selectedSlashIndex]
          if (action) pickSlash(action)
          return true
        }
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
          if (selectedMentionIndex === -1) return Promise.resolve(createAndMentionBlock())
          const row = mentionResults[selectedMentionIndex]
          // Same label as a click on the suggestion (`MentionAutocomplete`).
          return row ? pickMention(row) : true
        }
      }
      return false
    },
    [
      tagQuery,
      tagResults,
      selectedTagIndex,
      setSelectedTagIndex,
      enterTag,
      applyTagAndAdd,
      createTagFromQuery,
      mentionQuery,
      mentionResults,
      selectedMentionIndex,
      pickMention,
      createAndMentionBlock,
      slashResults,
      selectedSlashIndex,
      pickSlash,
    ],
  )

  // An Enter or an arrow before the list answers for what is typed waits for
  // it (`useHeldPick`). Cmd+Enter in the @ menu makes a node whatever the
  // list holds, so it goes at once.
  const mentionBehind = mentionQuery !== null && mentionQuery !== '' && answeredFor !== mentionQuery
  const hold = useHeldPick({ query: tagQuery ?? mentionQuery, behind: tagsBehind || mentionBehind, onKey: popupKey })
  const handlePopupKeys = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>): boolean => {
      const creates = tagQuery === null && e.key === 'Enter' && isModKey(e)
      if ((tagQuery !== null || mentionQuery !== null) && !creates && hold(e)) return true
      return popupKey(e) !== false
    },
    [tagQuery, mentionQuery, hold, popupKey],
  )

  return {
    mentionResults,
    pickMention,
    selectedMentionIndex,
    setSelectedMentionIndex,
    tagResults,
    selectedTagIndex,
    setSelectedTagIndex,
    slashResults,
    selectedSlashIndex,
    setSelectedSlashIndex,
    pickSlash,
    handlePopupKeys,
  }
}
