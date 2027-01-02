// The row's editor: code block, keys, selection mention, tag input and mention.
// Split out of OutlineItem.tsx (code health, CH3 step 4): the code is moved as it was.
import { useCodeBlock } from '../../hooks/useCodeBlock.js'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useBlockEditor } from '../../hooks/useBlockEditor.js'
import { canonicalTagName, displayTagName } from '@aleph/shared'
import { historyStore, flushTextEdit, attachToTextEdit } from '../../services/history/index.js'
import { localDataService, rawLocalDataService } from '../../services/local-data-service.js'
import { serializeEditorDOM } from '../../lib/editor-dom.js'
import { NO_INLINE_FORMULAS } from '../../lib/inline-formula-dom.js'
import { fieldChipKeyDown } from '../../lib/formula-field-edit.js'
import { fieldChipOpenKeyDown } from '../../lib/formula-field-open.js'
import { useFieldChipOpening } from '../../hooks/useFieldChipOpening.js'
import { useFormulaRow } from '../../hooks/useFormulaRow.js'
import { useRowIntoField } from '../../hooks/useRowIntoField.js'
import { useFormulaAssist } from '../../hooks/useFormulaAssist.js'
import { useInlineFormulas } from '../../hooks/useInlineFormulas.js'
import { shownFormula } from '../../lib/formula-text.js'
import { codeFromPrefix, unmakeEmptyCode } from '../../services/code-block.js'
import { useAutoRenamePills } from '../../hooks/useAutoRenamePills.js'
import { useShownLinks } from '../../hooks/useShownText.js'
import { useRemoteHeadsIn } from '../../hooks/useRemoteNode.js'
import { useRemoteRowText } from './useRowRemote.js'
import { asWebAddress, parseSoleLink } from '../../lib/render-links.js'
import { useSearchBlocksRead } from '../../hooks/useSearchBlocks.js'
import { firstActive } from '../../lib/near-rows.js'
import { useRequiredFieldPrompt } from '../../hooks/useRequiredFieldPrompt.js'
import { useTagBlocks } from '../../hooks/useTagBlocks.js'
import { useMentionTagPopups } from '../../hooks/useMentionTagPopups.js'
import { equalsMakesFormula, nameMakesFormula } from '@aleph/shared'
import { useOutlinerContext } from '../../contexts/OutlinerContext.js'
import { usePropertyDefinitionMode } from '../../contexts/PropertyDefinitionsContext.js'
import { useBuildsText } from '../../contexts/TagColorsContext.js'
import { editorTextOf } from '../../lib/built-row.js'
import type { OutlineItemProps } from './row-shared'
import type { useRowShape } from './useRowShape'
import type { useRowStructure } from './useRowStructure'
import type { useRowEnter } from './useRowEnter'
import type { useRowGestures } from './useRowGestures'
import { PROTECTED_IDS } from './row-shared'

export function useRowEditor(
  props: OutlineItemProps,
  fromShape: ReturnType<typeof useRowShape>,
  fromStructure: ReturnType<typeof useRowStructure>,
  fromEnter: ReturnType<typeof useRowEnter>,
  fromGestures: ReturnType<typeof useRowGestures>,
) {
  const { fieldHolderId, item, rowGestures } = props
  const {
    addTag,
    atKeyRow,
    atLibraryTop,
    closeTagInput,
    codeHeader,
    codeSource,
    decoration,
    divRef,
    effectiveCollapseKey,
    isCodeKind,
    isProcessing,
    isPropertyDefinition,
    isTagBlock,
    liveBlock,
    openNoteRef,
    refuseChange,
    rereadRowRef,
    ringBell,
    rowKey,
    tagInputTargetIds,
    taskActions,
    taskState,
    taskable,
  } = fromShape
  const ctx = useOutlinerContext()
  const { bump, ensureExpanded, fieldPicker, fieldPickerEnabled, isSearchKind } = fromStructure
  const { handleDuplicate, handleEnter, handleMultiLinePaste, handleRowsPaste } = fromEnter
  const {
    handleBackspaceEmpty,
    handleEnterEmpty,
    handleMergeWithNext,
    handleMergeWithPrev,
    handleShiftTab,
    handleTab,
    listingOnly,
    onDeleteRow,
    onEnterRow,
    onMoveDownRow,
    onMoveUpRow,
    onShiftEnterRow,
    refuseGesture,
    rowContextRef,
  } = fromGestures

  // A code block's colours, language and editor shape (C3).
  const codeLanguage = useCodeBlock(divRef, isCodeKind, codeHeader, codeSource.content)
  // A plain row in the tree can become one by typing ```; none in a shared node, which takes no change of kind yet.
  const canBecomeCode =
    refuseChange === undefined &&
    item.placement !== null &&
    decoration.editors &&
    decoration.contentCell === null &&
    (item.block.kind ?? null) === null &&
    !PROTECTED_IDS.has(item.block.id) &&
    !isTagBlock &&
    !isPropertyDefinition
  // And by typing `=`, one with no box (FX2), and a value of a property that
  // takes formulas (FX4); a formula row edits its formula. A name typed before
  // the `=` makes one too, on a row of the tree alone (#1511). Never a row right
  // under a definition: Set by · Formula alone makes the property's formula.
  const underDefinition = usePropertyDefinitionMode(props.parentBlockId === '' ? null : props.parentBlockId) !== null
  const { isFormula, formulaTyped, formula } = useFormulaRow({
    item,
    atKey: atKeyRow && liveBlock === null,
    canBecome: equalsMakesFormula({
      plainTreeRow: canBecomeCode,
      underDefinition,
      formulaValue: decoration.formulaValue === true,
      kind: item.block.kind ?? null,
      isTask: taskState !== null,
    }),
    canName: nameMakesFormula({ plainTreeRow: canBecomeCode, underDefinition, isTask: taskState !== null }),
    keepsKind: underDefinition,
    ring: ringBell,
    divRef,
    bump,
  })

  // `name::` typed first makes the row a field of its parent (docs/plans/ad-hoc-keys.md, step 2): a plain row
  // of the tree under a plain node, not a value, nor in a tag's Fields or Template, nor at the Library's top.
  const { parentBlockId, parentKind, parentIsCalendarBlock, parentPlacementId } = props
  const takesField =
    canBecomeCode &&
    taskState === null &&
    fieldHolderId === undefined &&
    rowGestures === undefined &&
    !atLibraryTop &&
    !underDefinition &&
    (parentKind ?? null) === null &&
    parentIsCalendarBlock !== true &&
    parentBlockId !== '' &&
    !PROTECTED_IDS.has(parentBlockId)
  const placement = item.placement
  const hasNote = (item.block.note ?? '') !== ''
  const fieldPlace = useMemo(
    () =>
      takesField && placement !== null
        ? {
            blockId: item.block.id,
            placementId: placement.id,
            position: placement.position,
            parentId: parentBlockId,
            parentPlacementId: parentPlacementId ?? undefined,
            hasNote,
          }
        : null,
    [takesField, placement, item.block.id, parentBlockId, parentPlacementId, hasNote],
  )
  const onFieldPrefix = useRowIntoField(fieldPlace)

  // A property's name draws `{=` as text and takes no chip (#1580), as a tag's does: set before the editor paints.
  useLayoutEffect(() => {
    if (isPropertyDefinition) divRef.current?.setAttribute(NO_INLINE_FORMULAS, '')
    else divRef.current?.removeAttribute(NO_INLINE_FORMULAS)
  }, [isPropertyDefinition, divRef])

  // A tag row's name when the user started editing it. On blur, a change is
  // a rename of the tag everywhere it is used, not just of this row.
  const nameAtFocusRef = useRef('')
  // Typed into since it took focus. An empty row is trashed on blur only when
  // the user emptied it, or it had no text to begin with.
  const editedSinceFocusRef = useRef(false)

  const {
    nameTaken,
    handleKeyDown,
    handleInput,
    handleBeforeInput,
    handleFocus,
    handleEditorBlur,
    handlePaste,
    handleFilePaste,
    handleCopy,
    handleCut,
    mentionQuery,
    mentionAnchor,
    insertMention,
    pickTypedReference,
    ignoreMention,
    tagQuery,
    tagWordStart,
    tagAnchor,
    applyTag,
    slashQuery,
    slashAnchor,
    removeSlashQuery,
    selectionMention,
    insertSelectionMention,
    linkSelectionToAddress,
    unlinkSelectionMention,
    closeSelectionMention,
  } = useBlockEditor({
    blockId: item.block.id,
    initialContent: isTagBlock ? displayTagName(item.block.content) : isFormula ? shownFormula(item.block.content) : editorTextOf(item.block),
    divRef,
    // A tag row draws its display name, and a formula its text at the workspace's marks (FX2); text a write
    // elsewhere gives the editor is drawn the same way, and taken as the name the row had at focus.
    shownText: isTagBlock ? displayTagName : isFormula ? shownFormula : undefined,
    onTextTaken: (text) => {
      nameAtFocusRef.current = text
    },
    // Tab, Shift+Tab and the two merges are deliberately NOT overridable:
    // there is no sensible field-level reading of "join this value to the
    // one above", and the tree versions already no-op without a placement.
    // A listing row with no gestures of its own refuses them all, with the
    // bell: `singleRow` takes Enter and pastes lines as text.
    onEnter: onEnterRow,
    holdSplitTail: rowGestures?.onEnter === undefined,
    onEnterEmpty: rowGestures?.onEnterEmpty ?? handleEnterEmpty,
    onShiftEnter: onShiftEnterRow,
    onAltEnter: () => {
      openNoteRef.current()
    },
    onBackspaceEmpty: rowGestures?.onBackspaceEmpty ?? (listingOnly ? refuseGesture : handleBackspaceEmpty),
    onMergeWithPrev: listingOnly ? refuseGesture : handleMergeWithPrev,
    onMergeWithNext: listingOnly ? refuseGesture : handleMergeWithNext,
    onTab: listingOnly ? refuseGesture : handleTab,
    onShiftTab: listingOnly ? refuseGesture : handleShiftTab,
    onMoveUp: listingOnly ? refuseGesture : onMoveUpRow,
    onMoveDown: listingOnly ? refuseGesture : onMoveDownRow,
    onMultiLinePaste: handleMultiLinePaste,
    // Rows go where a row can be typed: not at the Library's top, not in a
    // listing, not where the row has no place in the tree.
    onRowsPaste: atLibraryTop || listingOnly || !decoration.structural ? undefined : handleRowsPaste,
    onDuplicate: atLibraryTop || listingOnly || !decoration.structural ? undefined : handleDuplicate,
    singleRow: atLibraryTop || listingOnly,
    onToggleTask: taskActions.cmdEnter,
    onTaskPrefix: taskable && taskState === null && refuseChange === undefined ? taskActions.typedPrefix : undefined,
    onFieldPrefix,
    refuseTag: refuseChange,
    onSearchPrefix:
      !PROTECTED_IDS.has(item.block.id) && !isSearchKind && refuseChange === undefined
        ? async () => {
            await historyStore.batch(
              'search-prefix',
              async () => {
                await localDataService.setBlockKind(item.block.id, 'search')
                await localDataService.setSearchQuery(item.block.id, { filter: null })
                // The title stays empty: the editor draws UNTITLED_SEARCH_LABEL
                // in grey until the first key replaces it. The `?` was stripped
                // from the DOM on input; the store still holds it until this.
                await localDataService.updateBlock(item.block.id, '', null)
              },
              item.block.id,
            )
            // Force the row open so the SearchSetupPanel below it actually
            // renders without a click — pairs with the `searchpanel:` key
            // prefix that opens the panel itself by default.
            ensureExpanded(rowKey)
            bump()
          }
        : undefined,
    // Cmd+Shift+Backspace inside the editor → "delete this instance".
    // Reuses the same smart detach-or-trash logic as the right-click menu
    // and marquee Delete (handleDeleteBlock), so undo + focus restoration
    // are identical.
    onDeleteInstance: onDeleteRow,
    code: isCodeKind,
    codeLanguage: codeLanguage.id,
    // Cmd+Enter leaves a code block for a new row after it, as Enter at the
    // end of any row makes one.
    onCodeExit: () => {
      const code = divRef.current ? serializeEditorDOM(divRef.current) : ''
      if (rowGestures?.onEnter) void rowGestures.onEnter(code, '', rowContextRef.current)
      else void handleEnter(code, '', { below: true })
    },
    onCodeEmptyBackspace: () => {
      void unmakeEmptyCode(item.block.id).then(() => {
        bump()
      })
    },
    onCodePrefix: canBecomeCode
      ? async () => {
          await codeFromPrefix(item.block.id)
          bump()
        }
      : undefined,
    formulaTyped,
    formula,
    mentions: decoration.mentions,
    // A row of an outline: a paste that fills it marks it pasted (F6).
    origin: item.placement !== null ? (item.facts?.origin ?? null) : undefined,
  })

  useAutoRenamePills(divRef, item.block.id)
  // A pill to a row whose text holds a formula shows the formula's value (#1641).
  useShownLinks(divRef, editorTextOf(item.block))
  // A pill of a reference to another person's node draws the node's current name (docs/plans/n5-remote-nodes.md, D29).
  useRemoteHeadsIn(editorTextOf(item.block))
  // A row drawn for another person's node takes each new copy's text (D22).
  useRemoteRowText(divRef, item.block.id, item.block.content)
  // A formula in the sentence, its value on its chip (FX5): where the text takes mentions, and is no formula, code, tag's name or property's name (#1580).
  const { onInlineFormulaKeyDown, inlineAssist } = useInlineFormulas({
    divRef,
    blockId: item.block.id,
    content: editorTextOf(item.block),
    facts: item.facts?.inline,
    on: decoration.mentions && !isFormula && !isCodeKind && !isTagBlock && !isPropertyDefinition,
    editable: decoration.editors && !ctx.readOnly,
  })
  // The formula picker and the signature (FX3): a store per formula editor, its keys asked first.
  // Under a tag whose formula builds its rows' text, the first formula row is that formula; the picker's words then leave out what it refuses (backlog #31, D2).
  const titleFormula = useBuildsText(isFormula ? parentBlockId : null)
  const { formulaAssist: rowAssist, onFormulaKeyDown } = useFormulaAssist(divRef, item.block.id, isFormula && decoration.editors && !ctx.readOnly, titleFormula)
  // A reference's chip opens in place on a double press (backlog #1640).
  useFieldChipOpening(divRef, decoration.editors && !ctx.readOnly)
  // A sentence's open formula has the popups a formula row has: one row holds one or the other.
  const formulaAssist = rowAssist ?? inlineAssist

  // Selection-mention: separate search filter from the locked label so the
  // user can refine the suggestion list without changing what the pill says.
  const [selectionSearchQuery, setSelectionSearchQuery] = useState('')
  const [selectedSelectionMentionIndex, setSelectedSelectionMentionIndex] = useState(0)
  // A selection inside a web link opens on the link's address.
  useEffect(() => {
    if (selectionMention === null) {
      setSelectionSearchQuery('')
      setSelectedSelectionMentionIndex(0)
    } else if (selectionMention.href !== undefined) {
      setSelectionSearchQuery(selectionMention.href)
    }
  }, [selectionMention])
  // A web address typed or pasted in the search is a link to it, not a search.
  const selectionAddress = selectionMention === null ? null : asWebAddress(selectionSearchQuery)
  const selectionEffectiveQuery = selectionMention === null || selectionAddress !== null ? null : selectionSearchQuery.trim() || selectionMention.label
  const { results: selectionMentionResults, answeredFor: selectionAnsweredFor } = useSearchBlocksRead(selectionEffectiveQuery, item.block.id)
  useEffect(() => {
    // The first row found as typed; none when every row was found by what was
    // typed may have meant (S5): Enter then makes the node, as with no row.
    setSelectedSelectionMentionIndex(firstActive(selectionMentionResults.map((r) => ({ near: r.near !== undefined }))))
  }, [selectionMentionResults])

  const createAndSelectionMention = useCallback(async () => {
    if (selectionMention === null) return
    const label = selectionMention.label
    // A link target with no place: the Library files it (O7). It goes with
    // the mention on undo, a part of the typing that made it: attached once
    // the pill is in, when the row has its focus back from the popup.
    const newBlock = await rawLocalDataService.createLinkTarget(label)
    insertSelectionMention(newBlock.block.id, label)
    attachToTextEdit(item.block.id, { kind: 'createBlock', blockId: newBlock.block.id })
  }, [item.block.id, selectionMention, insertSelectionMention])

  const onSelectSelectionMention = useCallback(
    (id: string) => {
      if (selectionMention === null) return
      insertSelectionMention(id, selectionMention.label)
    },
    [selectionMention, insertSelectionMention],
  )

  // A tag that leaves a required field empty opens this row and sends the
  // caret to the field (Stage 6). Only where the row shows the block's
  // Properties: elsewhere there is no field to send it to.
  const { promptAfterTag } = useRequiredFieldPrompt()
  const { tagBlocks } = useTagBlocks()
  const promptRequired = useCallback(
    (tag: string | null) => {
      if (tag === null || !decoration.belowSlots.includes('properties')) return
      void promptAfterTag(item.block.id, tag, {
        collapseKey: effectiveCollapseKey,
        placementId: item.placement?.id,
      })
    },
    [promptAfterTag, decoration.belowSlots, item.block.id, effectiveCollapseKey, item.placement?.id],
  )

  // The tag input gives the caret back to the row it was opened for as it
  // closes by a key or a pick: with nothing focused, typing went nowhere, and
  // quick capture's draft took no more keys (2026-10-11). A selection keeps
  // its rows selected; a click away leaves the focus where it went.
  const giveCaretBackFromTagInput = useCallback(() => {
    const targets = tagInputTargetIds
    if (targets !== null && targets.length > 1) return
    ctx.requestFocus(item.block.id)
  }, [tagInputTargetIds, ctx, item.block.id])

  const applyTagInputResult = useCallback(
    (tag: string) => {
      const targets = tagInputTargetIds
      // Several blocks (a selection), or one that is not this row's own block
      // (the target of a link-only row, see `openTagInputOnPillTarget`).
      if (targets && (targets.length > 1 || targets[0] !== item.block.id)) {
        void tagBlocks(targets, tag)
      } else {
        void addTag(tag).then(promptRequired)
      }
      giveCaretBackFromTagInput()
      closeTagInput()
    },
    [addTag, tagInputTargetIds, item.block.id, closeTagInput, tagBlocks, promptRequired, giveCaretBackFromTagInput],
  )

  const applyTagAndAdd = useCallback(
    async (tag: string) => {
      isProcessing.current = true
      try {
        applyTag(tag)
        // Text typed before the `#` is a step of its own, before the tag's.
        flushTextEdit()
        // With the query gone, a row that is only a link stands for its target
        // (a mention just made): the tag goes there, as `#` on a pill does.
        // Removing the query fires no input event, so the row re-reads itself.
        rereadRowRef.current()
        const link = divRef.current ? parseSoleLink(serializeEditorDOM(divRef.current)) : null
        if (link != null && link.id !== item.block.id) {
          await historyStore.batch('add-tag-to-link-target', () => localDataService.addTag(link.id, tag), link.id)
          bump()
          return
        }
        promptRequired(await addTag(tag))
      } finally {
        requestAnimationFrame(() => {
          isProcessing.current = false
        })
      }
    },
    [applyTag, addTag, promptRequired, item.block.id, bump, divRef, isProcessing, rereadRowRef],
  )

  const createTagFromQuery = useCallback(() => {
    if (tagQuery === null) return
    const tag = canonicalTagName(tagQuery)
    if (!tag) return
    void applyTagAndAdd(tag)
  }, [tagQuery, applyTagAndAdd])

  // A mention goes in with no input event, so the row re-reads itself: a
  // value cell's list went on filtering on the `@query` it replaced.
  const insertMentionAndReread = useCallback(
    (id: string, label: string) => {
      insertMention(id, label)
      rereadRowRef.current()
    },
    [insertMention, rereadRowRef],
  )

  const createAndMentionBlock = useCallback(async () => {
    if (mentionQuery === null) return
    // The name typed, without the whitespace around it, which stays text.
    const label = mentionQuery.trim() || 'Untitled'
    // A link target with no place: the Library files it (O7). It goes with
    // the mention on undo, a part of the typing that made it.
    const newBlock = await rawLocalDataService.createLinkTarget(label)
    insertMentionAndReread(newBlock.block.id, label)
    attachToTextEdit(item.block.id, { kind: 'createBlock', blockId: newBlock.block.id })
  }, [item.block.id, mentionQuery, insertMentionAndReread])

  // Tag and mention popups: results, selection and key capture, shared with
  // the value cell through `useMentionTagPopups`. What is left here is the
  // composition — popups first, then the editor's own keys.
  const { mentionResults, pickMention, slashResults, selectedSlashIndex, pickSlash, selectedMentionIndex, tagResults, selectedTagIndex, handlePopupKeys } =
    useMentionTagPopups({
      blockId: item.block.id,
      ...(fieldHolderId !== undefined ? { alsoLeaveOut: fieldHolderId } : {}),
      mentionQuery,
      tagQuery,
      tagWordStart,
      insertMention: insertMentionAndReread,
      insertReference: pickTypedReference,
      applyTagAndAdd,
      createTagFromQuery,
      createAndMentionBlock,
      slashQuery,
      removeSlashQuery,
    })

  const handleKeyDownWithMention = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      // The mention and tag popups first, then the surface's own, then the
      // editor. A property value's saved-value suggestions sat exactly here
      // before the fold: behind an open mention list, ahead of plain typing.
      const el = divRef.current
      if ((el !== null && fieldChipOpenKeyDown(el, e)) || onFormulaKeyDown(e) || onInlineFormulaKeyDown(e) || (el !== null && fieldChipKeyDown(el, e))) return
      if (fieldPickerEnabled && e.key === 'Escape') fieldPicker.dismiss()
      if (handlePopupKeys(e)) return
      if (rowGestures?.onEditorKeyDown?.(e, rowContextRef.current)) return
      if (fieldPickerEnabled && fieldPicker.onKeyDown(e, rowContextRef.current)) return
      void handleKeyDown(e)
    },
    [rowGestures, handlePopupKeys, handleKeyDown, fieldPickerEnabled, fieldPicker, rowContextRef, onFormulaKeyDown, onInlineFormulaKeyDown, divRef],
  )

  return {
    applyTagAndAdd,
    applyTagInputResult,
    closeSelectionMention,
    codeLanguage,
    createAndMentionBlock,
    createAndSelectionMention,
    createTagFromQuery,
    editedSinceFocusRef,
    formulaAssist,
    giveCaretBackFromTagInput,
    handleBeforeInput,
    handleCopy,
    handleCut,
    handleEditorBlur,
    handleFilePaste,
    handleFocus,
    handleInput,
    handleKeyDownWithMention,
    handlePaste,
    ignoreMention,
    isFormula,
    keepsEmptied: isFormula && underDefinition,
    linkSelectionToAddress,
    mentionAnchor,
    mentionQuery,
    mentionResults,
    nameAtFocusRef,
    nameTaken,
    onSelectSelectionMention,
    pickMention,
    pickSlash,
    selectedMentionIndex,
    selectedSelectionMentionIndex,
    selectedSlashIndex,
    selectedTagIndex,
    selectionAddress,
    selectionMention,
    selectionMentionResults,
    selectionMentionBehind: selectionEffectiveQuery !== null && selectionAnsweredFor !== selectionEffectiveQuery,
    selectionSearchQuery,
    setSelectedSelectionMentionIndex,
    setSelectionSearchQuery,
    slashAnchor,
    slashQuery,
    slashResults,
    tagAnchor,
    tagQuery,
    tagResults,
    unlinkSelectionMention,
  }
}
