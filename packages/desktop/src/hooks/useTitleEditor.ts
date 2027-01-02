import { useCallback, useEffect, useRef, type MutableRefObject, type RefObject } from 'react'
import { canonicalTagName, displayTagName, FORMULA_KIND } from '@aleph/shared'
import { useDataVersion } from '../contexts/DataVersion.js'
import {
  caretInInlineCode,
  charInInlineCode,
  clearFormatting,
  deleteVisibleRange,
  elementEndOffsets,
  getCursorOffset,
  linkifyAfterInput,
  repairInlineCode,
  serializeEditorDOM,
  setCursorAt,
  setEditorContent,
  syncAutoLinks,
} from '../lib/editor-dom.js'
import { editorTextOf } from '../lib/built-row.js'
import { FORMULA_TEXT_ATTR } from '../lib/formula-field-dom.js'
import { keptFormula, shownFormula } from '../lib/formula-text.js'
import { NO_INLINE_FORMULAS } from '../lib/inline-formula-dom.js'
import { caretInOpenChip, repairInlineFormulas } from '../lib/inline-formula-edit.js'
import { repairFieldChips } from '../lib/formula-field-edit.js'
import { useFieldChipOpening } from './useFieldChipOpening.js'
import { takeInserts } from '../lib/insert-link.js'
import { ringRowBell } from '../lib/row-bell.js'
import { typedTaskPrefix } from '../lib/task.js'
import { TEXT_COMMAND_EVENT, type TextCommandDetail } from '../lib/text-commands.js'
import { findTriggerQuery, takeOutQuery } from '../lib/trigger-query.js'
import { beginTextEdit, flushTextEdit, settleTextEdit, storedTextOf, updateTextEdit } from '../services/history/index.js'
import { rawLocalDataService } from '../services/local-data-service.js'
import { commitTagName } from '../services/tag-names.js'
import { useAutoRenamePills } from './useAutoRenamePills.js'
import { useShownLinks } from './useShownText.js'
import { useRemoteHeadsIn } from './useRemoteNode.js'
import { useDeferredLabels } from './useDeferredLabels.js'
import { useShownAtTheMarks } from './useFormulaRow.js'
import { useInlineFormulas } from './useInlineFormulas.js'
import { useCompositionRepair } from './useCompositionRepair.js'
import type { useBlock } from './useBlock.js'
import { useOutsideText } from './useOutsideText.js'
import { useSaveOnUnmount } from './useSaveOnUnmount.js'
import type { useTags } from './useTags.js'
import type { useTitleTagMenu } from './useTitleTagMenu.js'
import { useTypingStepBreaks } from './useTypingStepBreaks.js'
import { noTagHere } from '../lib/shared-lock.js'

interface TitleEditorArgs {
  ref: RefObject<HTMLDivElement>
  blockId: string
  block: ReturnType<typeof useBlock>['block']
  /** The title is a tag's name (`displayTagName`, `commitTagName`). */
  isTagTitle: boolean
  /** The title's `#` menu (`useTitleTagMenu`). */
  tagMenu: ReturnType<typeof useTitleTagMenu>
  /** A task's prefix typed first makes the title a task (`typedTaskPrefix`); null while it can't. */
  taskPrefixRef: MutableRefObject<(() => void) | null>
  addTag: ReturnType<typeof useTags>['addTag']
  promptRequired: (tag: string | null) => void
  /** Where the node takes no tag, in a shared node for now: what `#` does in place of opening its list. */
  refuseTag?: (() => void) | undefined
}

/**
 * The hoisted title's text (docs/plans/split-outliner.md, seam 3): painted
 * once at load, saved on a timer and on unmount, the typing's history steps,
 * a write elsewhere taken in, the `#` menu opened by typing and its pick, the
 * composition listeners, Clear formatting, focus and blur. A formula's title
 * (FX2, docs/plans/fx2-formula-rows.md 2.5) is its row's editor's text: shown
 * at the workspace's marks, kept in its stored form, with no `#` menu, code or
 * emphasis. Any other title but a tag's name and a code block's holds a
 * sentence's formulas (FX5, docs/plans/fx5-formulas-in-a-sentence.md step 11):
 * values at rest, open under the caret with the keys of 2.21, its live result,
 * and no picker (`onInlineFormulaKeyDown`, for the title's keys to ask first).
 */
export function useTitleEditor({ ref, blockId, block, isTagTitle, tagMenu, taskPrefixRef, addTag, promptRequired, refuseTag }: TitleEditorArgs) {
  const { tagQuery, setTagQuery, setTagWordStart, tagAnchorRef, closeTag } = tagMenu
  const { bump } = useDataVersion()
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // What the pending save will write, for the unmount below to write it.
  const pendingSave = useRef<string | null>(null)
  const initialized = useRef(false)
  const textAtFocus = useRef('')
  const isFormula = (block?.kind ?? null) === FORMULA_KIND
  const formulaRef = useRef(isFormula)
  formulaRef.current = isFormula
  const isCode = (block?.kind ?? null) === 'code'

  // Asked before the paint below, so its watch on the title sees the first paint.
  const { onInlineFormulaKeyDown } = useInlineFormulas({
    divRef: ref,
    blockId,
    content: block ? editorTextOf(block) : '',
    facts: undefined,
    on: block != null && !isFormula && !isTagTitle && !isCode,
    editable: !isCode,
    assist: false,
  })

  // A formula's title and a tag's name draw `{=` as text (FX5 2.7): set before the paint below reads it.
  const noChips = isFormula || isTagTitle
  // A formula's title draws its references to properties as chips (backlog #1562).
  useEffect(() => {
    if (noChips) ref.current?.setAttribute(NO_INLINE_FORMULAS, '')
    else ref.current?.removeAttribute(NO_INLINE_FORMULAS)
    ref.current?.toggleAttribute(FORMULA_TEXT_ATTR, isFormula)
  }, [noChips, isFormula, ref])

  // Paint initial content exactly once, when the block first loads.
  // After that the DOM owns the content — same pattern as useBlockEditor.
  useEffect(() => {
    if (initialized.current) return
    if (!block || !ref.current) return
    setEditorContent(ref.current, isTagTitle ? displayTagName(block.content) : isFormula ? shownFormula(block.content) : editorTextOf(block))
    initialized.current = true
  }, [block, isTagTitle, isFormula, ref])
  useShownAtTheMarks(isFormula, ref)

  // A typing save deferred a rename's labels, and the edit hasn't ended
  // (docs/plans/other-names.md); the row editor's rule, `useBlockEditor`.
  const { labelsDeferred, settleLabels } = useDeferredLabels(blockId, ref)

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
        const stored = await rawLocalDataService.updateBlock(blockId, formulaRef.current ? keptFormula(content) : content, null, { labelsLater: true })
        outsideStored.current(editorTextOf(stored))
      } finally {
        savesInFlight.current--
      }
      bump()
    },
    [blockId, bump, labelsDeferred],
  )

  // A pending save goes out on unmount, and the typing run with it: leaving
  // by the sidebar or Cmd+1/2/3 never blurs the title (the row editor's
  // rule, `useBlockEditor`). The edit ends with the title.
  useSaveOnUnmount(blockId, { saveTimer, pendingSave, save: saveContent, settleLabels })

  useAutoRenamePills(ref, blockId)
  // A pill to a row whose text holds a formula shows the formula's value (#1641).
  useShownLinks(ref, block ? editorTextOf(block) : '')
  // A reference's pill in the title shows the node's current name, as in a row (docs/plans/n5-remote-nodes.md, D29).
  useRemoteHeadsIn(block ? editorTextOf(block) : '')
  // A reference's chip opens in place on a double press (backlog #1640).
  useFieldChipOpening(ref, !isCode)

  // Text put in from outside the editor, through the row editor's one
  // listener (`takeInserts`): the `{=` gesture's `{=}` and the empty
  // formula's removal (FX5 2.22, macedotavares/aleph-backlog#1565). Typing,
  // saved at once.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    return takeInserts(el, () => {
      repairFieldChips(el)
      if (saveTimer.current) {
        clearTimeout(saveTimer.current)
        saveTimer.current = null
      }
      pendingSave.current = null
      const content = serializeEditorDOM(el)
      updateTextEdit(blockId, content, null)
      void saveContent(content)
    })
  }, [blockId, ref, saveContent])

  // A write elsewhere changed the page's block (its row in the other pane,
  // a reload, another device): the title takes the text once the writes
  // pause, through the row editor's own hook (R12).
  const outside = useOutsideText({
    blockId,
    ref,
    shown: isTagTitle ? displayTagName : isFormula ? shownFormula : undefined,
    kept: isFormula ? keptFormula : undefined,
    busy: () => saveTimer.current !== null || savesInFlight.current > 0 || tagAnchorRef.current !== -1,
    onTaken: (text) => {
      textAtFocus.current = text
    },
  })
  outsideStored.current = outside.stored

  // The `#` list, open while a `#` and what follows it stand at the caret.
  const followTag = useCallback(
    (at: ReturnType<typeof findTriggerQuery>) => {
      const trigger = at?.kind === 'tag' && refuseTag ? noTagHere(at.query, refuseTag) : at
      if (trigger?.kind === 'tag') {
        setTagQuery(trigger.query)
        setTagWordStart(trigger.wordStart)
        tagAnchorRef.current = trigger.index
      } else if (tagAnchorRef.current !== -1) {
        closeTag()
      }
    },
    [refuseTag, closeTag, setTagQuery, setTagWordStart, tagAnchorRef],
  )

  // The save 300 ms after the last edit, and none of a text `stored` already
  // (an undo's, `dom-writes.ts`): the title notes it as its own, as a save's
  // answer would, trimmed as the index keeps it.
  const scheduleSave = useCallback(
    (serialized: string, stored?: string) => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
      saveTimer.current = null
      pendingSave.current = null
      if (serialized === stored) {
        outsideStored.current(isCode ? serialized : serialized.trimEnd())
        return
      }
      pendingSave.current = serialized
      saveTimer.current = setTimeout(() => {
        saveTimer.current = null
        pendingSave.current = null
        void saveContent(serialized)
      }, 300)
    },
    [isCode, saveContent],
  )

  const handleInput = useCallback(
    (e: React.FormEvent<HTMLDivElement>) => {
      const el = ref.current
      if (!el) return
      // Code spans back in shape, and backticks just closed made code, as in
      // a row (C2). A formula holds no code (FX2). Inside an open formula
      // (FX5 2.22) neither repair runs, nor the `#` menu, nor the auto-link.
      const inFormula = caretInOpenChip(el)
      if (!formulaRef.current && !inFormula) {
        repairInlineCode(el, { event: e.nativeEvent })
        repairInlineFormulas(el)
      }
      if ((formulaRef.current || inFormula) && !(e.nativeEvent as InputEvent).isComposing) repairFieldChips(el)
      // Detect # query at the caret. Visible text is what the user sees and
      // typed (pills resolve to their labels); offsets line up with the
      // editor-dom helpers used to strip the trigger text on apply.
      let visible = el.textContent
      let cursor = getCursorOffset(el)
      const makeTask = taskPrefixRef.current
      const prefix = makeTask ? typedTaskPrefix(visible, cursor) : 0
      if (prefix > 0 && makeTask) {
        deleteVisibleRange(el, 0, prefix)
        setCursorAt(el, 0)
        settleTextEdit(blockId, serializeEditorDOM(el))
        makeTask()
        visible = el.textContent
        cursor = 0
      }
      // A paste is text, whatever it holds; the menu opens on typing alone,
      // and only where a word starts (`findTriggerQuery`). In a formula `#`
      // starts an error's token and types as a character (FX2).
      const pasted = (e.nativeEvent as InputEvent).inputType === 'insertFromPaste'
      let trigger = pasted || inFormula ? null : findTriggerQuery(visible, cursor, elementEndOffsets(el), formulaRef.current)
      // Inside code, typing stays text: no menu (C2).
      if (trigger && (charInInlineCode(el, trigger.index) || caretInInlineCode(el, cursor))) trigger = null
      followTag(trigger)
      // A URL becomes a link once its word is done, as in a row.
      if (!inFormula) linkifyAfterInput(el, { event: e.nativeEvent })
      const serialized = serializeEditorDOM(el)
      updateTextEdit(blockId, serialized, null)
      scheduleSave(serialized, storedTextOf(e.nativeEvent))
    },
    [blockId, scheduleSave, followTag, ref, taskPrefixRef],
  )

  // A composition beside a code span's hidden mark starts on an anchor of
  // its own, so it shows; the repair waits for its end (C2).
  useCompositionRepair(ref)

  // A change of format (emphasis, inline code, Clear formatting), a step of
  // its own, as on the row. A tag's name is a word and a formula a formula,
  // never styled: each rings, as a change the selection refuses does.
  const formatStep = useCallback(
    (el: HTMLDivElement, change: (el: HTMLDivElement) => 'changed' | 'refused') => {
      if (isTagTitle || formulaRef.current) {
        ringRowBell(el)
        return
      }
      // The typing before it is a step of its own.
      settleTextEdit(blockId, serializeEditorDOM(el))
      if (change(el) === 'refused') {
        ringRowBell(el)
        return
      }
      if (saveTimer.current) {
        clearTimeout(saveTimer.current)
        saveTimer.current = null
      }
      const content = serializeEditorDOM(el)
      updateTextEdit(blockId, content, null)
      settleTextEdit(blockId, content)
      void saveContent(content)
    },
    [blockId, isTagTitle, saveContent],
  )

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
      formatStep(el, clearFormatting)
    }
    el.addEventListener(TEXT_COMMAND_EVENT, onCommand)
    return () => {
      el.removeEventListener(TEXT_COMMAND_EVENT, onCommand)
      el.removeAttribute('data-formats')
    }
  }, [isTagTitle, formatStep, ref])

  const handleFocus = useCallback(() => {
    const el = ref.current
    const before = el ? serializeEditorDOM(el) : ''
    textAtFocus.current = before
    beginTextEdit(blockId, before, null)
  }, [blockId, ref])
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
    void rawLocalDataService.historyCut().catch((e: unknown) => {
      console.error('[history] cutting a version failed', e)
    })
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
  }, [saveContent, settleLabels, isTagTitle, blockId, bump, closeTag, ref, tagAnchorRef])

  // Strip the `#query` text from the title and persist + apply the tag.
  const applyTagAndAdd = useCallback(
    async (tag: string) => {
      const el = ref.current
      if (!el || !takeOutQuery(el, tagAnchorRef.current)) return
      closeTag()
      if (saveTimer.current) {
        clearTimeout(saveTimer.current)
        saveTimer.current = null
      }
      const content = serializeEditorDOM(el)
      // The query was never text. What was typed before the `#` is a step of
      // its own, before the tag's.
      settleTextEdit(blockId, content)
      await saveContent(content)
      promptRequired(await addTag(tag))
    },
    [blockId, closeTag, saveContent, addTag, promptRequired, ref, tagAnchorRef],
  )

  const createTagFromQuery = useCallback(() => {
    if (tagQuery === null) return
    const tag = canonicalTagName(tagQuery)
    if (!tag) return
    void applyTagAndAdd(tag)
  }, [tagQuery, applyTagAndAdd])

  return { formatStep, handleInput, handleFocus, handleBlur, applyTagAndAdd, createTagFromQuery, onInlineFormulaKeyDown }
}
