import { HiddenRows, useRowList, useRowStop } from '../contexts/RowsModelContext.js'
import { useSelectionContext } from '../contexts/SelectionContext.js'
import { RANK } from '../lib/visible-rows.js'
import { definitionRows, useOwnRowsArrive } from '../lib/definition-rows.js'
import { usePropertyDefinitionMode } from '../contexts/PropertyDefinitionsContext.js'
import React, { Fragment, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useHistory, useHistoryInView } from '../contexts/HistoryContext.js'
import { HistoryBar } from './HistoryBar.js'
import { AnimatePresence, LayoutGroupContext, motion } from 'motion/react'
import { formatOrgFileLink, generateKeyBetween, isSchemaContainerKind, noterPage, QUOTE_KIND, calendarLabel, dateBlockLabel, readMonthHeading, ANCHOR_BLOCK_IDS, DAYS_BLOCK_ID, FIELDS_KIND, LIBRARY_BLOCK_ID, MONTH_NAMES, NO_VIEW, TAGS_BLOCK_ID, isRestingView, TRAIL_KIND, canonicalTagName, displayTagName, type BlockWithPlacement } from '@aleph/shared'
import { tween } from '../lib/motion.js'
import { resultLayoutScope } from '../lib/row-layout-group.js'
import { morphOrigin, recordMorphOrigin, rekeyMorphOrigin } from '../lib/hoist-morph.js'
import { listEnd, useChildren } from '../hooks/useChildren.js'
import { ListFilterContext } from '../contexts/ListFilterContext.js'
import { useBlock } from '../hooks/useBlock.js'
import { useOutsideText } from '../hooks/useOutsideText.js'
import { useBlockDecoration } from '../hooks/useBlockDecoration.js'
import { usePrefetchPage } from '../hooks/usePrefetchPage.js'
import { useSearchQuery } from '../hooks/useSearchQuery.js'
import { useSearchResults } from '../hooks/useSearchResults.js'
import { BlockPropertiesSection } from './BlockPropertiesSection.js'
import { SearchSetupPanel } from './SearchSetupPanel.js'
import type { ActivityVia, CalendarDay, SearchQuery } from '@aleph/shared'
import { useDataVersion, useTopicVersion } from '../contexts/DataVersion.js'
import { getMadeIn } from '../lib/ipc.js'
import { localDataService, rawLocalDataService } from '../services/local-data-service.js'
import { useAutoLinkClick } from '../hooks/useAutoLinkClick.js'
import { useLinkClickHoist } from '../hooks/useLinkClickHoist.js'
import { useAutoRenamePills } from '../hooks/useAutoRenamePills.js'
import { attachRelabel, beginTextEdit, flushTextEdit, recordConvertToClone, settleTextEdit, updateTextEdit } from '../services/history/index.js'
import { jumpPlace, seenPathFrom, useNavigationContext } from '../contexts/NavigationContext.js'
import { InverseRelationsSection } from './InverseRelationsSection.js'
import { RelatedSection } from './RelatedSection.js'
import { TrailAgainSection } from './TrailAgainSection.js'
import { OutlineItem } from './OutlineItem.js'
import { PropertySettingsRows } from './PropertySettingsRows.js'
import { TagSettingsRows } from './TagSettingsRows.js'
import { InheritedFieldRows } from './InheritedFieldRows.js'
import { useInheritedTagFields } from '../hooks/useTagExtends.js'
import { useIsTagBlock } from '../hooks/useTagColors.js'
import type { SavedAsset } from '@aleph/shared'
import { AddBlockRow } from './AddBlockRow.js'
import { LibraryFilterContext, useOrphansOnly, type LibraryFilterState, type LibraryFilterValue } from './LibraryFilter.js'
import { BlockTitleText } from './BlockTitleText.js'
import { BlockNote } from './BlockNote.js'
import { OtherNamesEditor } from './OtherNamesEditor.js'
import { TaskCheckbox } from './TaskCheckbox.js'
import { TagChip } from './TagChip.js'
import { useTaskActions } from '../hooks/useTaskActions.js'
import { typedTaskPrefix } from '../lib/task.js'
import { useListTasks } from '../hooks/useListTasks.js'
import { enterTakesTag, findTriggerQuery, firstTagIndex } from '../lib/trigger-query.js'
import { pasteLines, startsRow } from '../lib/paste-lines.js'
import { useNoteSlot } from '../hooks/useBlockNote.js'
import { useAddFirstChild } from '../hooks/useAddFirstChild.js'
import { useAttachFiles } from '../hooks/useAttachFiles.js'
import { useTypingStepBreaks } from '../hooks/useTypingStepBreaks.js'
import { BreadcrumbBar } from './BreadcrumbBar.js'
import { GroupHead } from './GroupHead.js'
import { ViewChip } from './ViewChip.js'
import { PageViewButton } from './PageViewButton.js'
import { TodayMarker } from './TodayMarker.js'
import { entryRowKeys, viewEntries, type ViewEntry } from '../lib/view-rows.js'
import { HOLD_PAST_VIEW, READ_PAST_VIEW, WINDOW_FROM } from '../lib/row-window.js'
import { indexed, indexOf, isWhole, rowAt, runAt } from '../lib/held-list.js'
import { entryRowFacts } from '../lib/row-facts.js'
import type { RowFacts } from '../lib/visible-rows.js'
import { ReferencesSection } from './ReferencesSection.js'
import { ReadOnlyRows, ROW_WANTED_EVENT, useOutlinerContext } from '../contexts/OutlinerContext.js'
import { isDrawnTemplate, withTagSlots } from '../lib/tag-slots.js'
import { OutlinerShell } from './outliner/OutlinerShell.js'
import { RowWindow } from './outliner/RowWindow.js'
import { anchorComposition, caretInInlineCode, clearFormatting, charInInlineCode, deleteTagQuery, holdCaretBesideIsland, deleteVisibleRange, elementEndOffsets, getCursorOffset, linkifyAfterInput, releaseCompositionAnchors, repairInlineCode, selectAllContents, serializeEditorDOM, setCursorAt, setCursorAtEnd, setEditorContent, stepOverCodeMark, syncAutoLinks, toggleEmphasis, toggleInlineCode } from '../lib/editor-dom.js'
import { typeHeldKeysInto } from '../lib/held-keys.js'
import { holdEnterTyping } from '../lib/enter-hold.js'
import { emphasisShortcut, isModKey } from '../lib/keys.js'
import { ringRowBell } from '../lib/row-bell.js'
import { caretAtTextEdge, caretLine, verticalGoalX } from '../lib/caret-lines.js'
import { useTags } from '../hooks/useTags.js'
import { useTagWave } from '../hooks/useTagWave.js'
import { useRequiredFieldPrompt } from '../hooks/useRequiredFieldPrompt.js'
import { commitTagName } from '../services/tag-names.js'
import { useSearchTags } from '../hooks/useSearchTags.js'
import { TagAutocomplete } from './AutocompletePopups.js'
import { TEXT_COMMAND_EVENT, type TextCommandDetail } from '../lib/text-commands.js'
import { BlockMenu } from './BlockMenu.js'
import { BlockTagInput } from './BlockTagInput.js'
import { CodeBlockTools } from './CodeBlockTools.js'
import { FileNodeBody, FileNodeTitle } from './FileNodePage.js'
import { QuoteBlockTools } from './QuoteBlockTools.js'
import { AttachmentLightbox } from './AttachmentLightbox.js'
import { parseSoleFileLink, parseSoleLink, untitledLabel } from '../lib/render-links.js'
import { DayStream, type DayStreamHandle } from './DayStream.js'
import { DayControls } from './DayControls.js'
import { useCalendarContinuous } from '../hooks/useCalendarView.js'
import { useCodeBlock } from '../hooks/useCodeBlock.js'
import { useDeleteRendering } from '../hooks/useDeleteRendering.js'
import { useRowUnder } from '../hooks/useRowUnder.js'
import { useRowsClipboard } from '../hooks/useRowsClipboard.js'
import { CalendarDatePicker } from './CalendarDatePicker.js'
import { dayHeadingDate } from '../lib/calendar.js'
import '../styles/outliner.css'
import { Icon } from './Icon.js'
import { useSpellcheck } from '../lib/spellcheck.js'
import { Button } from './buttons/Button.js'
import { EmptyState } from './EmptyState.js'


// A forwardRef, so `AnimatePresence mode="popLayout"` can reach the outgoing
// title and lift it out of the flow: with a plain function component the ref
// was dropped, the outgoing title kept its space for its whole exit, and the
// incoming one sat a line lower, then jumped.
/**
 * The node a row stands for when its whole text is one link and nothing is
 * under it, as a clone pill does; null for any other row.
 */
async function standInTarget(blockId: string): Promise<string | null> {
  try {
    const block = await localDataService.getBlock(blockId)
    if ((block.kind ?? null) !== null) return null
    const link = parseSoleLink(block.content)
    if (link === null || link.id === blockId) return null
    return (await localDataService.getChildren(blockId)).length === 0 ? link.id : null
  } catch {
    return null
  }
}

const HoistTitle = React.forwardRef(function HoistTitle({
  blockId,
  ancestorIds,
  onHoist,
  onDeleted,
  onRelocated,
}: {
  blockId: string
  // Hoist-stack ancestors of this block, root → parent order. Used to
  // compute the block's role for trailing-chip decoration (e.g. a
  // hoisted property def gets the TypeChip + MultiFlag here, matching
  // how it appears as a row in the Properties anchor outline).
  ancestorIds: string[]
  onHoist: (id: string, ancestors: string[], fullPath?: string[]) => void
  // The title's block was deleted from its menu: leave for the parent view.
  onDeleted: () => void
  // The title's block was moved from its menu: its breadcrumbs changed.
  onRelocated: (destinationId: string) => void
}, forwardedRef: React.ForwardedRef<HTMLDivElement>) {
  const { block } = useBlock(blockId)
  const spellcheck = useSpellcheck()
  // A file node (an image row, a file row) titles its page with the file's name.
  const fileTitle = block && (block.kind ?? null) === null ? parseSoleFileLink(block.content) : null
  // A Date value's own block (DT1) titles its page as the cell shows it.
  const dateTitle = block && (block.kind ?? null) === null ? dateBlockLabel(block.content) : null
  const ref = useRef<HTMLDivElement>(null)
  // The row above the first one, in the visible-rows model: a stop the
  // arrows reach, and no row (`lib/visible-rows.ts`).
  useRowStop('stop:title', ref)
  useRowList([RANK.title], ['stop:title'])
  const { bump } = useDataVersion()
  const ctx = useOutlinerContext()

  // Decoration for the hoisted block — surfaces trailing chips (e.g.
  // TypeChip + MultiFlag for a hoisted property def) in the title row,
  // matching how the same block presents as an OutlineItem elsewhere.
  // Synthetic placement: parentId derived from the hoist stack so role
  // detection (property-definition / calendar-day / anchor) matches
  // the canonical placement's behavior.
  const syntheticPlacement = ancestorIds.length > 0
    ? { parentId: ancestorIds[ancestorIds.length - 1] ?? null }
    : { parentId: null }
  const { role, decoration } = useBlockDecoration({
    block: block ?? { id: blockId, kind: null, content: '' },
    placement: syntheticPlacement,
    ancestorIds,
  })
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // What the pending save will write, for the unmount below to write it.
  const pendingSave = useRef<string | null>(null)
  const saveContentRef = useRef<(content: string) => Promise<void>>(async () => {})
  const initialized = useRef(false)

  const { tags, addTag, removeTag } = useTags(blockId)
  const { navigateToTag } = useNavigationContext()
  // A tag that leaves a required field empty sends the caret to the field in
  // the Properties under the title (Stage 6). A search node has none.
  const { promptAfterTag } = useRequiredFieldPrompt()
  const promptRequired = useCallback((tag: string | null) => {
    if (tag === null || block?.kind === 'search') return
    void promptAfterTag(blockId, tag, { collapseKey: null, placementId: undefined })
  }, [promptAfterTag, blockId, block?.kind])

  // The block's note (O6), under the title: the same component and the same
  // rules as a row's.
  const note = block?.note ?? ''
  const noteSlot = useNoteSlot(note, true)
  const openNote = noteSlot.openNote
  const addFirstChild = useAddFirstChild(blockId)
  // "Attach file…" in the title's menu, as in the row's (`useAttachFiles`).
  const attachFiles = useAttachFiles(ref, blockId, block?.content ?? '')
  // Cmd+Enter on the title (O8), set once the row under the parent is known.
  const taskCmdEnterRef = useRef<() => void>(() => {})
  // "[] " or "TODO " typed first in the title makes a task, as on a row;
  // null while the block can't become one here.
  const taskPrefixRef = useRef<(() => void) | null>(null)

  // # tag autocomplete state — non-null while the user is typing a query.
  const [tagQuery, setTagQuery] = useState<string | null>(null)
  const [tagWordStart, setTagWordStart] = useState(true)
  const tagAnchorRef = useRef<number>(-1)
  const { tags: tagResults, enter: enterTag } = useSearchTags(tagQuery)
  const [selectedTagIndex, setSelectedTagIndex] = useState(-1)
  // As a row's menu (`firstTagIndex`): no pick after a `#` inside a word with nothing typed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setSelectedTagIndex(firstTagIndex(tagResults.length, tagQuery, tagWordStart)) }, [tagResults, tagWordStart])

  // A tag's page: its title is the tag's name, shown with spaces
  // (`displayTagName`) and stored in the Org form when the title is left
  // (`commitTagName`), as in the Tags outline.
  const isTagTitle = ancestorIds[ancestorIds.length - 1] === TAGS_BLOCK_ID
  // The block is a named, live tag, whatever the hoist stack says; what
  // gives the title its Colour row (docs/plans/tag-colours.md).
  const isTagBlock = useIsTagBlock(blockId)
  const textAtFocus = useRef('')
  // The node's other names, the "Also" line under the title, and its editor
  // (docs/plans/other-names.md).
  const otherNames = block?.aliases ?? []
  const alsoRef = useRef<HTMLButtonElement>(null)
  const [namesOpen, setNamesOpen] = useState(false)
  // A hoisted code block (C3) shows its code, coloured and read-only: it is
  // edited as its row, where Enter, Tab and the rest are the code's.
  const isCode = block?.kind === 'code'
  // A clipping's page (MD2b): the arrow to its place in the PDF takes the
  // title's top-right corner, as a code block's tools take it (TASKS.md,
  // 2026-10-18), and opens the viewer there with its passage.
  const clipping = block?.kind === QUOTE_KIND && noterPage(block.clipPlace) !== null
  const [clipPdf, setClipPdf] = useState<{ path: string; label: string; hostId: string } | null>(null)
  const codeLanguage = useCodeBlock(ref, isCode, block?.codeHeader ?? null, block?.content ?? '')
  // A tag, a field's definition and the containers under them list in the
  // schema's order: no View button, no "View…" (2026-10-11).
  const takesView = !isTagBlock && role.role !== 'property-definition' && !isSchemaContainerKind(block?.kind)
  const [languagePickerOpen, setLanguagePickerOpen] = useState(false)

  // Paint initial content exactly once, when the block first loads.
  // After that the DOM owns the content — same pattern as useBlockEditor.
  useEffect(() => {
    if (initialized.current) return
    if (!block || !ref.current) return
    setEditorContent(ref.current, isTagTitle ? displayTagName(block.content) : block.content)
    initialized.current = true
  }, [block, isTagTitle])

  // A pending save goes out on unmount, and the typing run with it: leaving
  // by the sidebar or Cmd+1/2/3 never blurs the title (the row editor's
  // rule, `useBlockEditor`).
  useEffect(() => {
    return () => {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current)
        saveTimer.current = null
        const content = pendingSave.current
        pendingSave.current = null
        if (content !== null) {
          void saveContentRef.current(content)
          settleTextEdit(blockId, content)
        }
      }
      // The edit ends with the title.
      settleLabelsRef.current()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useAutoRenamePills(ref, blockId)

  // A typing save deferred a rename's labels, and the edit hasn't ended
  // (docs/plans/other-names.md); the row editor's rule, `useBlockEditor`.
  const labelsDeferred = useRef(false)
  const settleLabels = useCallback(() => {
    if (!labelsDeferred.current) return
    labelsDeferred.current = false
    const el = ref.current
    const content = el ? serializeEditorDOM(el) : null
    void rawLocalDataService.settleLabels(blockId).then((receipt) => {
      const named = receipt?.content ?? content
      if (named !== null) attachRelabel(blockId, named, receipt)
    }).catch(() => {})
  }, [blockId])
  const settleLabelsRef = useRef(settleLabels)
  settleLabelsRef.current = settleLabels

  // Saves sent and not yet answered, and what each answered stored, for the
  // text a write elsewhere gives the title (`useOutsideText`).
  const savesInFlight = useRef(0)
  const outsideStored = useRef<(c: string) => void>(() => {})
  const saveContent = useCallback(
    async (content: string) => {
      // Use raw service so the typing autosave doesn't push a history entry
      // per debounce tick — the coalescer pushes one updateBlock command
      // when the typing run flushes (idle / blur / structural / pre-undo).
      // A rename's labels wait for the edit to end.
      labelsDeferred.current = true
      savesInFlight.current++
      try {
        const stored = await rawLocalDataService.updateBlock(blockId, content, null, { labelsLater: true })
        outsideStored.current(stored.content)
      } finally {
        savesInFlight.current--
      }
      bump()
    },
    [blockId, bump],
  )
  saveContentRef.current = saveContent

  // A write elsewhere changed the page's block (its row in the other pane,
  // a reload, another device): the title takes the text once the writes
  // pause, through the row editor's own hook (R12).
  const outside = useOutsideText({
    blockId, ref, shown: isTagTitle ? displayTagName : undefined,
    busy: () => saveTimer.current !== null || savesInFlight.current > 0 || tagAnchorRef.current !== -1,
    onTaken: (text) => { textAtFocus.current = text },
  })
  outsideStored.current = outside.stored

  const closeTag = useCallback(() => {
    setTagQuery(null)
    tagAnchorRef.current = -1
  }, [])

  const handleInput = useCallback((e: React.FormEvent<HTMLDivElement>) => {
    const el = ref.current
    if (!el) return
    // Code spans back in shape, and backticks just closed made code, as in
    // a row (C2).
    repairInlineCode(el, { event: e.nativeEvent })
    // Detect # query at the caret. Visible text is what the user sees and
    // typed (pills resolve to their labels); offsets line up with the
    // editor-dom helpers used to strip the trigger text on apply.
    let visible = el.textContent ?? ''
    let cursor = getCursorOffset(el)
    const makeTask = taskPrefixRef.current
    const prefix = makeTask ? typedTaskPrefix(visible, cursor) : 0
    if (prefix > 0 && makeTask) {
      deleteVisibleRange(el, 0, prefix)
      setCursorAt(el, 0)
      settleTextEdit(blockId, serializeEditorDOM(el))
      makeTask()
      visible = el.textContent ?? ''
      cursor = 0
    }
    // A paste is text, whatever it holds; the menu opens on typing alone,
    // and only where a word starts (`findTriggerQuery`).
    const pasted = (e.nativeEvent as InputEvent).inputType === 'insertFromPaste'
    let trigger = pasted ? null : findTriggerQuery(visible, cursor, elementEndOffsets(el))
    // Inside code, typing stays text: no menu (C2).
    if (trigger && (charInInlineCode(el, trigger.index) || caretInInlineCode(el, cursor))) trigger = null
    if (trigger?.kind === 'tag') {
      setTagQuery(trigger.query)
      setTagWordStart(trigger.wordStart)
      tagAnchorRef.current = trigger.index
    } else if (tagAnchorRef.current !== -1) {
      closeTag()
    }
    // A URL becomes a link once its word is done, as in a row.
    linkifyAfterInput(el, { event: e.nativeEvent })
    const serialized = serializeEditorDOM(el)
    updateTextEdit(blockId, serialized, null)
    if (saveTimer.current) clearTimeout(saveTimer.current)
    pendingSave.current = serialized
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null
      pendingSave.current = null
      saveContent(serialized)
    }, 300)
  }, [blockId, saveContent, closeTag])

  // A composition beside a code span's hidden mark starts on an anchor of
  // its own, so it shows; the repair waits for its end (C2).
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const onCompositionStart = () => anchorComposition(el)
    const onCompositionEnd = () => {
      releaseCompositionAnchors()
      if (repairInlineCode(el)) linkifyAfterInput(el)
    }
    el.addEventListener('compositionstart', onCompositionStart)
    el.addEventListener('compositionend', onCompositionEnd)
    return () => {
      el.removeEventListener('compositionstart', onCompositionStart)
      el.removeEventListener('compositionend', onCompositionEnd)
    }
  }, [])

  // Clear formatting from the selection toolbar or the palette
  // (docs/plans/selection-toolbar.md), a step of its own, as the shortcuts
  // are. A tag's name takes no styles, and a title no links.
  useEffect(() => {
    const el = ref.current
    if (!el || isTagTitle) return
    el.setAttribute('data-formats', '')
    const onCommand = (e: Event) => {
      if ((e as CustomEvent<TextCommandDetail>).detail.command !== 'clear') {
        ringRowBell(el)
        return
      }
      // The typing before it is a step of its own.
      settleTextEdit(blockId, serializeEditorDOM(el))
      if (clearFormatting(el) === 'refused') {
        ringRowBell(el)
        return
      }
      if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null }
      const content = serializeEditorDOM(el)
      updateTextEdit(blockId, content, null)
      settleTextEdit(blockId, content)
      void saveContent(content)
    }
    el.addEventListener(TEXT_COMMAND_EVENT, onCommand)
    return () => {
      el.removeEventListener(TEXT_COMMAND_EVENT, onCommand)
      el.removeAttribute('data-formats')
    }
  }, [blockId, isTagTitle, saveContent])

  const handleFocus = useCallback(() => {
    const el = ref.current
    const before = el ? serializeEditorDOM(el) : ''
    textAtFocus.current = before
    beginTextEdit(blockId, before, null)
  }, [blockId])
  // Where a step of typing ends in the title, as in a row.
  useTypingStepBreaks(ref, blockId, () => tagQuery !== null)

  const handleBlur = useCallback(() => {
    const el = ref.current
    if (!el) return
    syncAutoLinks(el, null)
    const content = serializeEditorDOM(el)
    if (saveTimer.current) {
      clearTimeout(saveTimer.current)
      saveTimer.current = null
      void saveContent(content)
    }
    settleLabels()
    flushTextEdit()
    // Leaving the title cuts a version of the history, as leaving a row does.
    void rawLocalDataService.historyCut().catch(() => {})
    // The tag menu closes with the title: Escape reaches the editor alone.
    if (tagAnchorRef.current !== -1) closeTag()
    // Sent after the pending save, and IPC keeps the order, so the stored
    // name ends in its Org form.
    if (isTagTitle && content.trim() !== '') {
      void commitTagName(blockId, content, textAtFocus.current).then((shown) => {
        if (shown === null) return
        if (ref.current && serializeEditorDOM(ref.current) !== shown) setEditorContent(ref.current, shown)
        bump()
      })
    }
  }, [saveContent, settleLabels, isTagTitle, blockId, bump, closeTag])


  // Strip the `#query` text from the title and persist + apply the tag.
  const applyTagAndAdd = useCallback(async (tag: string) => {
    const el = ref.current
    if (!el) return
    const anchor = tagAnchorRef.current
    if (anchor === -1) return
    setCursorAt(el, deleteTagQuery(el, anchor, getCursorOffset(el)))
    holdCaretBesideIsland(el)
    closeTag()
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null }
    const content = serializeEditorDOM(el)
    // The query was never text. What was typed before the `#` is a step of
    // its own, before the tag's.
    settleTextEdit(blockId, content)
    await saveContent(content)
    promptRequired(await addTag(tag))
  }, [blockId, closeTag, saveContent, addTag, promptRequired])

  const createTagFromQuery = useCallback(() => {
    if (tagQuery === null) return
    const tag = canonicalTagName(tagQuery)
    if (!tag) return
    void applyTagAndAdd(tag)
  }, [tagQuery, applyTagAndAdd])

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    // Tag autocomplete navigation takes priority over default key handling.
    if (tagQuery !== null) {
      if (e.key === 'Escape') {
        e.preventDefault()
        closeTag()
        return
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setSelectedTagIndex(i => Math.min(i + 1, tagResults.length - 1))
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setSelectedTagIndex(i => Math.max(i - 1, -1))
        return
      }
      // Nothing typed and nothing highlighted: the title's own Enter, as a row's (`enterTakesTag`).
      if (e.key === 'Enter' && enterTakesTag(tagQuery, selectedTagIndex)) {
        e.preventDefault()
        enterTag(selectedTagIndex, applyTagAndAdd, createTagFromQuery)
        return
      }
    }
    // Emphasis, as on the row (E1), a step of its own. A tag's name is a
    // word, never styled.
    const emphasis = emphasisShortcut(e)
    if (emphasis !== null) {
      e.preventDefault()
      const el = ref.current
      if (!el) return
      if (isTagTitle) {
        ringRowBell(el)
        return
      }
      settleTextEdit(blockId, serializeEditorDOM(el))
      if (toggleEmphasis(el, emphasis) === 'refused') {
        ringRowBell(el)
        return
      }
      if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null }
      const content = serializeEditorDOM(el)
      updateTextEdit(blockId, content, null)
      settleTextEdit(blockId, content)
      void saveContent(content)
      return
    }
    // Cmd+E: inline code, as on the row (C2), a step of its own. A tag's
    // name is a word, never code.
    if (isModKey(e) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'e') {
      e.preventDefault()
      const el = ref.current
      if (!el) return
      if (isTagTitle) {
        ringRowBell(el)
        return
      }
      // The typing before it is a step of its own.
      settleTextEdit(blockId, serializeEditorDOM(el))
      if (toggleInlineCode(el) === 'refused') {
        ringRowBell(el)
        return
      }
      if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null }
      const content = serializeEditorDOM(el)
      updateTextEdit(blockId, content, null)
      settleTextEdit(blockId, content)
      void saveContent(content)
      return
    }
    // Beside a code span's hidden mark, Backspace and Delete step across it
    // first (C2).
    if ((e.key === 'Backspace' || e.key === 'Delete') && !isModKey(e) && !e.altKey && ref.current) {
      stepOverCodeMark(ref.current, e.key)
    }
    // Cmd+Enter → the checkbox, as on the row (O8).
    if (e.key === 'Enter' && isModKey(e)) {
      e.preventDefault()
      taskCmdEnterRef.current()
      return
    }
    // Alt+Enter → the note under the title (O6).
    if (e.key === 'Enter' && e.altKey) {
      e.preventDefault()
      openNote()
      return
    }
    // Titles are single-line; Enter never inserts a line break. From the
    // end of the title it adds a row at the top of the outline under it and
    // takes the caret there, as the note's Enter does. Not where the rows
    // under the title aren't plain content: a search node's are its results,
    // a tag's are its Fields and Template, a definition's its Options.
    if (e.key === 'Enter') {
      e.preventDefault()
      const el = ref.current
      const atEnd = el !== null && window.getSelection()?.isCollapsed === true
        && getCursorOffset(el) === (el.textContent ?? '').length
      const plainChildren = block?.kind !== 'search' && !isTagTitle && !isTagBlock && role.role !== 'property-definition'
      if (el !== null && atEnd && plainChildren) {
        // The new row takes the caret a few frames after the key; what is
        // typed meanwhile waits and goes there, as a row's Enter does (U3a).
        const hold = holdEnterTyping(el)
        addFirstChild().then((id) => hold.landIn(id), () => hold.release())
      } else if (el !== null && atEnd && (isTagTitle || isTagBlock)) {
        // A tag holds its configuration alone: a row goes into Fields or
        // Template, and Enter here rings (docs/plans/tag-page-config-only.md).
        ringRowBell(el)
      }
      return
    }
    // The title is the row above the first one: ArrowUp / ArrowDown move
    // between rows as they do in a row's editor (`useBlockEditor`): a visual
    // line at a time, leaving from the first or last, x kept; Opt by
    // paragraph. Shift only selects text: the title is not a row to select.
    const el = ref.current
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && el && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
      const up = e.key === 'ArrowUp'
      if (e.altKey) {
        if (!window.getSelection()?.isCollapsed || !caretAtTextEdge(el, up ? 'start' : 'end')) return
        e.preventDefault()
        if (up) ctx.focusPrev('start')
        else ctx.focusNext('end')
        return
      }
      const line = caretLine(el)
      if (line && !(up ? line.first : line.last)) return
      if ((up ? ctx.peekPrev() : ctx.peekNext()) === null) return
      e.preventDefault()
      const landing = { x: verticalGoalX(line?.x ?? el.getBoundingClientRect().left) }
      if (up) ctx.focusPrev(landing)
      else ctx.focusNext(landing)
      return
    }
    // Cmd+Z / Cmd+Shift+Z are owned by the global handler in App.tsx —
    // contentEditable native undo is suppressed there via preventDefault in
    // the capture phase.
  }, [tagQuery, tagResults, selectedTagIndex, enterTag, createTagFromQuery, applyTagAndAdd, closeTag, ctx, openNote, addFirstChild, block?.kind, isTagTitle, isTagBlock, role.role, blockId, saveContent])

  const handleMouseDown = useLinkClickHoist(
    useCallback((id: string) => onHoist(id, []), [onHoist]),
  )
  // Cmd+click on a web link in the title opens it in the browser, as it does
  // in a row (`useAutoLinkClick`).
  const handleAutoLinkClick = useAutoLinkClick()

  // The right-click menu: the row's menu, through the same component. The
  // title stands for the block's row in the parent view — the placement
  // under the breadcrumb parent, which is the canonical one for a clone — so
  // Move to… and Delete act on that row. An anchor is a main section and has
  // no menu, the same as its section title.
  const parentId = ancestorIds[ancestorIds.length - 1] ?? null
  const grandparentId = ancestorIds[ancestorIds.length - 2] ?? null
  const row = useRowUnder(blockId, parentId)
  // The title's Duplicate, as the row's (docs/plans/rows-on-the-clipboard.md).
  const rowsClipboard = useRowsClipboard()
  const hasMenu = !ANCHOR_BLOCK_IDS.has(blockId)
  const wrapperRef = useRef<HTMLDivElement | null>(null)
  useTagWave(blockId, () => wrapperRef.current?.querySelector<HTMLElement>('.hoist-title') ?? null)
  const setWrapper = useCallback((el: HTMLDivElement | null) => {
    wrapperRef.current = el
    if (typeof forwardedRef === 'function') forwardedRef(el)
    else if (forwardedRef) forwardedRef.current = el
  }, [forwardedRef])
  // A title a hoist brought (lib/hoist-morph.ts) flies in from its row
  // (`BlockTitleText`), so it shows from the first frame, with no fade.
  const [flying] = useState(() => morphOrigin(`title:${blockId}`) !== null)
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null)
  const [menuPill, setMenuPill] = useState<HTMLElement | null>(null)
  const [tagInputOpen, setTagInputOpen] = useState(false)
  const closeMenu = useCallback(() => setMenuPos(null), [])
  const closeTagInput = useCallback(() => setTagInputOpen(false), [])
  // Closed by a key or a pick, the tag input gives the caret back to the
  // title, at its end, as a row's gives it back to the row (2026-10-11).
  const giveCaretBackFromTagInput = useCallback(() => {
    requestAnimationFrame(() => {
      const el = ref.current
      if (!el) return
      el.focus()
      setCursorAtEnd(el)
    })
  }, [])
  const { deleteRendering, confirmDialog: tagDeleteDialog } = useDeleteRendering(onDeleted)

  // The checkbox (O8), on the same terms as the row the title stands for:
  // content with a place of its own. A tag block and a container take none.
  const taskable =
    decoration.task && row !== null && (block?.kind ?? null) === null && parentId !== TAGS_BLOCK_ID
  const taskState = taskable ? (block?.task ?? null) : null
  const taskActions = useTaskActions(blockId, taskState, taskable)
  taskCmdEnterRef.current = taskActions.cmdEnter
  taskPrefixRef.current = taskable && taskState === null ? taskActions.typedPrefix : null
  // The count of finished tasks under it, as its row shows it: counted by
  // the main process, so a long list held in part counts every row (EA10).
  const taskCount = useListTasks(blockId)

  const handleContextMenu = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!hasMenu) return
    // The settings rows of a hoisted definition are their own controls.
    if (e.target instanceof Element && e.target.closest('.settings-rows')) return
    e.preventDefault()
    const pill = e.target instanceof Element ? e.target.closest<HTMLElement>('.inline-link[data-link-id]') : null
    setMenuPill(pill && ref.current?.contains(pill) ? pill : null)
    setMenuPos({ x: e.clientX, y: e.clientY })
  }, [hasMenu])

  const handleDelete = useCallback(async () => {
    if (!row || !parentId) return
    // What collapses a sole-link wrapper parent the delete leaves empty: its
    // own placement, one level further up.
    const parentRow = grandparentId
      ? (await localDataService.getChildren(grandparentId)).find((c) => c.block.id === parentId)
      : undefined
    await deleteRendering({
      blockId,
      content: row.block.content,
      placement: row.placement,
      parentBlockId: parentId,
      parentPlacementId: parentRow?.placement.id ?? null,
      grandparentBlockId: grandparentId,
    })
  }, [row, parentId, grandparentId, blockId, deleteRendering])

  return (
    <motion.div
      ref={setWrapper}
      className="hoist-title-wrapper"
      initial={flying ? false : { opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={tween()}
      onContextMenu={handleContextMenu}
      onMouseDown={(e) => {
        // The title is as wide as its text (the morph measures it), so a
        // click on its line past the end lands here, on the wrapper. Put the
        // caret at the end, as a click past the end of a row does. The press
        // is the title's: the marquee, a document listener, would otherwise
        // take it for a press on whitespace and blur the title again.
        // A clipping's title flows inline before its arrow, so a press right
        // of one of its lines lands on the morph: the caret goes to the
        // place nearest the press, as on the line itself.
        const onMorph = clipping && e.target instanceof HTMLElement && e.target.classList.contains('hoist-title-morph')
        if (e.target !== e.currentTarget && !onMorph) return
        const el = ref.current
        if (!el) return
        const box = el.getBoundingClientRect()
        if (e.clientY < box.top || e.clientY > box.bottom) return
        e.preventDefault()
        e.stopPropagation()
        el.focus()
        const at = onMorph ? document.caretRangeFromPoint(e.clientX, e.clientY) : null
        const selection = window.getSelection()
        if (at !== null && selection !== null && el.contains(at.startContainer)) {
          selection.removeAllRanges()
          selection.addRange(at)
        } else setCursorAtEnd(el)
      }}
    >
      <BlockTitleText
        morphKey={`title:${blockId}`}
        className={[
          'hoist-title-morph',
          taskState !== null ? 'has-task' : null,
          taskState === 'done' ? 'is-task-done' : null,
        ].filter(Boolean).join(' ')}
      >
        {taskState !== null && <TaskCheckbox state={taskState} onToggle={taskActions.click} />}
        {fileTitle !== null ? (
          // A file node's page: the file's name as its title
          // (docs/plans/clones-pills-links.md). Its own element, carrying no
          // block id, so nothing that writes the block's text into its
          // editors reaches it, and the title's editor effects find no ref.
          <FileNodeTitle path={fileTitle.path} />
        ) : dateTitle !== null ? (
          // A Date value's block: its stamp as the cell shows it, read-only,
          // the value changed through the picker on its holder. Its own
          // element with no block id, as a file node's title is.
          <div className="hoist-title hoist-title--date">{dateTitle}</div>
        ) : (
        <div
          ref={ref}
          className="hoist-title"
          // A row focusable (`OutlinerContext`'s FOCUSABLE), so the arrows
          // reach it. `data-title-row` keeps it out of text merges.
          data-block-id={blockId}
          data-title-row=""
          data-task-count={taskCount.total > 0 ? `${taskCount.done}/${taskCount.total}` : undefined}
          data-placeholder={untitledLabel(block?.kind)}
          data-code={isCode ? '' : undefined}
          contentEditable={!isCode}
          suppressContentEditableWarning
          spellCheck={spellcheck && !isCode}
          onKeyDown={handleKeyDown}
          onInput={handleInput}
          onFocus={handleFocus}
          onBlur={handleBlur}
          onMouseDown={(e) => {
            // A triple-click selects the whole title, pills included, as on
            // a row (`handleDivMouseDown` in OutlineItem).
            if (e.detail >= 3 && e.button === 0) {
              e.preventDefault()
              selectAllContents(e.currentTarget)
              return
            }
            handleAutoLinkClick(e)
            if (e.defaultPrevented) return
            handleMouseDown(e)
          }}
          onPaste={(e) => {
            // Titles are single-line. Strip formatting AND collapse newlines
            // so a multi-line clipboard doesn't sneak past the Enter guard
            // above and inject visible \n into the title.
            // A title starts its heading, so it keeps no leading spaces
            // either (`pasteLines`).
            const text = e.clipboardData.getData('text/plain')
            if (text == null) return
            e.preventDefault()
            const el = e.currentTarget
            const before = (el.textContent ?? '').slice(0, getCursorOffset(el))
            document.execCommand('insertText', false, pasteLines(text, startsRow(before)).join(' '))
            linkifyAfterInput(e.currentTarget, { wrapAll: true })
          }}
        />
        )}
        {isCode && (
          <CodeBlockTools
            blockId={blockId}
            header={block?.codeHeader ?? null}
            language={codeLanguage}
            editorRef={ref}
            pickerOpen={languagePickerOpen}
            onPickerOpenChange={setLanguagePickerOpen}
          />
        )}
        {clipping && (
          // After the passage's last word, as the row has it after the
          // passage; the corner keeps View, as on every page.
          <QuoteBlockTools
            title
            blockId={blockId}
            clipPlace={block?.clipPlace}
            clipDocument={block?.clipDocument}
            ancestorIds={ancestorIds}
            onOpen={(hostId, path, label) => setClipPdf({ hostId, path, label })}
          />
        )}
      </BlockTitleText>
      {clipPdf !== null && (
        <AttachmentLightbox
          path={clipPdf.path}
          label={clipPdf.label}
          hostId={clipPdf.hostId}
          place={noterPage(block?.clipPlace) ?? undefined}
          passage={block?.content}
          onClose={() => setClipPdf(null)}
        />
      )}
      {hasMenu && !isCode && takesView && (
        // View… one click away (V1 review); a code block's page keeps this
        // corner for its tools.
        <PageViewButton blockId={blockId} view={block?.view} />
      )}
      {fileTitle !== null && <FileNodeBody blockId={blockId} path={fileTitle.path} label={fileTitle.label} />}
      {otherNames.length > 0 && (
        // The node's other names (docs/plans/other-names.md); a click opens
        // the editor under the line.
        <button
          type="button"
          ref={alsoRef}
          className="hoist-title-also"
          onClick={() => setNamesOpen(true)}
        >
          <span className="hoist-title-also-word">Also</span>
          {otherNames.map((name, i) => (
            <Fragment key={name}>
              {i > 0 && <span className="hoist-title-also-sep" aria-hidden="true">·</span>}
              <span className="hoist-title-also-name">{name}</span>
            </Fragment>
          ))}
        </button>
      )}
      {namesOpen && (
        <OtherNamesEditor
          blockId={blockId}
          anchorEl={alsoRef.current}
          trigger={alsoRef.current}
          onClose={() => setNamesOpen(false)}
        />
      )}
      {noteSlot.show && (
        <BlockNote
          blockId={blockId}
          note={note}
          focusRequest={noteSlot.focusRequest}
          onEmptied={noteSlot.onEmptied}
          // A search node's rows are its results: nothing to add above them.
          // A tag's are its Fields and Template, and the note's Enter rings.
          onEnter={block?.kind === 'search' ? undefined : isTagTitle || isTagBlock ? () => ringRowBell(ref.current) : () => { void addFirstChild() }}
          onFocusChange={noteSlot.onFocusChange}
          variant="title"
        />
      )}
      {decoration.editors && decoration.trailingChips.length > 0 && (
        <div className="block-decoration-chips hoist-title-chips">
          {decoration.trailingChips}
        </div>
      )}
      {role.role === 'property-definition' && decoration.editors && (
        // The hoisted title is its own renderer — it has no `below` slot,
        // so a definition hoisted into its own page showed none of the
        // settings rows it shows as a row anywhere else. Same block, same
        // affordances: the rule the program exists to enforce.
        <TitleSettingsRows blockId={blockId} ancestorIds={ancestorIds} onHoist={onHoist} />
      )}
      {isTagBlock && decoration.editors && (
        // A tag's Colour and Extends rows, under its title as under its row.
        <TagSettingsRows tagId={blockId} />
      )}
      {(tags.length > 0 || tagInputOpen) && (
        <div className="hoist-title-tags">
          {tags.map((tag) => (
            <TagChip
              key={tag}
              tag={tag}
              onOpen={() => navigateToTag(tag)}
              onRemove={() => removeTag(tag)}
            />
          ))}
          {tagInputOpen && (
            <BlockTagInput
              onApply={(tag) => {
                void addTag(tag).then(promptRequired)
                closeTagInput()
                giveCaretBackFromTagInput()
              }}
              onClose={(by) => {
                closeTagInput()
                if (by === 'key') giveCaretBackFromTagInput()
              }}
            />
          )}
        </div>
      )}
      {tagQuery !== null && (
        <TagAutocomplete
          results={tagResults}
          selectedIndex={selectedTagIndex}
          query={tagQuery}
          onSelect={applyTagAndAdd}
          onCreate={createTagFromQuery}
        />
      )}
      {hasMenu && (
        <BlockMenu
          at={menuPos}
          onClose={closeMenu}
          anchorRef={wrapperRef}
          blockId={blockId}
          blockKind={block?.kind ?? null}
          movablePlacement={row?.placement ?? null}
          onMoved={onRelocated}
          protectedBlock={false}
          // The page shows the title's list: "View…" sets how (V1).
          listView={takesView}
          onKindChanged={() => bump()}
          onAddTag={() => setTagInputOpen(true)}
          onEditNote={openNote}
          hasNote={note !== ''}
          onAttachFile={decoration.editors && decoration.contentCell === null ? () => void attachFiles() : undefined}
          onToggleCheckbox={taskable ? taskActions.toggleCheckbox : undefined}
          hasCheckbox={taskState !== null}
          canDelete={row !== null}
          onDelete={() => { void handleDelete() }}
          // A copy of the block right after it, where its row is; the page
          // stays on the original. Not on a Library entry, a tag, a
          // definition or a calendar label, as on the row.
          onDuplicate={
            row !== null && parentId !== LIBRARY_BLOCK_ID && parentId !== TAGS_BLOCK_ID
              && role.role !== 'calendar' && role.role !== 'property-definition'
              ? () => { void rowsClipboard.duplicate([{ placementId: row.placement.id, blockId }]) }
              : undefined
          }
          pill={menuPill}
          editorRef={ref}
          // A day's name is its date.
          namesFixed={role.role === 'calendar'}
        />
      )}
      {tagDeleteDialog}
    </motion.div>
  )
})

/**
 * A definition's settings under its page's title, with the rows that belong
 * to a setting drawn under it (`lib/definition-rows.ts`): its search under
 * Values · Nodes, its Options under Values · Fixed options. The page's list
 * leaves them out (`OutlinerInnerBody`); each is an `OutlineItem`, as it is
 * under the field's row (rule §10).
 */
function TitleSettingsRows({ blockId, ancestorIds, onHoist }: {
  blockId: string
  ancestorIds: string[]
  onHoist: (id: string, ancestors: string[], fullPath?: string[]) => void
}) {
  const mode = usePropertyDefinitionMode(blockId)
  // The page's own list, the one its rows come from, read whatever the choice,
  // so a choice of Values finds it read.
  const { items, loading } = useChildren(blockId, mode !== null)
  const own = useMemo(() => definitionRows(mode, items, true).values, [mode, items])
  const arrives = useOwnRowsArrive(own.length > 0, mode !== null && !loading)
  const ancestorKey = ancestorIds.join('/')
  const valuesRows = useMemo(() => {
    if (own.length === 0) return undefined
    const rowAncestors = [...(ancestorKey === '' ? [] : ancestorKey.split('/')), blockId]
    return {
      keys: own.map((row) => row.placement.id),
      rows: own.map((row, index) => (
        <OutlineItem
          key={row.block.id}
          item={row}
          parentBlockId={blockId}
          parentKind={null}
          tagContext={null}
          grandparentBlockId={null}
          // The list as the file holds it, as the page's rows have it; the
          // row above is the one drawn above.
          siblings={items}
          selfIndex={items.indexOf(row)}
          viewPrev={own[index - 1] ?? null}
          drawnSiblings={own}
          ancestorIds={rowAncestors}
          onHoist={onHoist}
        />
      )),
      arrives,
    }
  }, [own, items, ancestorKey, blockId, onHoist, arrives])
  return <PropertySettingsRows propertyId={blockId} valuesRows={valuesRows} />
}

interface OutlinerProps {
  rootId: string
  initialHoistId?: string | undefined
  initialHoistStack?: string[] | undefined
  /** Where the path starts in `initialHoistStack` (`AppView`'s `pathFrom`). */
  initialPathFrom?: number | undefined
  title?: string | undefined
  /**
   * The continuous calendar's own outliner (VZ2): it stays on the Calendar's
   * list whatever day the view names, and lands the list on that day.
   */
  stream?: boolean | undefined
  /** The day the view names, for the list to land on; null for none. */
  landingDayId?: string | null | undefined
}

interface OutlinerInnerProps {
  hoistedBlockId: string
  // Full ancestor chain above the hoisted block, root → parent order. Used
  // to derive each top-level child's `ancestorIds` so `getBlockRole` can
  // detect calendar / anchor roles by ancestor membership — without this,
  // hoisting to e.g. a month leaves DAYS_BLOCK_ID off the children's
  // ancestor chain and day blocks render with their raw `"1"` content
  // instead of the formatted `"Friday, 1 June"` label.
  hoistStack: string[]
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  /** The page is Calendar's, a year's or a month's: its rows are the calendar's own. */
  listsCalendar: boolean
}

/** A search page's result: its row and the rows under it take layout ids of their own (`resultLayoutScope`). */
function ResultLayout({ resultKey, children }: { resultKey: string; children: React.ReactNode }) {
  const outer = useContext(LayoutGroupContext)
  const scope = useMemo(() => resultLayoutScope(outer, resultKey), [outer, resultKey])
  return <LayoutGroupContext.Provider value={scope}>{children}</LayoutGroupContext.Provider>
}

/** How long a read around a wanted row waits for a list that changed under it to land, before it asks again (EA10, §4). */
const WANTED_AGAIN_MS = 300

function OutlinerInnerBody({ hoistedBlockId, hoistStack, onHoist, listsCalendar }: OutlinerInnerProps) {
  const { block: hoistedBlock } = useBlock(hoistedBlockId)
  const isSearchKind = hoistedBlock?.kind === 'search'
  // The Library root (O7) can list only its orphans: its read leaves the
  // rest out, as a long list reads by window (EA10).
  const isLibraryRoot = hoistedBlockId === LIBRARY_BLOCK_ID
  const orphansOnly = useOrphansOnly(hoistedBlockId)
  // A page whose view filters shows the rows its filter matches, each under
  // its parents (docs/plans/view-filter.md); a search node lists by its query.
  const filtered = !isSearchKind && hoistedBlock?.view?.where != null ? hoistedBlockId : null
  // The Library's Show and its filter read together: the orphans the filter matches.
  const { items: storedItems, loading: storedLoading, held, want, readAround } = useChildren(
    hoistedBlockId,
    true,
    orphansOnly || filtered !== null ? { ...(orphansOnly ? { orphansOnly } : {}), ...(filtered !== null ? { within: filtered } : {}) } : undefined,
  )
  // For search-kind hoisted blocks, swap stored children for the dynamic
  // search results. The hooks always run (stable hook order); we just pick
  // which list to render. `useSearchQuery` is fed the empty string for
  // non-search nodes so it short-circuits.
  const { query: searchQuery } = useSearchQuery(isSearchKind ? hoistedBlockId : '')
  const safeQuery: SearchQuery | null = isSearchKind ? searchQuery : null
  const ctx = useOutlinerContext()
  // A hoisted search node is the whole page: its results hold while the
  // user works anywhere on it.
  const { items: searchItems } = useSearchResults(hoistedBlockId, safeQuery, { holdWithin: ctx.containerRef })
  // A tag's page ends its rows in its Template, drawn while it has none
  // (docs/plans/tag-page-config-only.md), once its rows have loaded.
  const onTagPage = hoistStack[hoistStack.length - 1] === TAGS_BLOCK_ID
  const tagItems = useMemo(
    () => (onTagPage && !storedLoading ? withTagSlots(hoistedBlockId, storedItems) : storedItems),
    [onTagPage, storedLoading, hoistedBlockId, storedItems],
  )
  const pageItems = isSearchKind ? searchItems : tagItems
  // A definition's page draws its own rows under its settings, under the
  // title (`TitleSettingsRows`), and hides its search while Values isn't
  // Nodes: the list leaves them out (`lib/definition-rows.ts`).
  const definitionMode = usePropertyDefinitionMode(isSearchKind ? null : hoistedBlockId)
  const ownRows = useMemo(() => definitionRows(definitionMode, pageItems, true), [definitionMode, pageItems])
  const items = ownRows.listed
  // The rows the list leaves out, for a long list's window, which draws by index.
  const drawnElsewhere = useMemo(() => {
    if (items === pageItems) return null
    const listed = new Set(items)
    return new Set(pageItems.filter((row) => !listed.has(row)).map((row) => row.block.id))
  }, [items, pageItems])
  const loading = isSearchKind ? false : storedLoading
  // A long list held in part (EA10): the page's rows go through the window
  // by the list's length, and the scroll reads the rows it reaches.
  const partial = !isSearchKind && !onTagPage && !isWhole(held)
  const { bump } = useDataVersion()

  // The list's last row's position: a long list's read from its end when no
  // window holds it (EA10).
  const lastPosition = useCallback(async (): Promise<string | null> => {
    if (!partial) return pageItems[pageItems.length - 1]?.placement.position ?? null
    return listEnd(hoistedBlockId, heldRef.current)
  }, [partial, pageItems, hoistedBlockId])
  const heldRef = useRef(held)
  heldRef.current = held

  const handleAppendChild = useCallback(async () => {
    const lastPos = await lastPosition()
    const newItem = await localDataService.createBlock(
      '',
      null,
      hoistedBlockId,
      generateKeyBetween(lastPos, null),
    )
    bump()
    ctx.requestFocus(newItem.block.id)
  }, [hoistedBlockId, lastPosition, bump, ctx])

  // Files attached on the outline's + row — right-click's "Attach file…",
  // or a drop — land as one row per file at the end, the shape a drop on
  // empty space makes (A2, docs/plans/attachments.md).
  const handleAttachFiles = useCallback(async (saved: SavedAsset[]) => {
    let last = await lastPosition()
    for (const f of saved) {
      const key = generateKeyBetween(last, null)
      await localDataService.createBlock(formatOrgFileLink(f.relPath, f.fileName), null, hoistedBlockId, key)
      last = key
    }
    bump()
  }, [hoistedBlockId, lastPosition, bump])

  // A key typed on the + of an empty outline starts its first row with it.
  // The keys are held until that row's editor has focus.
  const typeFirstChild = useCallback((char: string) => {
    void typeHeldKeysInto(
      (editor) => editor.dataset.blockId !== undefined && editor.dataset.titleRow === undefined,
      handleAppendChild,
      char,
    )
  }, [handleAppendChild])


// What a nested `OutlineItem` gets from its parent, the hoisted view has
  // to supply itself — otherwise a row behaves differently purely because
  // the user hoisted into its container. Two cases carry a tag: the hoisted
  // block IS a tag, or its parent is (hoisted into `Fields` / `Template`).
  const hoistParentId = hoistStack[hoistStack.length - 1] ?? null
  const { block: hoistParentBlock } = useBlock(
    hoistStack[hoistStack.length - 2] === TAGS_BLOCK_ID ? (hoistParentId ?? '') : '',
  )
  const tagContext =
    hoistParentId === TAGS_BLOCK_ID
      ? (hoistedBlock?.content ?? null)
      : (hoistParentBlock?.content ?? null)
  const inheritedFields = useInheritedTagFields(hoistedBlock?.kind === FIELDS_KIND ? tagContext : null)

  // Calendar children (years/months/days) are not user-creatable; suppress
  // the affordance so the user can't manufacture stray calendar entries.
  // Search-kind children are computed from the filter, so the "+" doesn't
  // belong there either — adding rows to a search view would write blocks
  // that the next refilter wouldn't recognize. The Library files itself
  // (O7): new rows go to the Notebook.
  const showAddRow = !listsCalendar && !isSearchKind && !isLibraryRoot
  // A tag holds Fields and Template and nothing else, so its page offers
  // those two places to add a row in place of the bare +.
  const isTagPage = hoistParentId === TAGS_BLOCK_ID && hoistStack.length > 0

  // Readier for input (your answer of 2026-10-08): a printable key typed
  // with nothing focused starts a row at the page's end, where the + row
  // would. The focus keeper (`useFocusKeeper`) asks the page for the start
  // through this event on the shell's container; a page that offers no +
  // row (a tag's, a search node's, the Library's, a year's or a month's,
  // a past version) offers nothing, and the key stays the page's.
  const offersStart = showAddRow && !isTagPage && !ctx.readOnly
  useEffect(() => {
    const container = ctx.containerRef.current
    if (!container || !offersStart) return
    const offer = (e: Event) => {
      const detail = (e as CustomEvent<{ start?: () => Promise<void> }>).detail
      if (detail.start === undefined) detail.start = handleAppendChild
    }
    container.addEventListener('aleph:start-row', offer)
    return () => container.removeEventListener('aleph:start-row', offer)
  }, [ctx.containerRef, offersStart, handleAppendChild])


  // The page's rows in the view's order, for the visible-rows model
  // (`lib/visible-rows.ts`); an empty outline's add row is a stop after them.
  const entries = useMemo(() => viewEntries(items), [items])
  // A long page renders its top level through a window (VZ1, stage 3,
  // `RowWindow`): the same entries, the rows around the view mounted. A
  // tag page interleaves its add rows with its entries, and holds a few.
  const windowed = !isTagPage && (partial || entries.length >= WINDOW_FROM)
  // On a windowed page, what each entry's row would register, so a
  // selection reaches the rows the window leaves out
  // (docs/plans/select-all-windowed.md).
  const ancestorKey = hoistStack.join('/')
  const entryFacts = useMemo(() => {
    if (!windowed) return null
    const ancestorIds = [...(ancestorKey === '' ? [] : ancestorKey.split('/')), hoistedBlockId]
    const facts = new Map<string, RowFacts>()
    for (const entry of entries) {
      if (entry.kind !== 'row') continue
      facts.set(entry.item.placement.id, entryRowFacts(entry.item, hoistedBlockId, ancestorIds, hoistedBlock?.kind ?? null))
    }
    return facts
  }, [windowed, entries, hoistedBlockId, ancestorKey, hoistedBlock?.kind])
  // A long list held in part reads the rest when a selection of every row
  // asks (EA10, §4), so Select All, and what it does next, reaches them all.
  const fillAll = useMemo(
    () => (partial ? () => want(0, held.length - 1, [[0, Number.MAX_SAFE_INTEGER]]) : null),
    [partial, held.length, want],
  )
  useRowList([RANK.children], entryRowKeys(entries, hoistedBlockId), entryFacts, fillAll)
  const addStopKey = `stop:add:${hoistedBlockId}`
  // Hoisted into a tag's Fields, the + takes typing whatever the list holds:
  // a field's pick sends the caret there (2026-11-13). With rows above it,
  // it is no stop for the arrows passing by.
  const fieldsPage = hoistedBlock?.kind === FIELDS_KIND
  useRowList([RANK.add], showAddRow && !isTagPage && items.length === 0 ? [addStopKey] : [])
  const windowKeys = useMemo(
    () => entries.map((e) => (e.kind === 'row' ? e.item.placement.id : `group:${e.group.key}`)),
    [entries],
  )
  const windowBlockIds = useMemo(() => entries.map((e) => (e.kind === 'row' ? e.item.block.id : null)), [entries])
  // A long list held in part (EA10): the window's entries are the list's
  // indexes, each the row held there or a gap at a row's height until its
  // window lands; a group's head rides on its first row.
  const lookups = useMemo(() => ({
    count: held.length,
    keyAt: (index: number) => rowAt(held, index)?.placement.id ?? `#${index}`,
    indexOfKey: (key: string) => indexOf(held, key),
    indexOfBlock: (blockId: string) => {
      for (const [index, row] of indexed(held)) if (row.block.id === blockId) return index
      return -1
    },
  }), [held])
  // The rows the scroll reaches are read, a margin past the view, and those
  // far from it and from a pinned row (the caret's, the dragged) let go.
  const pins = ctx.pins
  // While rows are selected, none is let go: the selection acts on them all.
  const { selectedIds } = useSelectionContext()
  const selectingRef = useRef(false)
  selectingRef.current = selectedIds.size > 0
  const onShown = useCallback((first: number, last: number) => {
    if (!partial) return
    const pinned = [...pins.keys()].map((key) => indexOf(heldRef.current, key)).filter((i) => i >= 0)
    const keep: Array<[number, number]> = selectingRef.current
      ? [[0, Number.MAX_SAFE_INTEGER]]
      : [[first - HOLD_PAST_VIEW, last + HOLD_PAST_VIEW], ...pinned.map((i): [number, number] => [i - READ_PAST_VIEW, i + READ_PAST_VIEW])]
    void want(first - READ_PAST_VIEW, last + READ_PAST_VIEW, keep)
  }, [partial, pins, want])

  // A row of a long list no window holds, wanted on screen (a focus after
  // a move, a reveal): the rows around it are read, and the window, which
  // waits for it, scrolls to it once they land (EA10, §4).
  useEffect(() => {
    const container = ctx.containerRef.current
    if (container === null || !partial) return
    const onWanted = (e: Event) => {
      const blockId = (e as CustomEvent<{ blockId?: unknown }>).detail?.blockId
      if (typeof blockId !== 'string') return
      // A list that changed while it was read lands on its own; a row still
      // missing after it is read around again, inside the window's wait.
      let tries = 0
      const ask = () => {
        void readAround(blockId).then((found) => {
          if (found === 'moving' && ++tries < 3) setTimeout(ask, WANTED_AGAIN_MS)
        })
      }
      ask()
    }
    container.addEventListener(ROW_WANTED_EVENT, onWanted)
    return () => container.removeEventListener(ROW_WANTED_EVENT, onWanted)
  }, [ctx.containerRef, partial, readAround])

  // After every hook: a list still loading shows nothing yet.
  if (loading && items.length === 0) return null
  const renderRow = (row: BlockWithPlacement, index: number, prev: BlockWithPlacement | null | undefined, siblings: readonly BlockWithPlacement[] = items, drawn?: BlockWithPlacement[]) => {
    const shown = (
      <OutlineItem
        item={row}
        parentBlockId={hoistedBlockId}
        parentKind={hoistedBlock?.kind ?? null}
        tagContext={tagContext}
        grandparentBlockId={null}
        siblings={siblings as BlockWithPlacement[]}
        selfIndex={index}
        viewPrev={prev}
        {...(drawn !== undefined ? { drawnSiblings: drawn } : {})}
        ancestorIds={[...hoistStack, hoistedBlockId]}
        onHoist={onHoist}
      />
    )
    // A result shows its block where the block stands, which the rows
    // under another result can show too.
    return isSearchKind ? <ResultLayout resultKey={row.block.id}>{shown}</ResultLayout> : shown
  }
  // A held row of a long list, by its index: its run as its siblings, in your
  // order, where its gestures find the rows beside it; the run's rows held
  // in a view's order give the row shown above it.
  const renderHeld = (index: number) => {
    const run = runAt(held, index)
    const row = run?.rows[index - run.start]
    if (run === undefined || row === undefined) return <div className="outline-window-gap" />
    if (drawnElsewhere?.has(row.block.id) === true) return null
    const yours = row.view === undefined ? run.rows : [...run.rows].sort((a, b) => (a.placement.position < b.placement.position ? -1 : a.placement.position > b.placement.position ? 1 : 0))
    const shownAbove = row.view === undefined || row.view.headed === true ? (row.view === undefined ? undefined : null) : (run.rows[index - run.start - 1] ?? undefined)
    return (
      <Fragment key={row.block.id}>
        {row.view?.headed === true && row.view.group !== null && (
          <GroupHead group={row.view.group} parentBlockId={hoistedBlockId} ancestorIds={[...hoistStack, hoistedBlockId]} onHoist={onHoist} />
        )}
        {renderRow(row, yours.indexOf(row), shownAbove, yours)}
      </Fragment>
    )
  }
  // One rendering of an entry, windowed or not (rule §10).
  const renderEntry = (entry: ViewEntry) => entry.kind === 'group' ? (
    // A list with a view shows in its order, a group's head before its
    // first row (V1, docs/plans/views.md).
    <GroupHead
      key={`group:${entry.group.key}`}
      group={entry.group}
      parentBlockId={hoistedBlockId}
      ancestorIds={[...hoistStack, hoistedBlockId]}
      onHoist={onHoist}
    />
  ) : isDrawnTemplate(entry.item.block.id) ? (
    // A tag's Template drawn from no block reads read-only, and is no row
    // to select: only its + row acts (docs/plans/tag-page-config-only.md).
    <ReadOnlyRows key={entry.item.block.id}>
      <HiddenRows>{renderRow(entry.item, entry.index, entry.prev)}</HiddenRows>
    </ReadOnlyRows>
  ) : items !== pageItems ? (
    // A definition's page draws some of its rows under its settings: each
    // row keeps the whole list as its siblings, the row drawn above it
    // its row above.
    <Fragment key={entry.item.block.id}>
      {renderRow(entry.item, pageItems.indexOf(entry.item), entry.prev !== undefined ? entry.prev : (items[entry.index - 1] ?? null), pageItems, items)}
    </Fragment>
  ) : (
    <Fragment key={entry.item.block.id}>{renderRow(entry.item, entry.index, entry.prev)}</Fragment>
  )

  return (
    <ListFilterContext.Provider value={filtered}>
      {orphansOnly && filtered === null && items.length === 0 && (
        <EmptyState className="outliner-empty">No orphans. Every node in the Library appears outside it, or something links to it.</EmptyState>
      )}
      {orphansOnly && filtered !== null && !storedLoading && items.length === 0 && (
        <EmptyState className="outliner-empty">No orphans match the filter. Clear it to see them all.</EmptyState>
      )}
      {!orphansOnly && filtered !== null && !storedLoading && items.length === 0 && (
        <EmptyState className="outliner-empty">No nodes match the filter. Clear it to see them all.</EmptyState>
      )}
      {hoistedBlock?.kind === FIELDS_KIND && (
        // Hoisted into a tag's Fields: the fields it inherits come first
        // here too (T7).
        <InheritedFieldRows fields={inheritedFields} ancestorIds={[...hoistStack, hoistedBlockId]} onHoist={onHoist} />
      )}
      {partial ? (
        <RowWindow {...lookups} render={renderHeld} onShown={onShown} />
      ) : windowed ? (
        <RowWindow keys={windowKeys} blockIds={windowBlockIds} render={(i) => renderEntry(entries[i]!)} />
      ) : (
        entries.map(renderEntry)
      )}
      {showAddRow && !isTagPage && (
        // With no rows, the + is where the caret goes from the title: an
        // arrow stop that takes the first keystroke.
        items.length === 0
          ? <AddBlockRow onAdd={handleAppendChild} onType={typeFirstChild} arrowStop stopKey={addStopKey} {...(fieldsPage ? { focusKey: addStopKey } : {})} onAttachFiles={handleAttachFiles} makesRow />
          : fieldsPage
            ? <AddBlockRow onAdd={handleAppendChild} onType={typeFirstChild} focusKey={addStopKey} onAttachFiles={handleAttachFiles} makesRow />
            : <AddBlockRow onAdd={handleAppendChild} onAttachFiles={handleAttachFiles} makesRow />
      )}
    </ListFilterContext.Provider>
  )
}

// The list under the title renders again only when its own props change,
// so a re-render of the page around it (the graph's settle) doesn't run
// through every row (VZ1, stage 1, docs/plans/virtualization.md).
const OutlinerInner = memo(OutlinerInnerBody)

/** The date a day's page is for, from its heading; null off a day. */
function useDayDate(dayId: string | null): Date | null {
  const { block: day } = useBlock(dayId ?? '')
  const heading = dayId !== null && day ? day.content : null
  return useMemo(() => (heading === null ? null : dayHeadingDate(heading)), [heading])
}

interface CalendarTitleProps {
  hoistedBlockId: string
  hoistStack: string[]
  rootId: string
  onNavigateToDate?: (path: { dayId: string; monthId: string; yearId: string }) => void
}

/** Format the calendar title for the hoisted block. */
/**
 * A section's title: its name, with the View button at its top right and the
 * view's chip under it, as a hoisted page's title has them (V1,
 * docs/plans/views.md). Every section's list takes a view like any other,
 * written on the anchor's drawer: Home's and the Library's (TASKS.md,
 * 2026-10-11: "No View options in Library, Home, or Calendar nodes"), and
 * Tags' and Properties' since 2026-10-20, where a tag's and a property's own
 * page still keep the schema's order.
 */
/**
 * Where the page's node was made (docs/plans/where-made.md), under its
 * title: "Made in Casa", the place alone, opening its page, where the places
 * above it are followed by its field (your answer of 2026-11-17). Nothing for
 * a node that recorded none. Its words change in place.
 */
function MadeInLine({ blockId }: { blockId: string }) {
  const version = useTopicVersion(`block:${blockId}`)
  const [places, setPlaces] = useState<Array<{ id: string; name: string }>>([])
  const { jumpToBlock } = useNavigationContext()
  useEffect(() => {
    let live = true
    void getMadeIn(blockId).then((p) => live && setPlaces(p), () => live && setPlaces([]))
    return () => {
      live = false
    }
  }, [blockId, version])
  const place = places[0]
  if (place === undefined) return null
  return (
    <div className="page-made-in">
      Made in{' '}
      <button type="button" className="page-made-in-place" onClick={() => void jumpToBlock(place.id, 'link')}>
        {place.name}
      </button>
    </div>
  )
}

function SectionTitle({ title, blockId }: { title: string; blockId: string }) {
  const { block } = useBlock(blockId)
  return (
    <div className="section-title-wrapper">
      <div className="section-title">{title}</div>
      <PageViewButton blockId={blockId} view={block?.view} />
    </div>
  )
}

/**
 * How the page's list shows (V1): the view's chip on a line of its own right
 * above the list, under the page's Properties or a search node's setup, as
 * on a row. Under the title it read as the Properties' and met the title's
 * tags (2026-10-11). Its own component, so a change to the block re-renders
 * the line alone.
 */
function PageViewLine({ blockId }: { blockId: string }) {
  const { block } = useBlock(blockId)
  const orphansOnly = useOrphansOnly(blockId)
  if ((block?.view === undefined || isRestingView(blockId, block.view)) && !orphansOnly) return null
  return (
    <div className="hoist-title-view">
      <ViewChip blockId={blockId} view={block?.view ?? NO_VIEW} />
    </div>
  )
}

/** A date as the calendar's days are keyed: \`2026-10-18\`. */
function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function CalendarTitle({ hoistedBlockId, hoistStack, rootId, onNavigateToDate }: CalendarTitleProps) {
  const { block: hoistedBlock } = useBlock(hoistedBlockId)
  const addFirstChild = useAddFirstChild(hoistedBlockId)
  // Determine depth in calendar hierarchy
  const calendarDepth = hoistedBlockId === rootId ? 0 : hoistStack.filter(id => id !== rootId).length + 1

  const isDay = calendarDepth === 3
  const currentDate = useDayDate(isDay ? hoistedBlockId : null)

  const navigateByOffset = useCallback(async (offsetDays: number) => {
    if (!currentDate || !onNavigateToDate) return
    const target = new Date(currentDate)
    target.setDate(target.getDate() + offsetDays)
    const path = await localDataService.getOrCreateDate(
      target.getFullYear(),
      target.getMonth() + 1,
      target.getDate(),
    )
    onNavigateToDate(path)
  }, [currentDate, onNavigateToDate])

  const navigateToToday = useCallback(async () => {
    if (!onNavigateToDate) return
    const path = await localDataService.getOrCreateToday()
    onNavigateToDate(path)
  }, [onNavigateToDate])

  const navigateToDate = useCallback(async (year: number, month: number, day: number) => {
    if (!onNavigateToDate) return
    const path = await localDataService.getOrCreateDate(year, month, day)
    onNavigateToDate(path)
  }, [onNavigateToDate])

  // In a past version the buttons and the picker reach only the days it
  // holds, read from it, so nothing is made: getting a day made one in the
  // version's copy, a page that exists nowhere, its history one version long
  // (your answer, 2026-10-18). The days it lacks are greyed out.
  const inPast = useHistoryInView()
  const [pastDays, setPastDays] = useState<Map<string, CalendarDay> | null>(null)
  useEffect(() => {
    if (!inPast) return
    let cancelled = false
    void localDataService.listCalendarDays().then((days) => {
      if (!cancelled) setPastDays(new Map(days.map((d) => [d.iso, d])))
    }).catch(() => {})
    return () => { cancelled = true }
  }, [inPast])
  const pastIsos = useMemo(() => (pastDays === null ? [] : [...pastDays.keys()].sort()), [pastDays])
  const currentIso = currentDate ? isoDate(currentDate) : null
  const pastPrev = currentIso === null ? undefined : pastIsos.filter((iso) => iso < currentIso).at(-1)
  const pastNext = currentIso === null ? undefined : pastIsos.find((iso) => iso > currentIso)
  const pastToday = pastDays?.has(isoDate(new Date())) === true
  const goToPastDay = useCallback((iso: string | undefined) => {
    const day = iso === undefined ? undefined : pastDays?.get(iso)
    if (day === undefined || !onNavigateToDate) return
    onNavigateToDate({ dayId: day.blockId, monthId: day.monthId, yearId: day.yearId })
  }, [pastDays, onNavigateToDate])

  // Anchor + open-state for the date-picker popover. We capture the button's
  // bounding rect at click-time so the picker can position itself relative
  // to it without taking a ref through to the popover.
  const [pickerAnchor, setPickerAnchor] = useState<DOMRect | null>(null)
  const pickerButtonRef = useRef<HTMLButtonElement>(null)
  const handleTogglePicker = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    // Read the rect now — React nulls `currentTarget` once the handler
    // returns, and the functional updater below may run after that.
    const rect = e.currentTarget.getBoundingClientRect()
    setPickerAnchor((prev) => (prev ? null : rect))
  }, [])
  const closePicker = useCallback(() => setPickerAnchor(null), [])

  // A year's, a month's or a day's title has the row's menu (Miguel's
  // answer of 2026-10-08: a day is a block), with what its row in the
  // calendar offers and no more: no move, no kind, no name of its own, no
  // delete. The Calendar's own title is an anchor's and has none.
  const titleRef = useRef<HTMLDivElement>(null)
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null)
  const closeMenu = useCallback(() => setMenuPos(null), [])
  const hasMenu = calendarDepth >= 1
  const handleTitleContextMenu = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!hasMenu) return
    e.preventDefault()
    e.stopPropagation()
    setMenuPos({ x: e.clientX, y: e.clientY })
  }, [hasMenu])

  // The header takes its full height from the first frame: its line and the
  // day's buttons need only the depth, and the words land when the blocks
  // do. Left out until then, it mounted a commit after the rows the hoist
  // had primed and pushed them down 86 px (measured 2026-09-29).
  const now = new Date()
  const isViewingToday = calendarDepth === 3
    && !!currentDate
    && currentDate.getFullYear() === now.getFullYear()
    && currentDate.getMonth() === now.getMonth()
    && currentDate.getDate() === now.getDate()

  let titleText: string
  if (calendarDepth === 0) {
    titleText = 'Calendar'
  } else if (!hoistedBlock) {
    titleText = ''
  } else if (calendarDepth === 1) {
    titleText = hoistedBlock.content
  } else if (calendarDepth === 2) {
    // "September 2026", from the month's heading.
    const month = readMonthHeading(hoistedBlock.content)
    titleText = month === null ? hoistedBlock.content : `${MONTH_NAMES[month.m - 1]} ${month.y}`
  } else if (calendarDepth === 3) {
    const formatted = calendarLabel('day', hoistedBlock.content) ?? hoistedBlock.content
    // The date alone; a marker beside it says it is today (`TodayMarker`).
    titleText = formatted
  } else {
    titleText = 'Calendar'
  }

  // Show navigation at every calendar level. Day view gets prev/next day
  // around the Today button; higher levels (root/year/month) just get Today.
  const showNav = onNavigateToDate && calendarDepth >= 0 && calendarDepth <= 3

  return (
    <div>
      {/* A no-break space holds the line while the blocks load. A day's
          page shows its list: the View button, and the view's chip above
          the list (PageViewLine), as a hoisted page has them (V1; TASKS.md,
          2026-10-11). */}
      <div className={`section-title-wrapper${isViewingToday ? ' is-today' : ''}`}>
        <div ref={titleRef} className="section-title" onContextMenu={handleTitleContextMenu}>{titleText || '\u00a0'}</div>
        {isViewingToday && <TodayMarker />}
        {isDay && (
          <PageViewButton blockId={hoistedBlockId} view={hoistedBlock?.view} />
        )}
      </div>
      {hasMenu && (
        <BlockMenu
          at={menuPos}
          onClose={closeMenu}
          anchorRef={titleRef}
          blockId={hoistedBlockId}
          blockKind={null}
          movablePlacement={null}
          protectedBlock={false}
          kindFixed
          namesFixed
          // A day's page shows its list: "View…" sets how (V1).
          listView={isDay}
          canDelete={false}
          onDelete={() => {}}
          editorRef={titleRef}
        />
      )}
      {/* A day's note (O6), added from its row's menu in the month. */}
      {hoistedBlock?.note && (
        <BlockNote
          blockId={hoistedBlockId}
          note={hoistedBlock.note}
          focusRequest={0}
          onEmptied={() => {}}
          // Only a day holds rows of its own; a year or a month holds the calendar.
          onEnter={isDay ? () => { void addFirstChild() } : undefined}
          variant="title"
        />
      )}
      {showNav && (
        <div className="calendar-nav">
          {isDay && (
            <Button
              className="calendar-nav-btn"
              disabled={inPast && pastPrev === undefined}
              onClick={() => (inPast ? goToPastDay(pastPrev) : void navigateByOffset(-1))}
            >
              Previous day
            </Button>
          )}
          <Button
            className="calendar-nav-btn calendar-nav-today"
            onClick={() => (inPast ? goToPastDay(isoDate(new Date())) : void navigateToToday())}
            disabled={isViewingToday || (inPast && !pastToday)}
          >
            Today
          </Button>
          {isDay && (
            <Button
              className="calendar-nav-btn"
              disabled={inPast && pastNext === undefined}
              onClick={() => (inPast ? goToPastDay(pastNext) : void navigateByOffset(1))}
            >
              Next day
            </Button>
          )}
          <Button
            ref={pickerButtonRef}
            className="calendar-nav-btn calendar-nav-icon calendar-nav-pick"
            onClick={handleTogglePicker}
            aria-label="Pick a date"
            title="Pick a date"
          >
            <Icon name="calendar_ltr" size={16} />
          </Button>
        </div>
      )}
      {pickerAnchor && (
        <CalendarDatePicker
          anchorRect={pickerAnchor}
          selected={currentDate}
          {...(inPast ? { isDayOpen: (y: number, m: number, d: number) => pastDays?.has(isoDate(new Date(y, m - 1, d))) === true } : {})}
          onPick={(y, m, d) => {
            closePicker()
            if (inPast) goToPastDay(isoDate(new Date(y, m - 1, d)))
            else void navigateToDate(y, m, d)
          }}
          onClose={closePicker}
          triggerRef={pickerButtonRef}
        />
      )}
    </div>
  )
}

// Marquee selection, selection actions, and outliner keyboard shortcuts
// now live in `components/outliner/canvasHooks.ts`. They're invoked by
// `OutlinerShell` so every top-level outline view gets them by default.
export function Outliner({ rootId, initialHoistId, initialHoistStack, initialPathFrom, title, stream = false, landingDayId = null }: OutlinerProps) {
  const { view, navigateToBlock, navigateBack, crossFade } = useNavigationContext()
  const { bump } = useDataVersion()
  const prefetchPage = usePrefetchPage()
  const [hoistedBlockId, setHoistedBlockId] = useState<string>(initialHoistId ?? rootId)
  const [hoistStack, setHoistStack] = useState<string[]>(
    initialHoistStack ?? (initialHoistId && initialHoistId !== rootId ? [rootId] : [])
  )
  // Where the way you came starts in the stack: the breadcrumbs draw from
  // here (docs/plans/library-out-of-paths.md, §1).
  const [pathFrom, setPathFrom] = useState<number>(initialPathFrom ?? 0)
  // The Library's filter (O7), All or Orphans, set on its View… panel.
  const [libraryFilter, setLibraryFilter] = useState<LibraryFilterValue>('all')
  const libraryFilterState = useMemo<LibraryFilterState | null>(
    () => (rootId === LIBRARY_BLOCK_ID ? { value: libraryFilter, set: setLibraryFilter } : null),
    [rootId, libraryFilter],
  )

  const isCalendar = rootId === DAYS_BLOCK_ID
  // Whether the hoisted block is a search node — drives the swap of the
  // "block properties" sidebar pane for the search setup panel and the
  // child-list source (computed results vs. stored children, handled
  // inside OutlinerInner).
  const { block: hoistedBlock } = useBlock(hoistedBlockId)
  const isSearchKindHoisted = hoistedBlock?.kind === 'search'

  const hoistedRef = useRef(hoistedBlockId)
  hoistedRef.current = hoistedBlockId
  const hoistStackRef = useRef(hoistStack)
  hoistStackRef.current = hoistStack
  const pathFromRef = useRef(pathFrom)
  pathFromRef.current = pathFrom

  // Sync internal hoist state from the navigation view so browser-style
  // back/forward updates the outliner. The outliner key is stable per rootId,
  // so it isn't remounted on in-section hoist changes. The same block can
  // come back with another path: walked to, then jumped to by a link.
  //
  // In the view's own commit: Back and Forward fade inside a view gate,
  // which counts the holds of the lists the switch mounts once its
  // `flushSync` returns (`crossFade`). Synced in a passive effect, the new
  // page rendered a task later, its holds came after the gate had let go,
  // and the fade showed whatever the first frame caught: an open row's
  // children a frame after the row, at 0 px then 55 (measured 2026-11-20,
  // `e2e/bullet-click.spec.ts`, 4 Backs in 10).
  useLayoutEffect(() => {
    // The list stays the list: the day a view names is where it lands.
    if (stream) return
    if (view.type === 'block' && view.rootId === rootId) {
      if (
        view.blockId !== hoistedRef.current
        || view.pathFrom !== pathFromRef.current
        || view.hoistStack.join('/') !== hoistStackRef.current.join('/')
      ) {
        setHoistedBlockId(view.blockId)
        setHoistStack(view.hoistStack)
        setPathFrom(view.pathFrom)
      }
    } else if (view.type === 'section') {
      const resetId = initialHoistId ?? rootId
      if (resetId !== hoistedRef.current) {
        setHoistedBlockId(resetId)
        setHoistStack(initialHoistStack ?? (initialHoistId && initialHoistId !== rootId ? [rootId] : []))
        setPathFrom(initialPathFrom ?? 0)
      }
    }
  }, [view, rootId, initialHoistId, initialHoistStack, initialPathFrom, stream])

  const hoist = useCallback(
    async (requestedId: string, ancestorIds: string[], fullPath?: string[]) => {
      // A row that is one link and nothing else draws as a pill and stands
      // for its node, so its page is the node's (docs/plans/clones-pills-links.md):
      // it becomes a placement of the node when it loses focus, and a hoist
      // before that, or of a row the conversion refused, opens the node all
      // the same. A wrapper with rows under it is a page of its own.
      const blockId = (await standInTarget(requestedId)) ?? requestedId
      if (blockId !== requestedId) {
        rekeyMorphOrigin(`title:${requestedId}`, `title:${blockId}`)
        // Leaving the row this way is its blur, which an unmount never fires:
        // it becomes the placement it stands for, as on blur, guards and all.
        const row = document.querySelector<HTMLElement>(
          `.outline-item-row[data-row-block-id="${CSS.escape(requestedId)}"][data-placement-id]`,
        )
        const placementId = row?.dataset.placementId
        if (placementId) {
          try {
            const newPlacementId = await recordConvertToClone(placementId, requestedId, blockId)
            bump(undefined, undefined, { swapped: [[placementId, newPlacementId]] })
          } catch {
            // Refused (the parent holds the node already…): the row stays a link.
          }
        }
      }
      if (blockId === hoistedRef.current) return
      // Three ways in (docs/plans/library-out-of-paths.md, §1). A walk, from a
      // row on this page: its ancestors run from the view's root, through the
      // stack, and the path goes on from where it started. A path you can
      // see, a References entry's, is the page's path. A jump, from a
      // link, a value, or Cmd+. with no row: through the node's one place
      // outside the Library, with it as the path, or where it lives, with
      // none (`jumpPlace`). A path that runs through the block itself (a
      // clone inside its own subtree) can't be walked, so it jumps too.
      const seen = fullPath !== undefined && fullPath.length > 0 ? fullPath : null
      const walked = seen === null && ancestorIds.length > 0 ? ancestorIds : null
      const cameFrom = seen ?? walked
      // The first rendering of the block in the current view, for a hoist
      // that no bullet started (Cmd+.): its row's BlockRowShell stamps the
      // placement onto `data-placement-id`. The morph's origin is read from
      // it below, unless the bullet already recorded its own row.
      const sourcePlacement = (() => {
        if (typeof document === 'undefined') return null
        const sel = `[data-row-block-id="${CSS.escape(blockId)}"][data-placement-id]`
        const el = document.querySelector<HTMLElement>(sel)
        return el?.dataset.placementId ?? null
      })()
      let newStack: string[]
      let newPathFrom: number
      // The gesture, for the activity log.
      let via: ActivityVia = 'link'
      if (cameFrom !== null && !cameFrom.includes(blockId)) {
        newStack = cameFrom
        newPathFrom = seen !== null ? seenPathFrom(seen) : Math.min(pathFromRef.current, cameFrom.length)
        via = seen !== null ? 'reference' : 'hoist'
      } else {
        try {
          const place = jumpPlace(await localDataService.getBlockBreadcrumbs(blockId))
          newStack = place.stack
          newPathFrom = place.pathFrom
        } catch {
          return // Trashed meanwhile: nowhere to open it.
        }
      }
      // Prefetch the hoisted block's children and properties, so its list
      // and its Properties section have them the moment the view flips and
      // the title lands over a filled page: a section read after the flip
      // pushed the rows down a few frames in. The rows fade in over `base`
      // while the title flies (D45). Best-effort: without a prime, that part
      // fills in a moment later.
      await prefetchPage(blockId, { arrive: true })
      // The title flies in from the row's text (`lib/hoist-morph.ts`). A
      // bullet records the row it belongs to; a hoist from the keyboard
      // falls back to the first rendering of the block. Read now, before
      // the flip below removes anything around the row.
      if (sourcePlacement && morphOrigin(`title:${blockId}`) === null) {
        recordMorphOrigin(
          `title:${blockId}`,
          document.querySelector(`.app-main .outline-item-row[data-placement-id="${CSS.escape(sourcePlacement)}"] .block-title-cell`),
        )
      }
      // A section anchor (a link to Home) opens the section.
      if (newStack.length === 0) {
        navigateToBlock(blockId, [], 0, via)
        return
      }
      // The continuous calendar's list keeps its page: the view routes a day
      // back to it, landed on the day, and anything else to its own page.
      if (!stream) {
        setHoistStack(newStack)
        setPathFrom(newPathFrom)
        setHoistedBlockId(blockId)
      }
      navigateToBlock(blockId, newStack, newPathFrom, via)
    },
    [navigateToBlock, prefetchPage, stream],
  )

  const navigateTo = useCallback(async (index: number) => {
    const stack = hoistStackRef.current
    const ancestor = stack[index]
    if (ancestor === undefined) return
    const newStack = stack.slice(0, index)
    // Prefetch the destination's children and properties: the page has them
    // when the view flips, and the row the title flies back into is found
    // among the children.
    const destChildren = await prefetchPage(ancestor)
    // On unhoist the title flies back into its row: whichever row of the
    // destination view renders the block that was hoisted. The title's box
    // is recorded under that row's key (`lib/hoist-morph.ts`), read now,
    // before the flip below removes the title.
    const previousHoistedId = hoistedRef.current
    const destRow = destChildren?.find((c) => c.block.id === previousHoistedId)
    if (destRow) recordMorphOrigin(`row:${destRow.placement.id}`, document.querySelector('.hoist-title-morph'))
    // The path starts where it did: a crumb is one of the walk's own.
    const newPathFrom = Math.min(pathFromRef.current, newStack.length)
    setHoistStack(newStack)
    setPathFrom(newPathFrom)
    setHoistedBlockId(ancestor)
    navigateToBlock(ancestor, newStack, newPathFrom, 'up')
  }, [navigateToBlock, prefetchPage, bump])

  // A day to the next, or Today: the view cross-fades, as a section
  // switch does (`crossFade`), and the new day arrives whole.
  const navigateToDate = useCallback((path: { dayId: string; monthId: string; yearId: string }) => {
    const newStack = [rootId, path.yearId, path.monthId]
    crossFade(() => {
      setHoistStack(newStack)
      setPathFrom(0)
      setHoistedBlockId(path.dayId)
      navigateToBlock(path.dayId, newStack, 0, 'day')
    })
  }, [rootId, navigateToBlock, crossFade])

  // A crumb on a References entry's path: the path the entry showed, up to
  // the crumb, is the way you came (docs/plans/library-out-of-paths.md, §1).
  const navigateAbsolute = useCallback((blockId: string, fullPath: string[]) => {
    navigateToBlock(blockId, fullPath, seenPathFrom(fullPath), 'reference')
  }, [navigateToBlock])

  const historyOpen = useHistory().state !== null

  // calendarDepth: 0=root, 1=year, 2=month, 3=day, >3=inside a day block
  const calendarDepth = isCalendar
    ? (hoistedBlockId === rootId ? 0 : hoistStack.filter(id => id !== rootId).length + 1)
    : -1
  // The Calendar's own page in the continuous mode is every day in one list
  // (VZ2, docs/plans/virtualization.md); a past version keeps its pages.
  const { continuous } = useCalendarContinuous()
  const dayStream = isCalendar && calendarDepth === 0 && (stream || continuous) && !historyOpen
  const dayStreamRef = useRef<DayStreamHandle>(null)
  const showCalendarTitle = isCalendar && calendarDepth >= 0 && calendarDepth <= 3 && !dayStream
  const showHoistTitle = hoistedBlockId !== rootId && !showCalendarTitle && !dayStream

  // Wrappers that adapt hoist/unhoist to the keyboard-shortcut shape (no
  // ancestors / fullPath needed — `hoist` resolves the canonical chain via
  // breadcrumbs internally, and unhoist just pops one off the stack).
  // Cmd+.: the focused row's path, as a bullet's double-click gives it, and
  // the title flies in from that row.
  const hoistFocusedBlock = useCallback(
    (blockId: string, within: string[] | null, row: HTMLElement) => {
      recordMorphOrigin(`title:${blockId}`, row.querySelector('.block-title-cell'))
      // In the continuous calendar a row's walk runs through its day's year
      // and month, which the list leaves out of the page (VZ2).
      const above = within !== null && within.length > 0 ? dayStreamRef.current?.pathTo(within[0]!) ?? null : null
      void hoist(
        blockId,
        within === null ? [] : above !== null ? [...above, ...within] : [...hoistStackRef.current, hoistedRef.current, ...within],
      )
    },
    [hoist],
  )
  // Up the stack while the path has a step; a page with no path (a jump)
  // goes Back to where you were (docs/plans/library-out-of-paths.md, §1).
  // False with no page above, for the bell.
  const unhoistOneLevel = useCallback(
    (): boolean => {
      const stack = hoistStackRef.current
      if (stack.length === 0) return false
      if (stack.length <= pathFromRef.current) navigateBack()
      else void navigateTo(stack.length - 1)
      return true
    },
    [navigateTo, navigateBack],
  )

  // The hoisted block moved (its title's Move to…): the view stays on it,
  // and the path runs to where it went.
  const refreshHoistPath = useCallback(async (destinationId: string) => {
    const blockId = hoistedRef.current
    try {
      const stack = [...(await localDataService.getBlockBreadcrumbs(destinationId)).ancestors, destinationId]
      setHoistStack(stack)
      setPathFrom(seenPathFrom(stack))
      navigateToBlock(blockId, stack, seenPathFrom(stack), 'follow')
    } catch {
      // Gone meanwhile; nothing to follow.
    }
  }, [navigateToBlock])

  // Per-view collapse storage key. Each section root (calendar/library/
  // properties and any standalone block view) keeps its own expansion state
  // so a node expanded in one workspace view doesn't appear expanded
  // everywhere. Default is collapsed; the persisted set tracks expanded keys.
  const storageKey = `aleph:outliner-expanded:${rootId}`

  return (
    <LibraryFilterContext.Provider value={libraryFilterState}>
      <OutlinerShell
        collapseStorageKey={storageKey}
        defaultCollapsed
        hoistedBlockId={hoistedBlockId}
        onHoistFocused={hoistFocusedBlock}
        onUnhoist={unhoistOneLevel}
      >
        {/* A past page's bar first, above its path (your Inbox, 2026-10-18). */}
        {historyOpen && <HistoryBar />}
        <BreadcrumbBar
          hoistStack={hoistStack}
          pathFrom={pathFrom}
          rootId={rootId}
          hoistedBlockId={hoistedBlockId}
          onNavigate={navigateTo}
          days={dayStream}
          trailing={dayStream ? <DayControls stream={dayStreamRef} /> : undefined}
        />
        {title && hoistedBlockId === rootId ? (
          <SectionTitle title={title} blockId={rootId} />
        ) : title && hoistedBlockId !== rootId ? (
          <AnimatePresence mode="popLayout" initial={false}>
            <HoistTitle key={hoistedBlockId} blockId={hoistedBlockId} ancestorIds={hoistStack} onHoist={hoist} onDeleted={unhoistOneLevel} onRelocated={refreshHoistPath} />
          </AnimatePresence>
        ) : showCalendarTitle ? (
          <CalendarTitle hoistedBlockId={hoistedBlockId} hoistStack={hoistStack} rootId={rootId} onNavigateToDate={navigateToDate} />
        ) : showHoistTitle ? (
          <AnimatePresence mode="popLayout" initial={false}>
            <HoistTitle key={hoistedBlockId} blockId={hoistedBlockId} ancestorIds={hoistStack} onHoist={hoist} onDeleted={unhoistOneLevel} onRelocated={refreshHoistPath} />
          </AnimatePresence>
        ) : null}
        {showHoistTitle && <MadeInLine blockId={hoistedBlockId} />}
        {hoistedBlockId !== rootId && (
          <BlockPropertiesSection
            blockId={hoistedBlockId}
            onHoist={hoist}
            ancestorIds={[hoistedBlockId]}
          />
        )}
        {hoistedBlockId !== rootId && isSearchKindHoisted && (
          // A search node's setup, under its Properties (its tags bind fields
          // as any node's do, 2026-10-11) and above its results.
          <SearchSetupPanel blockId={hoistedBlockId} />
        )}
        {/* On a page whose title offers View…: a section's, a hoisted node's,
            a day's; a year and a month list the calendar. */}
        {(Boolean(title) || (showCalendarTitle ? calendarDepth === 3 : showHoistTitle)) && (
          <PageViewLine blockId={hoistedBlockId} />
        )}
        {dayStream ? (
          <DayStream onHoist={hoist} onNavigateAbsolute={navigateAbsolute} handle={dayStreamRef} landingDayId={landingDayId} />
        ) : (
          <OutlinerInner
            hoistedBlockId={hoistedBlockId}
            hoistStack={hoistStack}
            onHoist={hoist}
            listsCalendar={isCalendar && calendarDepth <= 2}
          />
        )}
        {hoistedBlockId !== rootId && hoistedBlock?.kind === TRAIL_KIND && (
          // A trail's question asked live, under its rows (TQ3).
          <TrailAgainSection key={`again-${hoistedBlockId}`} trailId={hoistedBlockId} />
        )}
        {hoistedBlockId !== rootId && (
          // What points at the page's node, by name: below its content,
          // above References, under Relations (your answer of 2026-11-17).
          <InverseRelationsSection blockId={hoistedBlockId} atPage onHoist={hoist} onNavigateAbsolute={navigateAbsolute} />
        )}
        {hoistedBlockId !== rootId && (
          <ReferencesSection
            key={`refs-${hoistedBlockId}`}
            blockId={hoistedBlockId}
            rank={RANK.referencesAtRoot}
            // The place you came through, which the page already shows; a jump
            // came through none, so References lists every place.
            currentParentId={hoistStack.length > pathFrom ? hoistStack[hoistStack.length - 1] ?? null : null}
            onHoist={hoist}
            onNavigateAbsolute={navigateAbsolute}
          />
        )}
        {hoistedBlockId !== rootId && (
          // The blocks nearest the page in meaning that nothing ties to it (RB1).
          <RelatedSection key={`related-${hoistedBlockId}`} blockId={hoistedBlockId} onHoist={hoist} onNavigateAbsolute={navigateAbsolute} />
        )}
      </OutlinerShell>
    </LibraryFilterContext.Provider>
  )
}
