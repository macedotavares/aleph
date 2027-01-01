import { useCallback, useEffect, useRef, useState } from 'react'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { localDataService, rawLocalDataService } from '../services/local-data-service.js'
import { makeDrawn } from '../services/drawn-edits.js'
import { drawnEntry } from '../lib/drawn-rows.js'
import { editorTextOf } from '../lib/built-row.js'
import { beginTextEdit, flushTextEdit, historyStore, recordAddressAsClone, settleTextEdit, storedTextOf, updateTextEdit } from '../services/history/index.js'
import {
  caretInInlineCode,
  charInInlineCode,
  deleteVisibleRange,
  insertFileChipAtCursor,
  ensureTrailingTextNode,
  getCursorOffset,
  getSelectionRange,
  insertContentAtCursor,
  insertPillAtCursor,
  linkifyAfterInput,
  elementEndOffsets,
  repairInlineCode,
  serializeEditorDOM,
  setCursorAt,
  setCursorAtEnd,
  copiedSelection,
  setEditorContent,
  splitAtCursor,
  stepOverCodeMark,
  syncAutoLinks,
  toggleEmphasis,
  toggleInlineCode,
  clearFormatting,
  linkSelection,
  selectOffsets,
  selectWebLinkAround,
  unlinkSelection,
} from '../lib/editor-dom.js'
import { applyCodeEdit, codeSelection, normalizeCode } from '../lib/code-editor-dom.js'
import { asWebAddress, contentToPlainText, hasWebLink, joinContent, textToContent } from '../lib/render-links.js'
import { typedTaskPrefix } from '../lib/task.js'
import { typedFieldPrefix, type TypedField } from '../lib/field-prefix.js'
import { findTriggerQuery, takeOutQuery } from '../lib/trigger-query.js'
import { ignoreTrigger, offeredTrigger } from '../lib/ignored-triggers.js'
import { pasteLines, startsRow } from '../lib/paste-lines.js'
import { isRowHeld } from '../lib/row-hold.js'
import { takePasteAsClones } from '../lib/edit-menu.js'
import { ROWS_CLIPBOARD_MIME, TEXT_CLIPBOARD_MIME, emptyRowText, formatOrgLink, formatOrgWebLink, parseBlockUrl, pasteHasStructure } from '@aleph/shared'
import { saveFilesAsAssets } from '../lib/attachments.js'
import { ringRowBell } from '../lib/row-bell.js'
import { emphasisShortcut, isModKey } from '../lib/keys.js'
import { takeInserts } from '../lib/insert-link.js'
import { caretInOpenChip, repairInlineFormulas } from '../lib/inline-formula-edit.js'
import { repairFieldChips } from '../lib/formula-field-edit.js'
import { formulaTypedBy, unmakesFormula, workspaceFormulaOptions } from '../lib/formula-text.js'
import { TEXT_COMMAND_EVENT, hasTextSelection, type TextCommandDetail } from '../lib/text-commands.js'
import { FLUSH_EDIT_EVENT } from '../services/code-block.js'
import { caretAtTextEdge, caretLine, verticalGoalX } from '../lib/caret-lines.js'
import { indent, indentUnit, insertText, newline, outdent } from '../lib/code-edit.js'
import { deleteLinkBeforeCaret } from '../lib/link-backspace.js'
import { pasteScheme, placesOnPaste } from './place-shared.js'
import { useKeyboardRowSelection } from './useKeyboardRowSelection.js'
import { useTypingStepBreaks } from './useTypingStepBreaks.js'
import { useOutsideText } from './useOutsideText.js'
import { savesThroughCopy, useSharedText } from './useSharedText.js'
import { selectionTakesLink } from '../lib/selection-takes-link.js'
import { useDeferredLabels } from './useDeferredLabels.js'
import { useSaveOnUnmount } from './useSaveOnUnmount.js'
import { useCompositionRepair } from './useCompositionRepair.js'

interface UseBlockEditorProps {
  blockId: string
  initialContent: string
  divRef: React.RefObject<HTMLDivElement | null>
  onEnter: (head: string, tail: string) => void | Promise<void>
  // Enter mid-text leaves the tail in the row: `onEnter`'s owner cuts the row
  // to its head in the commit that shows the new row, so the tail goes from
  // one row to the next in one frame (docs/plans/u3a-one-commit-edits.md).
  // Without it, the row is cut at the key.
  holdSplitTail?: boolean
  // Called when Enter is pressed on an empty block. OutlineItem provides outdent
  // at depth > 0, no-op at root.
  onEnterEmpty: () => void | Promise<void>
  // Shift+Enter → create first child.
  onShiftEnter: () => void | Promise<void>
  // Alt+Enter → open the row's note, or go into it (O6). Absent where the
  // surface shows no notes.
  onAltEnter?: () => void
  onBackspaceEmpty: () => void | Promise<void>
  onMergeWithPrev: (currentContent: string) => void | Promise<void>
  onMergeWithNext: () => void
  // Cmd+Shift+Backspace or Cmd+Shift+Delete — "delete this instance". The
  // row owner wires this to:
  //   - OutlineItem: detach the placement (or smart-trash if singleton).
  //   - PropertyValueOutlineItem: remove the property value entry.
  onDeleteInstance?: (() => void | Promise<void>) | undefined
  onTab: () => void
  onShiftTab: () => void
  // Cmd/Ctrl+↑/↓ — move block among siblings.
  onMoveUp: () => void | Promise<void>
  onMoveDown: () => void | Promise<void>
  // `?` typed as the only character of an empty plain block: the OutlineItem
  // flips the block's kind to 'search' and seeds an empty filter.
  onSearchPrefix?: (() => void | Promise<void>) | undefined
  // Fired when the user pastes text spanning multiple lines. The hook has
  // already split the current block at the cursor (`head` / `tail`) and
  // updated the DOM to show `head + lines[0]`. The consumer is responsible
  // for persisting the new current-block content and creating sibling blocks
  // for `lines[1..N-1]` (with `tail` appended to the last line). Single-line
  // pastes are handled internally as plain-text insertion at the cursor.
  onMultiLinePaste?: (params: { head: string; tail: string; lines: string[]; before: string }) => void | Promise<void>
  // A paste of rows (docs/plans/rows-on-the-clipboard.md): Aleph's own
  // rows, or text with depth (Org headings, indentation, a list). They land
  // as whole rows and the row's text stays as it is: after the row, before
  // it from the row's start, in its place when it is empty. Absent where a
  // surface takes no rows; the paste then goes the old way.
  /** Rows pasted beside this one; resolves whether any landed. */
  onRowsPaste?: ((params: { payload: string | null; text: string; asClones: boolean; at: 'before' | 'after' | 'replace' }) => Promise<boolean> | void) | undefined
  // Cmd+D: a copy of the row right after it, the caret on the copy at
  // `caret`. Absent where a row can't be copied; the key rings the bell.
  onDuplicate?: ((caret: number) => void | Promise<void>) | undefined
  // A row that takes no siblings: a top-level Library row (O7), since the
  // Library files itself. Enter does nothing there, and a multi-line paste
  // joins its lines into the row's text.
  singleRow?: boolean | undefined
  // Cmd+Enter (O8): add a checkbox, or tick / untick it.
  onToggleTask?: (() => void) | undefined
  // "[] " or "TODO " typed first on the row (O8): the prefix is already
  // gone from the text when this runs.
  onTaskPrefix?: (() => void) | undefined
  // `name::` typed first on the row (docs/plans/ad-hoc-keys.md): the typing has closed on the text as typed.
  onFieldPrefix?: ((typed: TypedField) => void) | undefined
  // Where the row takes no tag, in a shared node for now: what `#` does in place of opening its list. The `#` stays text.
  refuseTag?: (() => void) | undefined
  // A code block's editor (C3, docs/plans/code-and-type.md): the code as
  // typed, over many lines. Enter adds a line, Tab and Shift+Tab indent,
  // and nothing in it is a link, a menu or inline code.
  code?: boolean
  // The code block's language as the highlighter reads it, for its indent.
  codeLanguage?: string | null
  // Cmd+Enter in a code block: out of it, to a new row after it.
  onCodeExit?: (() => void) | undefined
  // Backspace in an empty code block: a plain row again.
  onCodeEmptyBackspace?: (() => void) | undefined
  // "```" typed alone on a plain row (C3): it becomes a code block. The
  // backticks are already gone from the text when this runs.
  onCodePrefix?: (() => void | Promise<void>) | undefined
  // `=` typed at the end of a plain row (FX2; #1511): alone, or after a name where `names`; it becomes a formula, the `=` typed.
  formulaTyped?: { names: boolean; make: (typed: string) => void } | undefined
  // A formula row's editor (FX2, docs/plans/fx2-formula-rows.md 2.5): its text as the index keeps it, and Backspace
  // on `=` alone making the row plain. Enter leaves it whole, a paste is one line, and no tag, action, code or emphasis opens.
  formula?: { kept: (typed: string) => string; onUnmake: (shown: string) => void } | undefined
  // Whether `@` opens the mention list. Off in a value cell whose field
  // keeps only a pick: the field's own list picks there.
  mentions?: boolean
  // The row's origin as its list shows it (docs/plans/mcp-and-api.md, F6),
  // null for a row you typed. A surface that gives it marks a paste of text
  // that fills the empty row as pasted, a step of its own whose undo puts
  // the origin back.
  origin?: string | null | undefined
  // How the editor draws a block's text, where it isn't the text itself (a
  // tag's display name), for the text a write elsewhere gives it.
  shownText?: ((content: string) => string) | undefined
  // The editor took its block's text from a write elsewhere
  // (`useOutsideText`), as the editor draws it.
  onTextTaken?: ((text: string) => void) | undefined
}

/** The main process's refusal of a property name another one has. */
const NAME_TAKEN = /(Property|Tag) ".*" already exists/

export function useBlockEditor({
  blockId,
  initialContent,
  divRef,
  onEnter,
  holdSplitTail = false,
  onEnterEmpty,
  onShiftEnter,
  onAltEnter,
  onBackspaceEmpty,
  onMergeWithPrev,
  onMergeWithNext,
  onTab,
  onShiftTab,
  onMoveUp,
  onMoveDown,
  onSearchPrefix,
  onMultiLinePaste,
  onRowsPaste,
  onDuplicate,
  onDeleteInstance,
  singleRow = false,
  onToggleTask,
  onTaskPrefix,
  onFieldPrefix,
  refuseTag,
  code = false,
  codeLanguage = null,
  onCodeExit,
  onCodeEmptyBackspace,
  onCodePrefix,
  formulaTyped,
  formula,
  mentions = true,
  origin,
  shownText,
  onTextTaken,
}: UseBlockEditorProps) {
  const originRef = useRef(origin)
  originRef.current = origin
  const formulaRef = useRef(formula)
  formulaRef.current = formula
  const ctx = useOutlinerContext()
  const selectRowFrom = useKeyboardRowSelection()
  const { bump } = useDataVersion()
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // What the pending save will write, for the unmount below to write it.
  const pendingSave = useRef<string | null>(null)
  // The pending save, dropped: the step at hand writes the row's text itself.
  const dropSave = useCallback(() => { if (saveTimer.current) clearTimeout(saveTimer.current); saveTimer.current = null; pendingSave.current = null }, [])
  // Set when `?` turns the row into a search node; read and cleared by the
  // next beforeinput.
  const searchPrefixJustFired = useRef(false)

  // Every save bumps the block's topic so pills pointing to this block in
  // other editors pick up the new label (auto-rename). The autosave path
  // uses `rawLocalDataService` so each debounced 300ms tick doesn't push a
  // history command — typing is recorded as a single coalesced run by the
  // text-edit coalescer (see beginTextEdit / updateTextEdit / flushTextEdit).
  //
  // A property definition or a tag row cannot take a name another one has:
  // the main process refuses the save. That refusal is the one failure the row can
  // explain, so it is kept as state for the row to show, by whose name it
  // is (a tag's or a property's); the text stays in the editor so the user
  // can change it. Any other failure propagates as before.
  const [nameTaken, setNameTaken] = useState<'tag' | 'property' | null>(null)
  // The same, for the edit's end, and the text the main process refused.
  const nameTakenRef = useRef(false)
  const refusedContent = useRef<string | null>(null)
  // The refused name is another tag's: leaving it asks whether to join the
  // two (`commitTagName`, your answer of 2026-11-18), so the row keeps it
  // until answered. A field's goes back at once.
  const refusedTag = useRef(false)
  // A typing save deferred a rename's labels, and the edit hasn't ended:
  // `settleLabels` sends them once it does (`useDeferredLabels`).
  const { labelsDeferred, settleLabels } = useDeferredLabels(blockId, divRef)
  // Saves sent and not yet answered, and what each answered stored, for the
  // text a write elsewhere gives the editor (`useOutsideText`).
  const savesInFlight = useRef(0)
  const outsideStored = useRef<(c: string) => void>(() => {})
  const saveContent = useCallback(
    async (content: string) => {
      if (savesThroughCopy(blockId)) return true // A shared row's text goes through its copy (docs/plans/shared-node.md, D14).
      savesInFlight.current++
      try {
        // A typing save: a rename's labels wait for the edit to end
        // (`settleLabels`, docs/plans/other-names.md).
        labelsDeferred.current = true
        // A row its day draws from no block: its copy first, undone with the typing (`drawn-edits.ts`).
        if (drawnEntry(blockId) !== undefined) await makeDrawn([blockId], { typing: blockId, live: content })
        const stored = await rawLocalDataService.updateBlock(blockId, formulaRef.current?.kept(content) ?? content, null, { labelsLater: true })
        outsideStored.current(editorTextOf(stored))
      } catch (err) {
        if (NAME_TAKEN.test(String(err))) {
          nameTakenRef.current = true
          refusedContent.current = content
          refusedTag.current = String(err).includes('Tag "')
          setNameTaken(refusedTag.current ? 'tag' : 'property')
          return false
        }
        throw err
      } finally {
        savesInFlight.current--
      }
      nameTakenRef.current = false
      refusedContent.current = null
      setNameTaken(null)
      // Typing is still (motion rule 1): the list refresh moves no rows.
      bump(undefined, undefined, { travel: false })
      return true
    },
    [blockId, bump, labelsDeferred],
  )
  // A save still waiting on its timer, written now: for a key that acts on
  // the row in the main process (a paste of rows, Duplicate), which must
  // see what was typed.
  const flushPendingSave = useCallback(
    (el: HTMLElement) => {
      if (!saveTimer.current) return
      clearTimeout(saveTimer.current)
      saveTimer.current = null
      const content = serializeEditorDOM(el)
      updateTextEdit(blockId, content, null)
      void saveContent(content)
    },
    [blockId, saveContent],
  )

  // Snapshot of content at focus time — used to build the content history entry on blur.
  const focusSnapshot = useRef('')

  // A key that acts on the row (Enter, a merge, Tab, a move, a delete) is a
  // step of its own, and the typing before it is another, undone after it.
  // Both close here, before the key changes the text. The pending save goes
  // now: the main process takes calls in order, so the key's own write reads
  // the row as typed, and no late save lands on top of it.
  const closeTypingRun = useCallback(() => {
    const el = divRef.current
    if (!el) return
    const content = serializeEditorDOM(el)
    if (saveTimer.current) {
      clearTimeout(saveTimer.current)
      saveTimer.current = null
      void saveContent(content)
    }
    settleTextEdit(blockId, content)
  }, [blockId, divRef, saveContent])

  // A paste that filled the empty row, saved now as a step of its own: the
  // row's text and its origin, pasted, which the step's undo puts back as
  // it was (docs/plans/mcp-and-api.md, F6). The typing run the paste's
  // input opened holds nothing then, and the typing after it starts here.
  const savePasted = useCallback(
    (held: string, content: string) => {
      dropSave()
      if (savesThroughCopy(blockId)) return
      historyStore.rebaseText(blockId, content)
      const origin = { before: originRef.current ?? null, after: 'pasted' }
      void (async () => {
        savesInFlight.current++
        try {
          if (drawnEntry(blockId) !== undefined) await makeDrawn([blockId], { live: content })
          const stored = await rawLocalDataService.updateBlock(blockId, content, null, { labelsLater: true, origin })
          outsideStored.current(editorTextOf(stored))
        } finally {
          savesInFlight.current--
        }
        historyStore.run({ kind: 'updateBlock', blockId, before: held, after: content, beforeKind: null, afterKind: null, origin }, blockId)
        bump(undefined, undefined, { travel: false })
      })()
    },
    [blockId, bump, dropSave],
  )

  // The save 300 ms after the last edit; none of a text `stored` already (an undo's), kept as its own, trimmed as the index is.
  const scheduleSave = useCallback((serialized: string, stored?: string) => {
    dropSave()
    if (serialized === stored) { nameTakenRef.current = false; setNameTaken(null); outsideStored.current(codeRef.current ? serialized : serialized.trimEnd()); return }
    pendingSave.current = serialized
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null
      pendingSave.current = null
      void saveContent(serialized)
    }, 300)
  }, [dropSave, saveContent])

  // An edit in a code block, the browser's or the editor's own (C3).
  const codeChanged = useCallback((stored?: string) => {
    const el = divRef.current
    if (!el) return
    const serialized = serializeEditorDOM(el)
    updateTextEdit(blockId, serialized, null)
    scheduleSave(serialized, stored)
  }, [blockId, divRef, scheduleSave])

  // A code block's keys (C3). True when the key was the code block's;
  // arrows, moves and Cmd+Shift+Backspace stay the row's.
  const handleCodeKey = useCallback((e: React.KeyboardEvent<HTMLDivElement>, el: HTMLDivElement): boolean => {
    const code = serializeEditorDOM(el)
    const sel = codeSelection(el)
    if (e.key === 'Enter') {
      e.preventDefault()
      // Cmd+Enter leaves for a new row after the block; Alt+Enter opens the
      // note and Shift+Enter makes a first child, as on any row.
      if (isModKey(e) || e.altKey || e.shiftKey) {
        closeTypingRun()
        if (isModKey(e)) handlersRef.current.onCodeExit?.()
        else if (e.altKey) handlersRef.current.onAltEnter?.()
        else void handlersRef.current.onShiftEnter()
        return true
      }
      if (sel !== null) {
        applyCodeEdit(el, newline(code, sel.start, sel.end))
        codeChanged()
      }
      return true
    }
    if (e.key === 'Tab') {
      e.preventDefault()
      if (sel !== null) {
        const unit = indentUnit(code, codeLanguageRef.current)
        applyCodeEdit(el, (e.shiftKey ? outdent : indent)(code, sel.start, sel.end, unit))
        codeChanged()
      }
      return true
    }
    if ((e.key === 'Backspace' || e.key === 'Delete') && !(isModKey(e) && e.shiftKey)) {
      // Empty, the block becomes a plain row again; at its edges a key
      // that would join it to a row rings instead.
      if (e.key === 'Backspace' && code === '') {
        e.preventDefault()
        closeTypingRun()
        handlersRef.current.onCodeEmptyBackspace?.()
        return true
      }
      const atEdge = sel !== null && sel.start === sel.end && (e.key === 'Backspace' ? sel.start === 0 : sel.end === code.length)
      if (atEdge) {
        e.preventDefault()
        ringRowBell(el)
      }
      return true
    }
    // No inline code inside code.
    if (isModKey(e) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'e') {
      e.preventDefault()
      ringRowBell(el)
      return true
    }
    // An `@` over a selection is typed, as every other key.
    return e.key === '@'
  }, [closeTypingRun, codeChanged])

  // "```" typed alone on a plain row (C3): the backticks go, and the row
  // becomes a code block. A ref, so the composition's end can ask too: a
  // backtick is a dead key on many layouts.
  const onCodePrefixRef = useRef(onCodePrefix)
  onCodePrefixRef.current = onCodePrefix
  const codePrefixRef = useRef<() => boolean>(() => false)
  codePrefixRef.current = () => {
    const el = divRef.current
    const fire = onCodePrefixRef.current
    if (!el || !fire || codeRef.current) return false
    if (el.textContent !== '```' || getCursorOffset(el) !== 3) return false
    el.textContent = ''
    dropSave()
    // The backticks were never text: the typing closes on the row without them.
    settleTextEdit(blockId, '')
    void fire()
    return true
  }

  // Mention state: non-null while the user is typing an @mention query.
  const [mentionQuery, setMentionQuery] = useState<string | null>(null)
  // Mirrors mentionAnchorRef / tagAnchorRef as state so the popups can
  // anchor to the trigger character. The refs stay authoritative for
  // insertion; these exist purely for rendering.
  const [mentionAnchor, setMentionAnchor] = useState<number | null>(null)
  const [tagAnchor, setTagAnchor] = useState<number | null>(null)
  // Character offset of the `@` that triggered mention mode.
  const mentionAnchorRef = useRef<number>(-1)
  // Synchronous ref so handleKeyDown can check without depending on state.
  const isMentionOpenRef = useRef(false)
  useEffect(() => { isMentionOpenRef.current = mentionQuery !== null }, [mentionQuery])

  // Tag autocomplete state: non-null while the user is typing a #tag query.
  const [tagQuery, setTagQuery] = useState<string | null>(null)
  /** Whether the open `#` starts a word (`TriggerQuery.wordStart`). */
  const [tagWordStart, setTagWordStart] = useState(true)
  const tagAnchorRef = useRef<number>(-1)
  const isTagOpenRef = useRef(false)
  useEffect(() => { isTagOpenRef.current = tagQuery !== null }, [tagQuery])

  // The row's actions (K1): non-null while a `/` query is being typed.
  const [slashQuery, setSlashQuery] = useState<string | null>(null)
  const [slashAnchor, setSlashAnchor] = useState<number | null>(null)
  const slashAnchorRef = useRef<number>(-1)
  const isSlashOpenRef = useRef(false)
  useEffect(() => { isSlashOpenRef.current = slashQuery !== null }, [slashQuery])

  // Selection-mention state: non-null while the user has invoked `@` with a
  // non-collapsed selection. The selected text becomes the pill label and the
  // captured offsets identify which range to replace on confirm. `href` is
  // the address of the web link the selection was inside, the whole link
  // selected: the picker opens on it, to change or remove it.
  const [selectionMention, setSelectionMention] = useState<
    { start: number; end: number; label: string; href?: string } | null
  >(null)
  const isSelectionMentionOpenRef = useRef(false)
  // A step of typing also ends where a Mac text field ends one: a caret moved
  // by a click or an arrow, a switch between typing and deleting.
  useTypingStepBreaks(
    divRef,
    blockId,
    () => isMentionOpenRef.current || isTagOpenRef.current || isSlashOpenRef.current || isSelectionMentionOpenRef.current,
  )
  useEffect(() => { isSelectionMentionOpenRef.current = selectionMention !== null }, [selectionMention])

  const singleRowRef = useRef(singleRow)
  singleRowRef.current = singleRow
  const codeRef = useRef(code)
  codeRef.current = code
  const codeLanguageRef = useRef(codeLanguage)
  codeLanguageRef.current = codeLanguage
  const holdSplitTailRef = useRef(holdSplitTail)
  holdSplitTailRef.current = holdSplitTail

  // Stable ref so keydown handler never needs to be recreated when callbacks change.
  const handlers = {
    onEnter, onEnterEmpty, onShiftEnter, onAltEnter, onBackspaceEmpty, onMergeWithPrev, onMergeWithNext, onTab, onShiftTab,
    onMoveUp, onMoveDown, onMultiLinePaste, onRowsPaste, onDuplicate, onDeleteInstance, onToggleTask, onCodeExit, onCodeEmptyBackspace,
  }
  const handlersRef = useRef(handlers)
  useEffect(() => {
    handlersRef.current = handlers
  })

  // Set initial content on mount only — content is then owned by the DOM.
  // Inline links are rendered as atomic pills; raw text between them is
  // placed in text nodes so the browser can edit it.
  //
  // If the caller pre-seeded the DOM via `dangerouslySetInnerHTML`
  // (renderEditorHtml from editor-dom.ts), the editable already has the
  // matching DOM and we skip the rewrite — that avoids the post-mount
  // "bullets first, content fills in after" lag visible on large
  // outlines like Library.
  useEffect(() => {
    const el = divRef.current
    if (!el) return
    if (el.firstChild) return
    setEditorContent(el, initialContent)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount only, the initial content is written once
  }, [])

  // Register with OutlinerContext so requestFocus / forcePendingFocus work.
  // When col is provided (e.g. reify-on-type prepend wants caret at offset 1),
  // honor it via setCursorAt so the caret lands at the same moment focus
  // arrives — no rAF retry to lose the race against subsequent keystrokes.
  useEffect(() => {
    const focusFn = (col?: number) => {
      const el = divRef.current
      if (!el) return
      el.focus()
      if (col !== undefined) {
        setCursorAt(el, col)
        return
      }
      // Default: caret at end.
      setCursorAtEnd(el)
    }
    ctx.registerBlock(blockId, focusFn)
    return () => { ctx.unregisterBlock(blockId) }
  }, [blockId, ctx, divRef])

  // A pending save goes out on unmount, and the typing run with it; the
  // edit ends with the row.
  useSaveOnUnmount(blockId, { saveTimer, pendingSave, save: saveContent, settleLabels })

  const closeMention = useCallback(() => {
    setMentionQuery(null)
    setMentionAnchor(null)
    mentionAnchorRef.current = -1
  }, [])

  const closeTag = useCallback(() => {
    setTagQuery(null)
    setTagAnchor(null)
    tagAnchorRef.current = -1
  }, [])

  // Escape, or the menu's Ignore row: the trigger stays text, and no key
  // after it opens the menu again (lib/ignored-triggers.ts).
  const ignoreMention = useCallback(() => {
    if (mentionAnchorRef.current !== -1) ignoreTrigger(blockId, 'mention', mentionAnchorRef.current)
    closeMention()
  }, [blockId, closeMention])
  const ignoreTag = useCallback(() => {
    if (tagAnchorRef.current !== -1) ignoreTrigger(blockId, 'tag', tagAnchorRef.current)
    closeTag()
  }, [blockId, closeTag])

  const closeSlash = useCallback(() => {
    setSlashQuery(null)
    setSlashAnchor(null)
    slashAnchorRef.current = -1
  }, [])

  // Takes the `/query` text out and saves, before an action runs (K1): the
  // query was never text.
  const removeSlashQuery = useCallback(() => {
    const el = divRef.current
    if (!el || !takeOutQuery(el, slashAnchorRef.current)) return
    closeSlash()
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null }
    const content = serializeEditorDOM(el)
    updateTextEdit(blockId, content, null)
    void saveContent(content)
  }, [blockId, divRef, closeSlash, saveContent])

  // Strips the `#query` text from content, saves, and closes the tag popup.
  // The caller is responsible for calling addTag with the selected tag name.
  const applyTag = useCallback<(tag: string) => void>(
    () => {
      const el = divRef.current
      if (!el || !takeOutQuery(el, tagAnchorRef.current)) return
      closeTag()
      if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null }
      // The query was never text: the typing run reads the row without it.
      const content = serializeEditorDOM(el)
      updateTextEdit(blockId, content, null)
      void saveContent(content)
    },
    [blockId, divRef, closeTag, saveContent],
  )

  const insertMention = useCallback(
    (id: string, label: string) => {
      const el = divRef.current
      if (!el) return
      const anchor = mentionAnchorRef.current
      if (anchor === -1) return
      // The whitespace typed after the name stays as text after the pill,
      // with the caret after it: the menu spans words, so "@Livia Maranda "
      // and a pick put the space inside the link or lost it, and the next
      // word joined the label (TASKS.md, 2026-10-08).
      const caret = getCursorOffset(el)
      const trailing = /\s+$/u.exec(el.textContent.slice(anchor, caret))?.[0] ?? ''
      if (trailing.length > 0) setCursorAt(el, caret - trailing.length)
      insertPillAtCursor(el, id, label, anchor)
      if (trailing.length > 0) setCursorAt(el, anchor + label.length + trailing.length)
      closeMention()
      // Cancel any pending debounced save and write immediately.
      if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null }
      // The pill is typing: the run ends with it, and redo puts it back.
      const content = serializeEditorDOM(el)
      updateTextEdit(blockId, content, null)
      void saveContent(content)
    },
    [blockId, divRef, closeMention, saveContent],
  )

  // Text put in from outside the editor (2.8 of FX3): Cmd+F's "insert a link"
  // at the caret the box left, a formula's pick or pointed link over the word
  // typed. It is typing, as an @-mention's pill is: undo takes it out.
  useEffect(() => {
    const el = divRef.current
    if (!el) return
    el.setAttribute('data-accepts-links', '')
    const stop = takeInserts(el, () => {
      repairFieldChips(el)
      if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null }
      const content = serializeEditorDOM(el)
      updateTextEdit(blockId, content, null)
      void saveContent(content)
    })
    return () => {
      stop()
      el.removeAttribute('data-accepts-links')
    }
  }, [divRef, blockId, saveContent])

  // A surface about to change the row (the menu's "Turn into code block")
  // asks for the pending save first, so it reads the row as typed.
  useEffect(() => {
    const el = divRef.current
    if (!el) return
    const onFlush = () => { closeTypingRun() }
    el.addEventListener(FLUSH_EDIT_EVENT, onFlush)
    return () => { el.removeEventListener(FLUSH_EDIT_EVENT, onFlush) }
  }, [divRef, closeTypingRun])

  // The text actions with no keys (docs/plans/selection-toolbar.md), from
  // the selection toolbar or the palette: Clear formatting, a step of its
  // own as the shortcuts are, and Link, the picker `@` opens on a
  // selection. A code block takes neither.
  useEffect(() => {
    const el = divRef.current
    if (!el || code) return
    el.setAttribute('data-formats', mentions ? 'links' : '')
    const onCommand = (e: Event) => {
      const { command } = (e as CustomEvent<TextCommandDetail>).detail
      if (command === 'link') {
        // Inside a web link, the caret alone will do: the link is the selection.
        const around = mentions ? selectWebLinkAround(el) : null
        const range = getSelectionRange(el)
        if (!mentions || range === null || range.start === range.end || range.label.length === 0) {
          ringRowBell(el)
          return
        }
        isSelectionMentionOpenRef.current = true
        setSelectionMention({ start: range.start, end: range.end, label: range.label, ...(around ? { href: around.href } : {}) })
        return
      }
      closeTypingRun()
      if (clearFormatting(el) === 'refused') {
        ringRowBell(el)
        return
      }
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
  }, [divRef, blockId, code, mentions, closeTypingRun, saveContent])

  // A composition beside a code span's hidden mark shows, and the repair
  // waits for its end (C2); a code block's is the browser's own, and its end
  // may finish typing "```" on a plain row (C3).
  useCompositionRepair(divRef, codeRef, codePrefixRef)

  const closeSelectionMention = useCallback(() => {
    isSelectionMentionOpenRef.current = false
    setSelectionMention(null)
  }, [])

  // Replace the captured selection range with a pill linking to `id`. The
  // editor may have lost focus to the popup's search input, so we re-focus
  // and reposition the cursor before mutating the DOM.
  const insertSelectionMention = useCallback(
    (id: string, label: string) => {
      const el = divRef.current
      if (!el) return
      const sm = selectionMention
      if (!sm) return
      el.focus()
      setCursorAt(el, sm.end)
      insertPillAtCursor(el, id, label, sm.start)
      closeSelectionMention()
      if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null }
      const content = serializeEditorDOM(el)
      updateTextEdit(blockId, content, null)
      void saveContent(content)
    },
    [blockId, divRef, selectionMention, closeSelectionMention, saveContent],
  )

  // The picker's web link choices, on the selection it captured: Link to an
  // address (a new link, or a link's new address) and Remove link. A step of
  // its own, as a paste of an address over the selection is.
  const editCapturedSelection = useCallback(
    (edit: (el: HTMLElement) => 'changed' | 'refused') => {
      const el = divRef.current
      const sm = selectionMention
      if (!el || !sm) return
      el.focus()
      closeSelectionMention()
      closeTypingRun()
      selectOffsets(el, sm.start, sm.end)
      if (edit(el) === 'refused') {
        ringRowBell(el)
        return
      }
      const content = serializeEditorDOM(el)
      updateTextEdit(blockId, content, null)
      settleTextEdit(blockId, content)
      void saveContent(content)
    },
    [blockId, divRef, selectionMention, closeSelectionMention, closeTypingRun, saveContent],
  )
  const linkSelectionToAddress = useCallback(
    (href: string) => { editCapturedSelection((el) => linkSelection(el, href)) },
    [editCapturedSelection],
  )
  const unlinkSelectionMention = useCallback(() => { editCapturedSelection(unlinkSelection) }, [editCapturedSelection])

  const { bound: sharedBound, othersIn: othersInRow } = useSharedText(divRef, blockId, () => isMentionOpenRef.current || isTagOpenRef.current || isSlashOpenRef.current || isSelectionMentionOpenRef.current)
  // A write elsewhere changed this block (this window's, another window's,
  // the main process's own, a reload from the file, another device's): the
  // editor takes the text once the writes pause, unless it holds text the
  // index doesn't have yet (docs/plans/open-editors-take-their-text.md).
  const outside = useOutsideText({
    blockId, ref: divRef, shown: shownText, kept: formula?.kept,
    busy: () => sharedBound() || saveTimer.current !== null || savesInFlight.current > 0 || isMentionOpenRef.current || isTagOpenRef.current
      || isSlashOpenRef.current || isSelectionMentionOpenRef.current || nameTakenRef.current
      || (divRef.current !== null && isRowHeld(divRef.current)),
    onTaken: (text) => { focusSnapshot.current = text; onTextTaken?.(text) },
  })
  outsideStored.current = outside.stored

  // Snapshot content when the block gains focus, for the history entry on blur.
  const handleFocus = useCallback(() => {
    const el = divRef.current
    const before = el ? serializeEditorDOM(el) : ''
    focusSnapshot.current = before
    // Open a typing run so any subsequent input is captured against this
    // initial snapshot. The coalescer commits a single updateBlock command
    // on idle / blur / structural action / before any undo.
    beginTextEdit(blockId, before, null)
  }, [blockId, divRef])

  // On blur: flush pending save and commit the active typing run.
  const handleEditorBlur = useCallback(() => {
    const el = divRef.current
    if (!el) return
    // Leaving the row ends the word being typed: a URL there is a link now.
    // In code it stays text (C3).
    if (!codeRef.current) syncAutoLinks(el, null)
    let content = serializeEditorDOM(el)
    // And the text ends where its last character does: what a load reads of
    // a heading (the parser trims its end), so the file and the index stay
    // equal; a space typed at the end goes once the row is left (a3e5d771,
    // your answer of 2026-10-23). Code keeps its text whole (C3). A row Cmd+F's
    // box or the file picker holds isn't left yet: the space stays for the
    // link or the file to land after it, and goes when the row is let go
    // with the caret elsewhere (`lib/row-hold.ts`, its settling blur). Another
    // member's caret in a shared row holds it too: the space may be theirs.
    const trimmed = codeRef.current || isRowHeld(el) || othersInRow() ? content : content.replace(/\s+$/u, '')
    // A field's or a tag's row left on a name another one has goes back to
    // the name it had when the edit began, and its "name taken" goes with it
    // (your answer of 2026-11-13). Known already, it goes back before the
    // typing's step closes, so the edit leaves no step; a refusal of the
    // save this blur sends puts the name back when it comes.
    const goBack = (inStep: boolean) => {
      const was = focusSnapshot.current
      setEditorContent(el, was)
      if (inStep) updateTextEdit(blockId, was, null)
      nameTakenRef.current = false
      refusedContent.current = null
      setNameTaken(null)
      void saveContent(was)
    }
    // A tag's: the row's own blur asks to join (`commitTagName`), and puts
    // the name back on a Cancel; only the hint goes now.
    const leaveToJoin = () => {
      nameTakenRef.current = false
      refusedContent.current = null
      setNameTaken(null)
    }
    const backAfter = (ok: boolean | undefined) => {
      if (ok !== false || document.activeElement === el) return
      if (refusedTag.current) leaveToJoin()
      else goBack(false)
    }
    if (nameTakenRef.current && !isRowHeld(el) && saveTimer.current === null && refusedContent.current === trimmed) {
      pendingSave.current = null
      if (refusedTag.current) leaveToJoin()
      else goBack(true)
    } else if (trimmed !== content) {
      content = trimmed
      setEditorContent(el, content)
      updateTextEdit(blockId, content, null)
      if (saveTimer.current) clearTimeout(saveTimer.current)
      saveTimer.current = null
      pendingSave.current = null
      void saveContent(content).then(backAfter)
    } else if (saveTimer.current) {
      clearTimeout(saveTimer.current)
      saveTimer.current = null
      void saveContent(content).then(backAfter)
    }
    settleLabels()
    flushTextEdit()
    // Leaving the row cuts a version of the history, after the save above,
    // which IPC keeps first (docs/plans/history.md, When it commits).
    void rawLocalDataService.historyCut().catch((e: unknown) => { console.error('[history] cutting a version failed', e) })
    // A menu open on the row closes with it. Nothing else could once the
    // row has lost the keys: Escape reaches the editor alone. A click on a
    // suggestion keeps the focus here (its button prevents the mousedown),
    // so it lands before this runs.
    if (isMentionOpenRef.current) closeMention()
    if (isTagOpenRef.current) closeTag()
    if (isSlashOpenRef.current) closeSlash()
  }, [blockId, divRef, saveContent, settleLabels, closeMention, closeTag, closeSlash, othersInRow])

  const handleKeyDown = useCallback(
    async (e: React.KeyboardEvent<HTMLDivElement>) => {
      const el = divRef.current
      if (!el) return

      // Close autocomplete popups on Escape; a mention's or a tag's trigger
      // stays text from then on.
      if (e.key === 'Escape' && (isMentionOpenRef.current || isTagOpenRef.current || isSlashOpenRef.current || isSelectionMentionOpenRef.current)) {
        e.preventDefault()
        ignoreMention()
        ignoreTag()
        closeSlash()
        setSelectionMention(null)
        isSelectionMentionOpenRef.current = false
        return
      }

      // Esc with no popup open → blur the editor. Gives users a quick way
      // to "exit" a node without clicking elsewhere; the existing blur path
      // handles auto-trash, sole-link → clone conversion, etc.
      if (e.key === 'Escape') {
        e.preventDefault()
        el.blur()
        return
      }

      // Cmd+D: a copy of the row right after it, code blocks included
      // (docs/plans/rows-on-the-clipboard.md). The row saves first.
      if (isModKey(e) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        const duplicate = handlersRef.current.onDuplicate
        if (!duplicate) {
          ringRowBell(el)
          return
        }
        closeTypingRun()
        flushPendingSave(el)
        void duplicate(getCursorOffset(el))
        return
      }

      // A code block's own keys (C3). Arrows, moves and Cmd+Shift+Backspace
      // go on to the row's handling below.
      if (codeRef.current && handleCodeKey(e, el)) return

      // While the selection-mention popup is open, the editor still has focus
      // until the popup's input takes over via autoFocus. Any keystroke that
      // races into that gap mutates the captured range and leaves stray
      // characters behind, so swallow them all here.
      if (isSelectionMentionOpenRef.current) {
        e.preventDefault()
        return
      }

      // `@` with a non-collapsed selection inside this editor → open the
      // selection-mention popup. The selected text becomes the pill label
      // (and the initial filter for matching nodes); a search box on the
      // popup lets the user refine further. Don't gate on Alt/Option —
      // many keyboard layouts (Portuguese, German, etc.) produce `@` via
      // Option+2 or AltGr+Q, where `e.altKey` is true.
      if (mentions && e.key === '@' && !e.metaKey && !e.ctrlKey) {
        const selected = getSelectionRange(el)
        if (selected && selected.start !== selected.end && selected.label.length > 0) {
          e.preventDefault()
          const around = selectWebLinkAround(el)
          const range = around ? getSelectionRange(el) ?? selected : selected
          // Flip the ref synchronously so the *next* keystroke (the user's
          // potential follow-up "g" or whatever) hits the guard above
          // instead of the contenteditable's native handling.
          isSelectionMentionOpenRef.current = true
          setSelectionMention({ start: range.start, end: range.end, label: range.label, ...(around ? { href: around.href } : {}) })
          return
        }
      }

      // Cmd+B, Cmd+I, Cmd+U, Cmd+Shift+X: emphasis on the selection, or for
      // what is typed next (E1). A step of its own, after the typing before
      // it. Chrome's own <b>, <i> and <u> are kept out.
      const emphasis = emphasisShortcut(e)
      if (emphasis !== null) {
        e.preventDefault()
        closeTypingRun()
        if (formulaRef.current !== undefined || toggleEmphasis(el, emphasis) === 'refused') {
          ringRowBell(el)
          return
        }
        const content = serializeEditorDOM(el)
        updateTextEdit(blockId, content, null)
        settleTextEdit(blockId, content)
        void saveContent(content)
        return
      }

      // Cmd+E: inline code on the selection, or off the code the caret is
      // in (C2). A step of its own, after the typing before it.
      if (isModKey(e) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'e') {
        e.preventDefault()
        closeTypingRun()
        if (formulaRef.current !== undefined || toggleInlineCode(el) === 'refused') {
          ringRowBell(el)
          return
        }
        const content = serializeEditorDOM(el)
        updateTextEdit(blockId, content, null)
        settleTextEdit(blockId, content)
        void saveContent(content)
        return
      }

      // Beside a code span's hidden mark, Backspace and Delete step across
      // it first, and act on the character beyond (C2).
      // Failing that, a link at the row's end goes whole (`deleteLinkBeforeCaret`).
      if ((e.key === 'Backspace' || e.key === 'Delete') && !isModKey(e) && !e.altKey && !stepOverCodeMark(el, e.key) && e.key === 'Backspace' && deleteLinkBeforeCaret(el, e)) return

      if (e.key === 'Enter') {
        e.preventDefault()

        // Refused on purpose (a top-level Library row takes no siblings): the
        // row shakes, so the key reads as heard.
        const plain = !isModKey(e) && !e.altKey && !e.shiftKey
        if (plain && singleRowRef.current) {
          ringRowBell(el)
          return
        }
        closeTypingRun()

        // Cmd+Enter → the row's checkbox (O8).
        if (isModKey(e)) {
          handlersRef.current.onToggleTask?.()
          return
        }

        // Alt+Enter → the row's note (O6).
        if (e.altKey) {
          handlersRef.current.onAltEnter?.()
          return
        }

        // Shift+Enter → create first child.
        if (e.shiftKey) {
          void handlersRef.current.onShiftEnter()
          return
        }

        const canonical = serializeEditorDOM(el)

        // Empty block + Enter → outdent (or no-op at root).
        if (canonical.length === 0) {
          void handlersRef.current.onEnterEmpty()
          return
        }
        // A formula stays whole: Enter anywhere in it makes a plain row below (FX2).
        if (formulaRef.current !== undefined) {
          void handlersRef.current.onEnter(canonical, '')
          return
        }

        // A selection is cut out by the split: the row keeps what came before
        // it, the new row holds what came after, and the selected text is in
        // neither (`splitAtCursor`).
        const selection = window.getSelection()
        const selected = selection !== null && selection.rangeCount > 0 && !selection.getRangeAt(0).collapsed
        const offset = getCursorOffset(el)
        const { head, tail } = splitAtCursor(el)

        if (offset === 0) {
          // Enter at position 0 — create sibling above without modifying this block's DOM.
          // OutlineItem.handleEnter detects head==='' && tail===canonical and handles this.
          void handlersRef.current.onEnter(head, tail)
          return
        }

        if (tail === '') {
          // Cursor at end — DOM already shows `head`. Rewriting via
          // setEditorContent would destroy the caret and the focus never
          // makes it to the new (empty) block. A selection that reaches the
          // end is still in the DOM, and goes with the cut: held, the row's
          // commit that shows the new row drops it.
          if (selected && !holdSplitTailRef.current) setEditorContent(el, head)
          void handlersRef.current.onEnter(head, tail)
          return
        }

        // Normal split: the current block shows `head`, at once or, held, in
        // the commit that shows the new row. The new row drops the spaces it
        // would start with: a heading can't start with one in Org, so the
        // file loses them on the next load, and the row should read now as
        // it will then.
        if (!holdSplitTailRef.current) setEditorContent(el, head)
        void handlersRef.current.onEnter(head, tail.replace(/^\s+/u, ''))
        return
      }

      // Cmd+Shift+Backspace / Cmd+Shift+Delete — "delete this instance", as
      // Workflowy deletes a row. The row owner's onDeleteInstance detaches
      // the placement (or removes the property value) without touching
      // `blocks.content`. Plain Cmd+Backspace and Cmd+Delete are the Mac's
      // delete to the start and end of the line, and reach the text below;
      // at the edge of the text they merge rows, as Backspace does. Falls
      // through to that when the row didn't supply a callback.
      if ((e.key === 'Backspace' || e.key === 'Delete') && isModKey(e) && e.shiftKey) {
        const cb = handlersRef.current.onDeleteInstance
        if (cb) {
          e.preventDefault()
          closeTypingRun()
          await cb()
          return
        }
      }

      if (e.key === 'Backspace') {
        const canonical = serializeEditorDOM(el)
        // So is the `=` that made a formula, alone or after its name, the caret after it: the row is plain again (FX2; #1511).
        const unmake = formulaRef.current !== undefined && unmakesFormula(canonical, el.textContent, getCursorOffset(el)) ? () => formulaRef.current?.onUnmake(canonical) : undefined
        if (canonical.length === 0 || (unmake !== undefined && window.getSelection()?.isCollapsed)) {
          e.preventDefault()
          closeTypingRun()
          void (unmake ?? handlersRef.current.onBackspaceEmpty)()
          return
        }
        if (window.getSelection()?.isCollapsed && getCursorOffset(el) === 0) {
          e.preventDefault()
          closeTypingRun()
          void handlersRef.current.onMergeWithPrev(canonical)
          return
        }
        return
      }

      if (e.key === 'Delete') {
        const visibleLen = el.textContent?.length ?? 0
        const sel = window.getSelection()
        if (sel?.isCollapsed && getCursorOffset(el) === visibleLen) {
          e.preventDefault()
          closeTypingRun()
          handlersRef.current.onMergeWithNext()
          return
        }
        // Let the browser handle normal forward-delete within the block.
        return
      }

      if (e.key === 'Tab') {
        e.preventDefault()
        closeTypingRun()
        if (e.shiftKey) handlersRef.current.onShiftTab()
        else handlersRef.current.onTab()
        return
      }

      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const up = e.key === 'ArrowUp'
        // Cmd+Shift+↑/↓ — move block among siblings.
        if (isModKey(e) && e.shiftKey) {
          e.preventDefault()
          closeTypingRun()
          if (up) void handlersRef.current.onMoveUp()
          else void handlersRef.current.onMoveDown()
          return
        }
        // Cmd+↑/↓ collapse and expand, at the outline's window listener
        // (`useOutlinerShortcuts`). Ctrl on the Mac is the system's.
        if (e.metaKey || e.ctrlKey) return

        // Shift+↑/↓ (and Shift+Opt) extend the text selection natively. Once
        // it reaches the start or end of the text, the next press selects
        // the row.
        if (e.shiftKey) {
          if (!caretAtTextEdge(el, up ? 'start' : 'end')) return
          e.preventDefault()
          selectRowFrom(el, up ? 'up' : 'down', serializeEditorDOM(el).length === 0)
          return
        }

        // Opt+↑/↓ move by paragraph, natively. A row is a paragraph: from
        // its start, Opt+↑ goes to the start of the row above; from its
        // end, Opt+↓ to the end of the row below.
        if (e.altKey) {
          const sel = window.getSelection()
          if (!sel?.isCollapsed || !caretAtTextEdge(el, up ? 'start' : 'end')) return
          e.preventDefault()
          if (up) ctx.focusPrev('start')
          else ctx.focusNext('end')
          return
        }

        // Plain ↑/↓ move a visual line, natively, and leave the row from its
        // first or last line, keeping the caret's x. With no row to go to, ↑
        // takes the caret to the start of the text, as the Mac does. An
        // empty row has no line to measure: it is one line, at its left.
        const line = caretLine(el)
        if (line && !(up ? line.first : line.last)) return
        const landing = { x: verticalGoalX(line?.x ?? el.getBoundingClientRect().left) }
        if (up) {
          if (ctx.peekPrev() === null) return
          e.preventDefault()
          ctx.focusPrev(landing)
          return
        }
        e.preventDefault()
        // On the outline's last row, the caret first goes to the end of the
        // text, and only the next ArrowDown leaves for the references below:
        // from the end, Enter adds a row.
        const next = ctx.peekNext()
        const inReferences = el.closest('.references-section') !== null
        const leavesOutline = next === null || (!inReferences && next.closest('.references-section') !== null)
        if (leavesOutline && !caretAtTextEdge(el, 'end')) {
          setCursorAtEnd(el)
          return
        }
        ctx.focusNext(landing)
        return
      }
    },
    [ctx, divRef, blockId, ignoreMention, ignoreTag, closeTypingRun, saveContent, selectRowFrom, handleCodeKey, mentions, closeSlash, flushPendingSave],
  )

  const handleInput = useCallback((e: React.FormEvent<HTMLDivElement>) => {
    const el = divRef.current
    if (!el) return
    // A code block: the browser's edit put back in shape, and saved. No
    // trigger, link or inline code reads it (C3).
    if (codeRef.current) {
      // A composition's DOM is the browser's until it ends.
      if (!(e.nativeEvent as InputEvent).isComposing) normalizeCode(el)
      codeChanged(storedTextOf(e.nativeEvent))
      return
    }
    // "```" alone on a plain row makes it a code block (C3), before inline
    // code reads the backticks.
    if (!(e.nativeEvent as InputEvent).isComposing && codePrefixRef.current()) return
    // Ensure a trailing text node when the last child is an atomic
    // (`contenteditable="false"`) pill span. Without it, browsers can't
    // anchor the caret immediately after the pill and snap it to the
    // editor's right edge — visible after the user backspaces the
    // tail text off a reify-wrapper down to just the mention pill.
    // setEditorContent already does this for its imperative writes;
    // native browser edits bypass setEditorContent, so we patch after
    // the fact here. ZWSPs are stripped by serializeEditorDOM, so the
    // canonical content stays clean.
    ensureTrailingTextNode(el)
    // Code spans back in shape, and backticks just closed around text made
    // code (C2), before anything reads the text. A formula holds no code (FX2),
    // nor does a sentence's open formula, where no trigger opens (FX5 2.22).
    const inFormula = caretInOpenChip(el)
    if (formulaRef.current === undefined && !inFormula) repairInlineCode(el, { event: e.nativeEvent })
    if (formulaRef.current === undefined) repairInlineFormulas(el)
    if ((formulaRef.current !== undefined || inFormula) && !(e.nativeEvent as InputEvent).isComposing) repairFieldChips(el)
    // Mention/tag trigger detection runs against visible text (what the user
    // sees and typed), not the canonical form with `[[id:uuid][...]]`.
    const visible = el.textContent
    const cursorOffset = getCursorOffset(el)
    // `?` as the only character of a plain block converts it to a search
    // node. Detected before the autocomplete logic runs so we don't try to
    // open `@`/`#` popups on a row that's about to flip kinds.
    if (onSearchPrefix && visible === '?' && cursorOffset === 1) {
      el.textContent = ''
      searchPrefixJustFired.current = true
      if (saveTimer.current) clearTimeout(saveTimer.current)
      // The `?` was never text: the typing closes on the row without it.
      settleTextEdit(blockId, '')
      // Don't await — flipping kind is fire-and-forget; the bump in the
      // OutlineItem callback re-renders the row with the search panel.
      void onSearchPrefix()
      return
    }
    // `=` typed alone, or after a name at the end of a plain row, makes it a formula at the key (FX2; #1511): the `=` stays, typed.
    const typedFormula = formulaTyped ? formulaTypedBy(e.nativeEvent as InputEvent, { visible, caret: cursorOffset, canonical: () => serializeEditorDOM(el) }, formulaTyped.names) : null
    if (formulaTyped && typedFormula !== null) {
      if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null }
      settleTextEdit(blockId, typedFormula)
      formulaTyped.make(typedFormula)
      return
    }
    // "[] " or "TODO " typed first on a row makes it a task (O8); the
    // prefix leaves the text, and the rest of the row stays as it was.
    const prefix = onTaskPrefix ? typedTaskPrefix(visible, cursorOffset) : 0
    if (prefix > 0 && onTaskPrefix) {
      deleteVisibleRange(el, 0, prefix)
      setCursorAt(el, 0)
      // Nor was the prefix: the typing closes on the row without it, and the
      // box is the step after.
      settleTextEdit(blockId, serializeEditorDOM(el))
      onTaskPrefix()
    }
    // With a prefix just removed, the caret sits at the start: nothing is
    // before it to open a popup on. A paste is text, whatever it holds: the
    // menus open on typing alone, and only where a word starts
    // (`findTriggerQuery`).
    const pasted = (e.nativeEvent as InputEvent).inputType === 'insertFromPaste'
    // `name::` typed first makes the row a field of its parent (docs/plans/ad-hoc-keys.md, step 2).
    const { inputType, data } = e.nativeEvent as InputEvent
    const field = onFieldPrefix && !caretInInlineCode(el, cursorOffset) ? typedFieldPrefix({ visible, caret: cursorOffset, canonical: () => serializeEditorDOM(el), inputType, data }) : null
    if (field !== null && onFieldPrefix) { dropSave(); settleTextEdit(blockId, field.typed); onFieldPrefix(field); return }
    let trigger = prefix > 0 || pasted || inFormula ? null : findTriggerQuery(visible, cursorOffset, elementEndOffsets(el), formulaRef.current !== undefined)
    // Inside code, typing stays text: no menu (C2).
    if (trigger && (charInInlineCode(el, trigger.index) || caretInInlineCode(el, cursorOffset))) trigger = null
    trigger = offeredTrigger(trigger, { blockId, mentions, refuseTag })
    if (trigger?.kind === 'tag') {
      setTagQuery(trigger.query)
      setTagWordStart(trigger.wordStart)
      tagAnchorRef.current = trigger.index
      setTagAnchor(trigger.index)
      if (isMentionOpenRef.current) closeMention()
      if (isSlashOpenRef.current) closeSlash()
    } else if (trigger?.kind === 'mention') {
      setMentionQuery(trigger.query)
      mentionAnchorRef.current = trigger.index
      setMentionAnchor(trigger.index)
      if (isTagOpenRef.current) closeTag()
      if (isSlashOpenRef.current) closeSlash()
    } else if (trigger?.kind === 'slash') {
      setSlashQuery(trigger.query)
      slashAnchorRef.current = trigger.index
      setSlashAnchor(trigger.index)
      if (isMentionOpenRef.current) closeMention()
      if (isTagOpenRef.current) closeTag()
    } else {
      if (isMentionOpenRef.current) closeMention()
      if (isTagOpenRef.current) closeTag()
      if (isSlashOpenRef.current) closeSlash()
    }

    // A row is one line by design (handleBeforeInput blocks the inputs that
    // mean a break), so any <br> is browser debris: Chromium's backspace,
    // merging around a non-editable island (a chip, a pill), leaves one
    // behind — the chip after it wrapped to a new line with room to spare
    // (the user, 2026-10-04), and the long-filed stray-newline-on-Enter has
    // the same shape. Ranges adjust themselves on removal, so the caret
    // stays put.
    for (const br of el.querySelectorAll('br')) br.remove()

    // A URL becomes a link once its word is done (a space after it).
    if (!inFormula) linkifyAfterInput(el, { event: e.nativeEvent })

    // Update the active typing run with the latest serialized content. The
    // coalescer commits a single updateBlock command at flush time (idle /
    // blur / structural action / before any undo); we keep `after` current
    // here so that flush always reflects what's in the DOM right now, not
    // the last debounced save.
    const serialized = serializeEditorDOM(el)
    updateTextEdit(blockId, serialized, null)
    scheduleSave(serialized, storedTextOf(e.nativeEvent))
  }, [blockId, divRef, closeMention, closeTag, onSearchPrefix, formulaTyped, onTaskPrefix, onFieldPrefix, refuseTag, dropSave, scheduleSave, codeChanged, mentions, closeSlash])

  // A pasted image or file (A1, docs/plans/attachments.md): the bytes go to
  // the workspace folder's assets/ (`saveFilesAsAssets`), and a chip lands
  // at the caret for each.
  const pasteFiles = useCallback(async (el: HTMLElement, files: File[]) => {
    const saved = await saveFilesAsAssets(files)
    for (const file of saved) insertFileChipAtCursor(el, file.relPath, file.fileName)
    // Persist the way a picked mention does: cancel the debounce, write now.
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null }
    const content = serializeEditorDOM(el)
    updateTextEdit(blockId, content, null)
    void saveContent(content)
  }, [blockId, saveContent])

  // Files on the clipboard with no text: the attachment path. With both,
  // text wins and keeps today's behaviour (docs/plans/attachments.md).
  // Exposed on its own so a surface that overrides paste — a value cell's
  // single-line paste — still takes files first (rule §10: the affordance
  // follows the row, whatever the surface).
  const handleFilePaste = useCallback(
    (e: React.ClipboardEvent<HTMLDivElement>): boolean => {
      const el = divRef.current
      if (!el) return false
      const text = e.clipboardData.getData('text/plain')
      const files = Array.from(e.clipboardData.files)
      if (files.length === 0 || text !== '') return false
      e.preventDefault()
      void pasteFiles(el, files)
      return true
    },
    [divRef, pasteFiles],
  )

  // Copy keeps the links (A3): the clipboard gets the selection's
  // canonical syntax when it holds a pill or a chip — pasted into Aleph it
  // comes back live, into Emacs it is real Org. Plain selections keep the
  // native copy.
  // Cut keeps them too: the clipboard gets what a copy would, and the
  // selection goes through the editor's own input path, so the row saves and
  // undoes it as typing. A plain selection keeps the native cut.
  const takeSelection = useCallback(
    (e: React.ClipboardEvent<HTMLDivElement>, cut: boolean) => {
      const el = divRef.current
      if (!el) return
      const copied = copiedSelection(el)
      if (copied === null) return
      e.preventDefault()
      e.clipboardData.setData('text/plain', copied.plain)
      if (copied.plain !== copied.aleph) e.clipboardData.setData(TEXT_CLIPBOARD_MIME, copied.aleph)
      if (cut) document.execCommand('delete')
    },
    [divRef],
  )
  const handleCopy = useCallback((e: React.ClipboardEvent<HTMLDivElement>) => { takeSelection(e, false) }, [takeSelection])
  const handleCut = useCallback((e: React.ClipboardEvent<HTMLDivElement>) => { takeSelection(e, true) }, [takeSelection])

  // An `aleph://` address pasted alone names a node (TASKS.md, Outliner,
  // your answers of 2026-10-16 and 18). It lands first as the address, as
  // a plain paste leaves it, a step of its own; then it becomes the link
  // to the node, the node's name its label (over selected text, the text),
  // or, pasted as clones, a clone of the node where Paste as Clones puts
  // rows: the row itself when it's empty, a row before or after it
  // otherwise. A node someone else shared, pasted alone on an empty row, is
  // placed there too (network-1-people.md, 1b.2). Cmd+Z right after takes the
  // second step back and leaves the address. A node the address no longer names
  // (gone, or in the Trash) leaves it an address, as a selection no link holds does.
  const pasteNodeAddress = useCallback(
    async (el: HTMLElement, address: string, nodeId: string, asClones: boolean) => {
      closeTypingRun()
      const before = serializeEditorDOM(el)
      const visible = el.textContent.replace(/[\u200b\ufeff]/gu, '')
      const at = visible.trim() === '' ? 'replace' : getCursorOffset(el) === 0 ? 'before' : 'after'
      const range = getSelectionRange(el)
      const selected = range !== null && range.start !== range.end ? range : null
      const label = selected === null ? null : selected.label.trim() !== '' && selectionTakesLink(el) ? selected.label : undefined
      const start = selected?.start ?? getCursorOffset(el)
      document.execCommand('insertText', false, address)
      if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null }
      const typed = serializeEditorDOM(el)
      updateTextEdit(blockId, typed, null)
      settleTextEdit(blockId, typed)
      void saveContent(typed)
      if (label === undefined) return
      const name = await nodeName(nodeId)
      // Typing that landed meanwhile keeps the address as it is.
      if (name === null || serializeEditorDOM(el) !== typed) return
      const rowsPaste = handlersRef.current.onRowsPaste
      const place = async () => {
        const placed = await rowsPaste?.({ payload: null, text: formatOrgLink(nodeId, name, pasteScheme(nodeId, asClones)), asClones: true, at })
        if (placed === true) setEditorContent(el, before)
        return placed === true
      }
      // One step, the clone and the row's text as it was (`recordAddressAsClone`).
      // A clone refused leaves the address; a place nobody asked for, the link.
      const places = placesOnPaste(nodeId, at, asClones) && rowsPaste !== undefined && !singleRowRef.current
      if (places && ((await recordAddressAsClone({ blockId, typed, before }, at, place)) || asClones)) return
      setCursorAt(el, start + address.length)
      insertPillAtCursor(el, nodeId, label ?? name, start)
      const linked = serializeEditorDOM(el)
      updateTextEdit(blockId, linked, null)
      settleTextEdit(blockId, linked)
      void saveContent(linked)
    },
    [blockId, closeTypingRun, saveContent],
  )

  const handlePaste = useCallback(
    (e: React.ClipboardEvent<HTMLDivElement>) => {
      const el = divRef.current
      if (!el) return
      const text = e.clipboardData.getData(TEXT_CLIPBOARD_MIME) || e.clipboardData.getData('text/plain')
      if (text == null) return
      // A code block takes a paste as typed, line breaks and all (C3). A
      // file has nowhere to go in code.
      if (codeRef.current) {
        e.preventDefault()
        const sel = codeSelection(el)
        if (text === '' || sel === null) {
          if (e.clipboardData.files.length > 0) ringRowBell(el)
          return
        }
        applyCodeEdit(el, insertText(serializeEditorDOM(el), sel.start, sel.end, text.replace(/\r\n?/gu, '\n')))
        codeChanged()
        return
      }
      if (handleFilePaste(e)) return
      // Rows: Aleph's own, or text with depth. They land as whole rows
      // beside this one (docs/plans/rows-on-the-clipboard.md).
      const payload = e.clipboardData.getData(ROWS_CLIPBOARD_MIME) || null
      const asClones = takePasteAsClones()
      const rowsPaste = handlersRef.current.onRowsPaste
      const oneLine = singleRowRef.current || formulaRef.current !== undefined
      if (rowsPaste && !oneLine && (payload !== null || pasteHasStructure(text))) {
        e.preventDefault()
        closeTypingRun()
        flushPendingSave(el)
        const visible = el.textContent.replace(/[\u200b\ufeff]/gu, '')
        const at = visible.trim() === '' ? 'replace' : getCursorOffset(el) === 0 ? 'before' : 'after'
        void rowsPaste({ payload, text, asClones, at })
        return
      }
      e.preventDefault()
      // The rows the paste becomes, line endings from any system read alike:
      // no leading spaces where a line starts a row, and no blank rows
      // (`pasteLines`).
      const before = el.textContent.slice(0, getCursorOffset(el))
      const lines = pasteLines(text, startsRow(before))

      if (lines.length === 1 || oneLine) {
        // Single-line paste — strip formatting by inserting plain text at
        // the cursor. execCommand is deprecated but still the cleanest cross-
        // browser path that fires a proper input event so the autosave runs.
        // A single row takes several lines as one, joined by spaces.
        const text = (lines.length === 1 ? lines[0] : lines.filter((l) => l.trim() !== '').join(' ')) ?? ''
        // Text that fills an empty row makes it the paste's (F6): the row as
        // it was, for the step's undo, and the typing before it a step first.
        const held = serializeEditorDOM(el)
        const fills = originRef.current !== undefined && emptyRowText(held)
        if (fills) closeTypingRun()
        // Canonical link syntax — what a copy of a pill or a chip holds —
        // lands live (A3), persisted the way a picked mention is. Inside
        // code it is text, as everything typed there is (C2).
        const inCode = caretInInlineCode(el, getCursorOffset(el))
        const nodeId = inCode ? null : parseBlockUrl(text.trim())
        if (nodeId !== null) {
          void pasteNodeAddress(el, text.trim(), nodeId, asClones)
          return
        }
        // A web address over selected text links the text to it, as in
        // Notion and Obsidian; over a selection inside a link it is the
        // link's new address. A selection a link can't hold takes it as text.
        // A step of its own, after the typing before it, as a shortcut's.
        const address = inCode ? null : asWebAddress(text)
        if (address !== null && hasTextSelection(el)) {
          closeTypingRun()
          if (linkSelection(el, address) === 'changed') {
            const content = serializeEditorDOM(el)
            updateTextEdit(blockId, content, null)
            settleTextEdit(blockId, content)
            void saveContent(content)
            return
          }
        }
        // A web address alone lands as a web link to itself, its label the
        // text as pasted, so the label is edited in place as any labelled
        // link's (your answer, 2026-10-16). In the file it is Org's link,
        // `[[url]]` when the label is the address (`formatOrgWebLink`).
        const pasted = address !== null ? formatOrgWebLink(address, text.trim()) : text
        if (!inCode && (pasted.includes('[[id:') || pasted.includes('[[file:') || hasWebLink(pasted))) {
          insertContentAtCursor(el, pasted)
          if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null }
          const content = serializeEditorDOM(el)
          updateTextEdit(blockId, content, null)
          // A link to one of your nodes is yours, wherever its text was copied.
          if (fills && !pasted.includes('[[id:')) savePasted(held, content)
          else void saveContent(content)
          return
        }
        document.execCommand('insertText', false, text)
        // A pasted URL arrives whole: it is a link at once.
        linkifyAfterInput(el, { wrapAll: true })
        if (fills) {
          const content = serializeEditorDOM(el)
          updateTextEdit(blockId, content, null)
          savePasted(held, content)
        }
        return
      }

      // Multi-line paste: split current block at cursor, rewrite the DOM to
      // show `head + lines[0]`, and hand `lines[1..]` + tail off to the
      // consumer (which creates the sibling blocks and persists everything).
      // If the user has a non-collapsed selection, drop it first so the
      // pasted content REPLACES the selection (mirrors execCommand's behaviour
      // for the single-line branch), and the row shows `head + lines[0]`.
      // The paste is a step of its own: the typing before it closes first.
      closeTypingRun()
      // The row as it was, which the paste's undo writes back.
      const held = serializeEditorDOM(el)
      const sel = window.getSelection()
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0)
        if (!range.collapsed) {
          range.deleteContents()
          sel.removeAllRanges()
          sel.addRange(range)
        }
      }
      const { head, tail } = splitAtCursor(el)
      const firstLine = lines[0] ?? ''
      // Joined as pieces: a code span at the seam stays code (C2).
      setEditorContent(el, joinContent(head, textToContent(firstLine, workspaceFormulaOptions())))
      void handlersRef.current.onMultiLinePaste?.({ head, tail, lines, before: held })
    },
    [divRef, closeTypingRun, handleFilePaste, blockId, saveContent, savePasted, codeChanged, pasteNodeAddress, flushPendingSave],
  )

  // A block holds one line, so contentEditable's own paragraph and line
  // break (insertParagraph, insertLineBreak) never land, whatever asks for
  // them: the keydown path owns Enter and splits the row, and this net
  // catches the inputs no keydown announces, such as dictation's "new
  // line" or a rewrite from Writing Tools, which would otherwise put a
  // literal <br> inside the block's content.
  const handleBeforeInput = useCallback((e: React.FormEvent<HTMLDivElement>) => {
    const inputType = (e.nativeEvent as InputEvent).inputType
    if (inputType === 'insertParagraph' || inputType === 'insertLineBreak') {
      e.preventDefault()
    }
    // Nor does code take the browser's formatting (Cmd+B, Cmd+I), and a
    // drop lands as typed, as a paste does (C3).
    if (codeRef.current && inputType.startsWith('format')) e.preventDefault()
    if (codeRef.current && inputType === 'insertFromDrop') {
      e.preventDefault()
      const el = divRef.current
      const text = (e.nativeEvent as InputEvent).dataTransfer?.getData('text/plain') ?? ''
      const sel = el ? codeSelection(el) : null
      if (el && sel && text !== '') {
        applyCodeEdit(el, insertText(serializeEditorDOM(el), sel.start, sel.end, text.replace(/\r\n?/gu, '\n')))
        codeChanged()
      }
    }
    // "? " is how a search node is often typed. The `?` fires the trigger
    // on its own, so the space that follows would open the new title with
    // a blank. Drop it; any other first key starts the title. The typed
    // text is read off React's event: for a space React builds it from
    // `keypress`, whose native event has no `data`.
    const afterSearchPrefix = searchPrefixJustFired.current
    searchPrefixJustFired.current = false
    if (afterSearchPrefix && (e as unknown as { data?: string }).data === ' ') {
      e.preventDefault()
    }
  }, [divRef, codeChanged])

  return {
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
    closeMention,
    ignoreMention,
    tagQuery,
    tagWordStart,
    tagAnchor,
    applyTag,
    closeTag,
    slashQuery,
    slashAnchor,
    removeSlashQuery,
    closeSlash,
    selectionMention,
    insertSelectionMention,
    linkSelectionToAddress,
    unlinkSelectionMention,
    closeSelectionMention,
  }
}

/** The name a link to `id` takes, as a mention's: its text as plain text; null when no live node has it. */
async function nodeName(id: string): Promise<string | null> {
  try {
    if (await localDataService.isBlockTrashed(id)) return null
    const name = contentToPlainText((await localDataService.getBlock(id)).content).trim()
    return name === '' ? null : name
  } catch { // why: a node that is gone or unreadable has no name to show.
    return null
  }
}
