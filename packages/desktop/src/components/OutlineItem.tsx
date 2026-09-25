import { useCallback, useEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import type { BlockKind, Placement , BoundFieldRow } from '@aleph/shared'
import { ANCHOR_BLOCK_IDS, LIBRARY_BLOCK_ID, DAYS_BLOCK_ID, ROOT_BLOCK_ID, TAGS_BLOCK_ID, FIELDS_KIND, TEMPLATE_KIND, UNTITLED_SEARCH_LABEL, generateKeyBetween, canonicalTagName } from '@aleph/shared'
import { PINNED_BUMP_TOPIC } from '../hooks/usePinnedBlocks.js'
import type { CalendarMeta } from '../lib/calendar.js'
import { formatDayLabel } from '../lib/calendar.js'
import { BlockPropertiesSection } from './BlockPropertiesSection.js'
import { SearchSetupPanel } from './SearchSetupPanel.js'
import type { BlockWithPlacement, SearchQuery } from '@aleph/shared'
import { useBlockEditor } from '../hooks/useBlockEditor.js'
import { useChildren } from '../hooks/useChildren.js'
import { useSearchResults } from '../hooks/useSearchResults.js'
import { useSearchQuery } from '../hooks/useSearchQuery.js'
import { useBlock } from '../hooks/useBlock.js'
import { useBlockProperties } from '../hooks/useBlockProperties.js'
import { useTags } from '../hooks/useTags.js'
import { useSearchBlocks } from '../hooks/useSearchBlocks.js'
import { useSearchTags } from '../hooks/useSearchTags.js'
import { useDataVersion, useTopicVersion } from '../contexts/DataVersion.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { useBlockCollapse } from '../hooks/useBlockCollapse.js'
import { useCollapseContext } from '../contexts/CollapseContext.js'
import { useLinkClickHoist } from '../hooks/useLinkClickHoist.js'
import { useAutoLinkClick } from '../hooks/useAutoLinkClick.js'
import { useMentionTagPopups } from '../hooks/useMentionTagPopups.js'
import { usePortalContext } from '../contexts/PortalContext.js'
import { useExpansionDepth, MAX_EXPANSION_DEPTH } from '../contexts/ExpansionDepthContext.js'
import { useReferencesContext } from '../contexts/ReferencesContext.js'
import { ReferencesSection } from './ReferencesSection.js'
import { useBlockDecoration } from '../hooks/useBlockDecoration.js'

import { useBlockMenuActions } from '../hooks/useBlockMenuActions.js'
import { BindingRequiredWord } from './BindingRequiredWord.js'
import { PropertySettingsRows } from './PropertySettingsRows.js'
import { PortalView } from './PortalView.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { rowKeyFor } from '../lib/row-key.js'
import type { RowContext, RowGestures } from '../lib/row-gestures.js'
import type { TagUsage } from '@aleph/shared'
import { selectedTagTargets } from '../lib/selected-tag-targets.js'
import { localDataService, rawLocalDataService } from '../services/local-data-service.js'
import { historyStore, recordMovePlacement, recordRemovePlacement, recordDeletePlacementOrTrash, recordDeleteTag, recordConvertToClone, recordReifyPlacementToWrapper, recordPromoteAdhocKey, flushTextEdit, snapshotActiveTextEdit, pushSnapshot } from '../services/history/index.js'
import { setCursorAt, setCursorAtEnd, serializeEditorDOM, setEditorContent, renderEditorHtml } from '../lib/editor-dom.js'
import { contentToPlainText, parseSoleLink, reifiedPillContent } from '../lib/render-links.js'
import { useAutoRenamePills } from '../hooks/useAutoRenamePills.js'
import { usePillModeEditor } from '../hooks/usePillModeEditor.js'
import { FieldCandidateAutocomplete, MentionAutocomplete, SelectionMentionAutocomplete, TagAutocomplete } from './AutocompletePopups.js'
import { entryKey, useFieldNamePicker, type FieldChoice } from '../hooks/useFieldNamePicker.js'
import { BlockBulletSmart } from './BlockBulletSmart.js'
import { BlockRowShell } from './BlockRowShell.js'
import { PillWidget } from './PillWidget.js'
import { BlockTitleText } from './BlockTitleText.js'
import { BlockReferenceBadge } from './BlockReferenceBadge.js'
import { BlockContextMenu, type MenuExtra } from './BlockContextMenu.js'
import { MoveToPicker } from './picker/MoveToPicker.js'
import { LinkLabelEditor } from './LinkLabelEditor.js'
import { useEditLinkLabel } from '../hooks/useEditLinkLabel.js'
import { useMoveTo } from '../hooks/useMoveTo.js'
import { ConfirmDialog } from './ConfirmDialog.js'
import { useIsPinned } from '../hooks/usePinnedBlocks.js'
import { useSelectionContext } from '../contexts/SelectionContext.js'

const PROTECTED_IDS = new Set([ROOT_BLOCK_ID, LIBRARY_BLOCK_ID, DAYS_BLOCK_ID])

// Refcount of OutlineItem mounts per placement.id. Used by the
// portal-cleanup effect below to distinguish a real unmount of the
// last copy (where we want to close the portal under this host) from
// a transient unmount that React's StrictMode dev double-invoke
// reverses, AND from a listing copy unmounting (e.g. the
// references panel renders the same placement as a reference entry —
// when that copy unmounts on popover dismiss, the original outliner
// copy is still mounted and hosts the open portal).
const portalHostMountCount = new Map<string, number>()

// If the parent of a just-mutated row is a sole-link wrapper (own content is
// `[[id:X][label]]`) and the mutation left it with zero children, collapse it
// back into a placement of canonical X. This is the inverse direction of
// `reify_placement_to_wrapper` — together they implement Tana's dynamic
// wrapper/clone model: wrappers exist while there are local children, and
// collapse to placements when emptied.
//
// The collapse uses the existing `convert_to_clone` plumbing which already
// handles ensure-Library and dedupe at the parent. Any failure (canonical
// trashed, etc.) is swallowed — leaving the wrapper as a regular sole-link
// block is a benign fallback.
//
// `grandparentBlockId` and `bumpFn` are wired through so the caller doesn't
// have to know whether a collapse actually fired: when it does, we bump the
// *grandparent's* children topic, because the wrapper's row is what changed
// in that list (W trashed, replaced by a placement of X). Bumping the
// wrapper's own children topic is a no-op — those children are gone.
async function maybeCollapseWrapper(
  parentBlockId: string | null,
  parentPlacementId: string | null,
  grandparentBlockId: string | null,
  bumpFn: (topics?: string[]) => void,
): Promise<void> {
  if (!parentBlockId || !parentPlacementId) return
  if (PROTECTED_IDS.has(parentBlockId)) return
  try {
    const parentBlock = await localDataService.getBlock(parentBlockId)
    const soleLink = parseSoleLink(parentBlock.content)
    if (!soleLink) return
    if (soleLink.id === parentBlockId) return // self-link — never collapse
    const remaining = await localDataService.getChildren(parentBlockId)
    if (remaining.length > 0) return
    const libPosition = generateKeyBetween(null, null)
    await recordConvertToClone(parentPlacementId, parentBlockId, soleLink.id, libPosition)
    // Refresh the wrapper's parent so the row swaps from "wrapper W" to
    // "placement of X" without waiting for a stray blur to retrigger
    // bumps. `block:${parentBlockId}` invalidates anything still keyed on
    // W (the trashed wrapper) so it can repaint as the canonical instead.
    if (grandparentBlockId) {
      bumpFn([`children:${grandparentBlockId}`, `block:${parentBlockId}`])
    } else {
      // Hoist root level — bump everything so the top-level outliner refreshes.
      bumpFn()
    }
  } catch {
    // Stale parent / canonical trashed — leave the wrapper as-is.
  }
}

interface OutlineItemProps {
  /**
   * The rendering this row shows.
   *
   * `placement` is nullable because a property VALUE has none — value blocks
   * are orphan by design. An outline row always has one, and
   * `BlockWithPlacement` is assignable here unchanged, so every existing
   * caller is unaffected. The nullability is what makes the compiler point
   * at each place that assumed a placement exists.
   */
  item: Omit<BlockWithPlacement, 'placement'> & { placement: Placement | null }
  parentBlockId: string
  // Parent's placement id — used to collapse a sole-link wrapper parent back
  // into a placement of its canonical when this child's removal leaves the
  // parent empty. Null at hoist roots and for OutlineItem renderings whose
  // parent is a non-collapsible host (search results, references panel, etc.)
  parentPlacementId?: string | null | undefined
  // Parent's parent blockId — where this block moves to on Shift+Tab.
  grandparentBlockId: string | null
  siblings: BlockWithPlacement[]
  selfIndex: number
  // ancestorIds: all block IDs from the current hoisted root down to (and including)
  // this block's parent. Passed through the tree so hoisting captures the full path.
  ancestorIds: string[]
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  calendarMeta: CalendarMeta | null
  parentIsCalendarBlock?: boolean
  // Override the key under which collapse state is stored for this row.
  // Used for cycle occurrences (`cycle:<path>`) so each rendering of the
  // same block down a cyclic path keeps its own expanded/collapsed state
  // and defaults to collapsed. Defaults to the bare blockId.
  collapseKey?: string | undefined
  // Strip the motion `layoutId`s (row + hoist title) for this rendering.
  // Set when the same placement is rendered both in the main outliner and
  // here — references-panel entries and search-node results — so motion
  // doesn't see two simultaneously-mounted shared layoutIds and visually
  // teleport the original row into the listing.
  disableMorph?: boolean | undefined
  // Extra content appended at the end of the row's `below` slot. Used by
  // the portal view to show an "add a child" affordance even when the row
  // would otherwise have nothing under it. Forces `below` to render.
  belowSlotAppend?: ReactNode | undefined
  // Extra content appended at the end of the row's inline rowExtras slot,
  // after the reference badge, tags, and selection autocompletes. Used by
  // the unlinked-mentions list to render the "Link this" button inline so
  // it lines up with the row instead of overlapping the reference badge.
  // Accepts a function so a surface can gate its own content on editor
  // state only the row has — a saved-value popup has to stand down while the
  // mention list is up, and that flag lives in here.
  rowExtrasAppend?: ReactNode | ((row: RowContext) => ReactNode) | undefined
  // Informational rendering — the row appears as an entry inside another
  // panel (references list, search results in a panel, etc.) rather than
  // as a first-class outliner placement. Suppresses portal + references
  // inline expansion so a placement that's already hosting one of those
  // doesn't duplicate (or recursively render) the panel inside its own
  // listing copy.
  // Decoration overrides — applied on top of the per-role default
  // computed by `useBlockDecoration`. Phase A: type only, no consumer
  // reads it yet. Phase B: OutlineItem internally translates legacy
  // props (`disableMorph`, `calendarMeta`-derived
  // contentLabel) into this shape and merges callers' explicit
  // overrides last.
  /**
   * Kind of the block this row sits under. Only the parent knows it, and a
   * property definition cloned into a tag's `Fields` container needs it to
   * be recognised as a definition and keep its editors.
   */
  parentKind?: BlockKind | null | undefined
  /**
   * Set when this row IS a property value. The pair identifies the row the
   * way `BlockRowShell` already expects, and stands in for the placement a
   * value does not have.
   */
  propertyValueId?: string | undefined
  propertyId?: string | undefined
  /**
   * The tag whose subtree this row sits in, when it sits in one. Only an
   * ancestor knows it, and a binding inside a `Fields` container needs it:
   * `required` is per-(tag, property), so the word has no meaning without
   * the tag.
   */
  tagContext?: string | null | undefined
  decorationOverrides?: Partial<import('../lib/decoration.js').Decoration> | undefined
  /**
   * Gestures this surface owns, replacing the tree-structural defaults.
   *
   * A property value is why this exists. Anything left unset keeps the tree
   * behaviour — which on a placement-less row is already a guarded no-op.
   * See `lib/row-gestures.ts`.
   */
  rowGestures?: RowGestures | undefined
  // Force this rendering to display as a non-editable clone pill (with
  // the diamond bullet), regardless of the block's actual rendering
  // count. Use for surfaces that mirror a canonical block but where
  // editing the canonical content would be the wrong gesture in
  // context — e.g. property-table key cells that show the property
  // def. Pair with `onDetachOverride` to define what "remove this
  // rendering" means here. Pair it with `listingRow()` overrides: the
  // pill visual is forced, the capabilities still have to be stated.
  asClonePill?: boolean
  // When `asClonePill` is true, this fires from the pill's Backspace/
  // Delete-on-selected gesture instead of the default placement-
  // detach path. Required when `asClonePill` is set.
  onDetachOverride?: () => void
  /**
   * Entries the rendering surface adds to this row's right-click menu, for
   * what only that surface knows — a block's property pane offers "Add to
   * #tag fields" on a property, since it knows the block's tags.
   */
  menuExtras?: MenuExtra[] | undefined
}

export function OutlineItem({
  item,
  parentBlockId,
  parentPlacementId = null,
  grandparentBlockId,
  siblings,
  selfIndex,
  ancestorIds,
  onHoist,
  calendarMeta,
  parentIsCalendarBlock,
  collapseKey,
  disableMorph,
  belowSlotAppend,
  rowExtrasAppend,
  parentKind,
  propertyValueId,
  propertyId,
  tagContext,
  decorationOverrides,
  rowGestures,
  asClonePill,
  onDetachOverride,
  menuExtras,
}: OutlineItemProps) {
  // Decoration — single source of truth for what affordances this row
  // exposes. Computed from the block's role + caller overrides. The
  // legacy props (`disableMorph`, `decorationOverrides`)
  // are merged here; downstream rendering reads from `decoration`
  // rather than the legacy props directly.
  const { role, decoration: roleDecoration } = useBlockDecoration({
    block: item.block,
    placement: item.placement,
    ancestorIds,
    parentKind,
    calendarContext: calendarMeta
      ? { year: calendarMeta.year, monthName: calendarMeta.monthName }
      : undefined,
  })
  const decoration = (() => {
    let d = roleDecoration
    if (disableMorph) d = { ...d, motion: false }
    if (decorationOverrides) d = { ...d, ...decorationOverrides }
    return d
  })()
  // This row's identity. Every rendering of a block needs one, and it is
  // NOT the block id — the same block renders many times. `OutlineItem`
  // used to spell this `rowKey` in 45 places, which is what
  // tied it to placements and kept a property value (which has none) from
  // rendering through it. See `lib/row-key.ts`.
  const rowKey = rowKeyFor({ placementId: item.placement?.id, propertyValueId })!

  // A tag block names the subtree below it, so its children and everything
  // under them can tell which tag they configure.
  const isTagBlock = item.placement?.parentId === TAGS_BLOCK_ID
  const childTagContext = isTagBlock ? item.block.content : (tagContext ?? null)

  // A property definition opens into its settings rows, which are drawn from
  // the block itself — so the role has to be known before the collapse key
  // and the disclosure state, both of which depend on it.
  const isPropertyDefinition = role.role === 'property-definition'
  const hasSettingsRows = isPropertyDefinition && decoration.editors

  // Collapse state is keyed per placement, not per block — clones each keep
  // their own expanded/collapsed state so toggling one occurrence doesn't
  // ripple to the others. Cycle renderings override with a `cycle:…` key
  // (defaults to collapsed) to bound recursion; explicit overrides win.
  //
  // A definition takes a `propdef:` key so it starts collapsed: a tag's
  // fields should read as a list of names until you ask about one.
  const effectiveCollapseKey =
    collapseKey ?? (hasSettingsRows ? `propdef:${rowKey}` : rowKey)
  const { collapsed } = useBlockCollapse(effectiveCollapseKey)
  // A definition with no name yet is one the user just created: it opens
  // onto its settings, so a new property shows at once what can be set.
  // Once it has a name it reads as a name, collapsed, like every other.
  const isUnnamedDefinition = hasSettingsRows && item.block.content.trim() === ''
  // Set when the user asked to delete a tag and has not yet answered for it.
  const [pendingTagDelete, setPendingTagDelete] = useState<
    { tag: string; usage: TagUsage } | null
  >(null)
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null)
  // The row the menu was opened on, so `move to…` can open its picker under
  // it once the menu has closed.
  const [moveToAnchor, setMoveToAnchor] = useState<HTMLElement | null>(null)
  const menuRowRef = useRef<HTMLElement | null>(null)
  // The link pill the menu was opened on, if any, for "Edit label".
  const [menuPill, setMenuPill] = useState<HTMLElement | null>(null)
  const [labelPill, setLabelPill] = useState<HTMLElement | null>(null)
  const [tagInputOpen, setTagInputOpen] = useState(false)
  const [tagInputValue, setTagInputValue] = useState('')
  // True when the input was opened by typing `#` on a pill-only row: it then
  // renders inline after the pill and reads as the `#query` the user typed,
  // the same as a first tag typed into text. The menu's "Add tag" keeps the
  // boxed field beside the tags.
  const [tagInputInline, setTagInputInline] = useState(false)
  // When the user opens the context menu on a row that is part of an active
  // marquee selection of >1 placement rows, capture those block IDs at
  // menu-open time so the "Add tag to N blocks" submit applies to the
  // selection even if it shifts before they hit Enter.
  const [tagInputTargetIds, setTagInputTargetIds] = useState<string[] | null>(null)
  const { selectedIds } = useSelectionContext()
  const tagInputRef = useRef<HTMLInputElement>(null)
  // divRef is created here so merge handlers can reference it before useBlockEditor is called.
  const divRef = useRef<HTMLDivElement>(null)

  const { tags, tagsLoaded, addTag, removeTag } = useTags(item.block.id, item.tags)
  const { navigateToTag, navigateToGraphFocused } = useNavigationContext()

  useEffect(() => {
    if (tagInputOpen) tagInputRef.current?.focus()
  }, [tagInputOpen])

  // Outside-click dismisses the menu-triggered tag input. The input's onBlur
  // only fires when focus moves to another focusable element, so clicks on
  // plain whitespace would otherwise leave the input open indefinitely.
  useEffect(() => {
    if (!tagInputOpen) return
    function onPointerDown(e: PointerEvent) {
      const target = e.target as Node | null
      if (!target) return
      const input = tagInputRef.current
      if (input && input.contains(target)) return
      // The autocomplete is rendered in the same wrapper, so the wrapper
      // covers both elements. preventDefault on autocomplete buttons keeps
      // focus on the input, so we'd never see this for legitimate selects —
      // but we still want clicks on the autocomplete itself not to close.
      const wrapper = input?.closest('.block-tag-input-wrapper')
      if (wrapper && wrapper.contains(target)) return
      setTagInputOpen(false)
      setTagInputTargetIds(null)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [tagInputOpen])
  // Prevents concurrent keyboard operations on the same block (e.g. rapid Enter
  // presses that would otherwise each call createBlock with the same position).
  const isProcessing = useRef(false)
  const ctx = useOutlinerContext()
  const { bump, setChildrenOverride } = useDataVersion()
  const { ensureExpanded } = useCollapseContext()
  useEffect(() => {
    if (isUnnamedDefinition && collapseKey === undefined) ensureExpanded(effectiveCollapseKey)
  }, [isUnnamedDefinition, collapseKey, effectiveCollapseKey, ensureExpanded])

  // The property picker, on any row in a tag's Fields that is not bound
  // yet (docs/plans/fields-property-picker.md). A surface that brings its
  // own gestures keeps its own keys.
  const fieldPickerEnabled =
    parentKind === FIELDS_KIND &&
    !isPropertyDefinition &&
    Boolean(tagContext) &&
    item.placement !== null &&
    rowGestures === undefined
  // Bind what was picked (or create by the typed name), then open a new
  // empty row below it (P2). One undo step for both.
  const pickField = useCallback(async (choice: FieldChoice) => {
    const placement = item.placement
    if (placement === null || isProcessing.current) return
    isProcessing.current = true
    try {
      const text = divRef.current ? serializeEditorDOM(divRef.current) : ''
      // Create binds by the row's name, so the name has to be saved first;
      // the typing run is committed now so it undoes before the pick does.
      if (choice === null) await rawLocalDataService.updateBlock(item.block.id, text, null)
      flushTextEdit()
      const next = siblings[selfIndex + 1]?.placement.position ?? null
      let newRowId: string | null = null
      let bound: BoundFieldRow | null = null
      await historyStore.batch('pick-field', async () => {
        // An ad-hoc key becomes a property first, in the same undo step.
        const defId =
          choice === null
            ? null
            : 'defId' in choice
              ? choice.defId
              : (await recordPromoteAdhocKey(choice.adhocKey)).definitionId
        bound = await localDataService.bindTypedFieldRow(item.block.id, defId)
        if (bound === null) return
        historyStore.run({ kind: 'bindTypedFieldRow', bound }, bound.placeholderId)
        const replaced = bound.replacements[0]
        const created = await localDataService.createBlock(
          '',
          null,
          parentBlockId,
          generateKeyBetween(replaced?.position ?? placement.position, next),
        )
        newRowId = created.block.id
      }, item.block.id)
      const done = bound as BoundFieldRow | null
      const replaced = done?.replacements[0]
      // A new property's first question is its type: open its settings once.
      if (done?.defWasCreated && replaced) ensureExpanded(`propdef:${replaced.createdPlacementId}`)
      bump()
      if (newRowId !== null) ctx.requestFocus(newRowId)
    } finally {
      // Held through the focus move, so the typed row's blur — which fires
      // as focus leaves it — does not bind it a second time by name.
      requestAnimationFrame(() => { isProcessing.current = false })
    }
  }, [item.placement, item.block.id, siblings, selfIndex, parentBlockId, ensureExpanded, bump, ctx])
  const fieldPicker = useFieldNamePicker({
    enabled: fieldPickerEnabled,
    tag: tagContext ?? null,
    initialText: item.block.content,
    onPick: pickField,
  })
  const { portalLinkIdFor, togglePortal, closePortal } = usePortalContext()
  // Portal + references state are keyed by placement id and shared
  // across every rendering of that placement. When the same block
  // appears inside an expansion (portal contents, references panel
  // entry), reading the same "open" state would re-render the
  // expansion → render the block again → render the same expansion
  // → infinite recursion. `useExpansionDepth` tracks how many
  // expansion boundaries (PortalView, ReferencesSection) we've
  // crossed; past `MAX_EXPANSION_DEPTH` we suppress both surfaces so
  // the chain terminates. The first expansion the user triggers
  // (alt-click portal, or references-badge click) still works — only
  // the recursion is cut.
  const expansionDepth = useExpansionDepth()
  const expansionAllowed = expansionDepth < MAX_EXPANSION_DEPTH
  // `belowSlots` is read here — it shipped with R0 declared and ignored.
  // Every role names both slots, so this changes nothing for a tree row; a
  // property value asks for `['children', 'references']` and so does not
  // open into a property table nested inside a property table.
  const portalLinkId =
    expansionAllowed && decoration.belowSlots.includes('portal')
      ? portalLinkIdFor(rowKey)
      : null
  const references = useReferencesContext()
  // References: ALLOWED on listing rows. The badge on a
  // references-panel entry should expand that entry's own references
  // panel inline — same gesture, same outcome, regardless of whether
  // the row sits in the main outliner or in another panel. Each click
  // is explicit; users opening a deep chain of nested panels is a
  // bounded interaction, not a render loop.
  const referencesOpen = expansionAllowed && references.isOpen(rowKey)
  const { navigateToBlock } = useNavigationContext()
  const isSearchKind = item.block.kind === 'search'
  const { items: storedChildren } = useChildren(item.block.id)
  // Track whether this row has ever had children — gate for the reactive
  // wrapper-collapse effect below. Without it, the effect would fire on
  // initial mount (when children are briefly [] during the first fetch)
  // and try to collapse rows that never had local children to begin with.
  const hadChildrenRef = useRef(false)
  // Search nodes derive their visible children from the filter; we still
  // call useChildren above so hook order stays stable across renders.
  const { query: searchQuery } = useSearchQuery(isSearchKind ? item.block.id : '')
  const safeQuery: SearchQuery | null = isSearchKind ? searchQuery : null
  const { items: searchChildren } = useSearchResults(item.block.id, safeQuery)
  const children = isSearchKind ? searchChildren : storedChildren
  const hasChildren = children.length > 0
  const { properties } = useBlockProperties(item.block.id)
  const hasProperties =
    decoration.belowSlots.includes('properties') &&
    !isSearchKind &&
    properties.filter(p => p.source === 'tag' || p.values.length > 0).length > 0
  // Search nodes always reveal a setup panel under the row, so the bullet's
  // expand/collapse glyph should appear even when the result list is empty.
  // A definition earns a disclosure triangle from its settings rows even
  // with no children of its own.
  const hasHiddenContent = hasChildren || hasProperties || isSearchKind || hasSettingsRows
  // When this row is the primary row of a non-collapsible host (an in-place
  // portal panel via Alt+Click), `BlockRowShell` forces the body open
  // regardless of the row's own collapse state — so a togglable bullet there
  // would only swap glyphs without changing what's visible. Strip the
  // collapse affordance from the bullet in that case.
  const isInNonCollapsibleHost = belowSlotAppend != null
  const bulletHasHiddenContent = isInNonCollapsibleHost ? false : hasHiddenContent

  // Reactive wrapper-collapse: when this row's local children transition from
  // some-to-zero AND its content is a sole-link to a different block (i.e.
  // it's a wrapper), collapse it back into a placement of the canonical.
  // This is the catch-all that doesn't require every delete path (marquee,
  // drag-out, blur auto-trash, Backspace, context-menu Delete, etc.) to
  // explicitly invoke `maybeCollapseWrapper` — we just react to the children
  // list changing. The `hadChildrenRef` gate avoids firing on initial mount
  // when `children` is briefly `[]` during the first fetch.
  useEffect(() => {
    if (children.length > 0) {
      hadChildrenRef.current = true
      return
    }
    if (!hadChildrenRef.current) return
    if (isSearchKind) return // search results aren't real placements
    if (PROTECTED_IDS.has(item.block.id)) return
    const soleLink = parseSoleLink(item.block.content)
    if (!soleLink) return
    if (soleLink.id === item.block.id) return // self-link — not a wrapper
    // Reset before firing so a future re-mount with the same blockId
    // doesn't mis-flag the next "0 → ?" transition as collapse-eligible.
    hadChildrenRef.current = false
    let cancelled = false
    void (async () => {
      // Re-check children right before the call: a structural op (Tab indent
      // moving a child onto this row) may have re-populated it between the
      // render that emptied it and this microtask.
      const remaining = await localDataService.getChildren(item.block.id)
      if (cancelled || remaining.length > 0) return
      try {
        const libPosition = generateKeyBetween(null, null)
        await recordConvertToClone(rowKey, item.block.id, soleLink.id, libPosition)
        // Refresh the parent so the row swaps from "wrapper W" to "clone of X".
        bump([`children:${parentBlockId}`, `block:${item.block.id}`])
      } catch {
        // Canonical missing/trashed — leave the wrapper alone rather than
        // throwing in an effect.
      }
    })()
    return () => {
      cancelled = true
    }
  }, [
    children.length,
    item.block.id,
    item.block.content,
    rowKey,
    parentBlockId,
    isSearchKind,
    bump,
  ])

  const isCalendarBlock = decoration.bullet === 'calendar-readonly'
  // Children of calendar blocks need calendarMeta propagation. Year's
  // children are months (carry year only); month's children are days
  // (carry year + monthName); day's children are normal blocks.
  let childCalendarMeta: CalendarMeta | null = null
  if (role.role === 'calendar') {
    if (role.depth === 'year') {
      childCalendarMeta = { year: parseInt(item.block.content, 10) }
    } else if (role.depth === 'month' && calendarMeta?.year != null) {
      childCalendarMeta = { year: calendarMeta.year, monthName: item.block.content }
    }
  }

  // Rendering + reference counts subscribed to `block:<id>` so the row
  // updates immediately when references/clones are added or removed
  // elsewhere (e.g. a clone deleted from the references panel). The
  // snapshot on `item` is only refreshed when this row's parent's
  // children-fetch reruns — which doesn't happen when an action
  // touches a placement under a DIFFERENT parent, leaving the row
  // stale (pill stays a pill, reference badge keeps the old count)
  // until something else triggers a refetch. Hoisted to this position
  // so the auto-trash branches in `handleBackspaceEmpty` and
  // `handleBlur` can read live values when they fire. Mirrors the
  // pattern used in PropertyValueOutlineItem.
  const blockTopicVersion = useTopicVersion(`block:${item.block.id}`)
  const [liveRenderingCount, setLiveRenderingCount] = useState(
    item.placementCount + (item.propValueRefCount ?? 0),
  )
  const [liveReferenceCount, setLiveReferenceCount] = useState(item.referenceCount)
  useEffect(() => {
    let cancelled = false
    Promise.all([
      localDataService.getRenderingCount(item.block.id),
      localDataService.getReferenceCount(item.block.id),
    ])
      .then(([rendering, refs]) => {
        if (cancelled) return
        setLiveRenderingCount(rendering)
        setLiveReferenceCount(refs)
      })
      .catch(() => {
        // Block missing — leave snapshots as-is; the row is on its way out.
      })
    return () => { cancelled = true }
  }, [item.block.id, blockTopicVersion])

  // A1 + normal Enter: create sibling above (cursor at start) or split block.
  const handleEnter = useCallback(
    async (head: string, tail: string) => {
    // A property value has no placement, and every structural operation
    // below is expressed in placement terms. `decoration.structural` is
    // false for such a row so these are unreachable there; the guard says
    // so to the compiler.
    const placement = item.placement
    if (placement === null) return
      if (isProcessing.current) return
      isProcessing.current = true
      try {
        await historyStore.batch('enter-split', async () => {
          // A1: cursor was at position 0 — create empty sibling above and
          // focus it. This is the same intent regardless of row kind: the
          // user pressed Enter to start typing somewhere new, so the caret
          // moves to the new (empty) row. On regular rows the prior
          // "cursor stays" behavior left the caret stranded at position 0
          // of the unchanged row with no visible indication that a new
          // row appeared above.
          if (head === '') {
            const prevSibling = siblings[selfIndex - 1]
            const created = await localDataService.createBlock(
              '',
              null,
              parentBlockId,
              generateKeyBetween(prevSibling?.placement.position ?? null, placement.position),
            )
            bump([`children:${parentBlockId}`])
            ctx.requestFocus(created.block.id)
            return
          }

          // Save head to current block (DOM was already updated by useBlockEditor).
          if (head !== item.block.content) {
            await localDataService.updateBlock(item.block.id, head, null)
            bump([`block:${item.block.id}`])
          }

          let newItem
          if (hasChildren && !collapsed) {
            // Block has visible children. Insert as the new first child so the
            // cursor lands on the row immediately below the current block.
            const firstChildPos = children[0]?.placement.position ?? null
            newItem = await localDataService.createBlock(
              tail,
              null,
              item.block.id,
              generateKeyBetween(null, firstChildPos),
            )
          } else {
            // No visible children — create as sibling after this block.
            const nextSibling = siblings[selfIndex + 1]
            newItem = await localDataService.createBlock(
              tail,
              null,
              parentBlockId,
              generateKeyBetween(
                placement.position,
                nextSibling?.placement.position ?? null,
              ),
            )
          }
          ctx.requestFocus(newItem.block.id)
          bump(hasChildren && !collapsed
            ? [`children:${item.block.id}`]
            : [`children:${parentBlockId}`]
          )
        }, item.block.id)
      } finally {
        isProcessing.current = false
      }
    },
    [
      hasChildren,
      collapsed,
      children,
      item.block.id,
      item.block.content,
      item.placement?.position,
      parentBlockId,
      ctx,
      bump,
      siblings,
      selfIndex,
    ],
  )

  // Multi-line paste: the editor has split the current block at the cursor
  // (head/tail) and already updated the DOM to show `head + lines[0]`. We
  // persist that change and create siblings for the remaining lines, with
  // `tail` appended to the last new sibling. Cursor lands at the end of
  // the last new block.
  const handleMultiLinePaste = useCallback(
    async ({ head, tail, lines }: { head: string; tail: string; lines: string[] }) => {
    // A property value has no placement, and every structural operation
    // below is expressed in placement terms. `decoration.structural` is
    // false for such a row so these are unreachable there; the guard says
    // so to the compiler.
    const placement = item.placement
    if (placement === null) return
      if (isProcessing.current) return
      if (lines.length < 2) return
      isProcessing.current = true
      try {
        await historyStore.batch('paste-multi-line', async () => {
          // Save the new content for the current block.
          const newCurrentContent = head + (lines[0] ?? '')
          if (newCurrentContent !== item.block.content) {
            await localDataService.updateBlock(item.block.id, newCurrentContent, null)
            bump([`block:${item.block.id}`])
          }

          // Build the list of sibling contents for lines[1..N-1], with tail
          // appended to the last entry.
          const siblingContents = lines.slice(1)
          const lastIdx = siblingContents.length - 1
          siblingContents[lastIdx] = (siblingContents[lastIdx] ?? '') + tail

          // Walk monotonically through the position space — start between the
          // current block and its next sibling, and after each insert pin the
          // lower bound to the freshly-generated key so subsequent generations
          // don't collide.
          const nextSibling = siblings[selfIndex + 1]
          const upperBound = nextSibling?.placement.position ?? null
          let lowerBound: string = placement.position
          let lastNewItemId: string | null = null
          for (const lineContent of siblingContents) {
            const pos = generateKeyBetween(lowerBound, upperBound)
            const created = await localDataService.createBlock(
              lineContent,
              null,
              parentBlockId,
              pos,
            )
            lastNewItemId = created.block.id
            lowerBound = pos
          }

          if (lastNewItemId) ctx.requestFocus(lastNewItemId)
          bump([`children:${parentBlockId}`])
        }, item.block.id)
      } finally {
        isProcessing.current = false
      }
    },
    [
      item.block.id,
      item.block.content,
      item.placement?.position,
      parentBlockId,
      ctx,
      bump,
      siblings,
      selfIndex,
    ],
  )

  // Stable ref so handleEnterEmpty can call the latest handleShiftTab without
  // a forward-reference / stale-closure problem.
  const shiftTabRef = useRef<() => void>(() => {})

  // A2: Enter on empty block → outdent (or no-op at root).
  const handleEnterEmpty = useCallback(() => {
    if (grandparentBlockId !== null) shiftTabRef.current()
    // else: at root depth, no-op
  }, [grandparentBlockId])

  // A3: Shift+Enter → create first child.
  const handleShiftEnter = useCallback(async () => {
    // A property value has no placement, and every structural operation
    // below is expressed in placement terms. `decoration.structural` is
    // false for such a row so these are unreachable there; the guard says
    // so to the compiler.
    const placement = item.placement
    if (placement === null) return
    if (isProcessing.current) return
    isProcessing.current = true
    try {
      await historyStore.batch('shift-enter-create-child', async () => {
        // Reify only when this row is a *reference* placement (placementCount
        // > 1 AND placement.isReference). Tag-clones / categorization
        // placements share placementCount > 1 but their children should
        // propagate, not become local. See `placements.is_reference` in the
        // Rust schema.
        let parent = item
        if (item.placementCount > 1 && placement.isReference) {
          const libPosition = generateKeyBetween(null, null)
          parent = await recordReifyPlacementToWrapper(
            rowKey,
            item.block.id,
            libPosition,
          )
        }
        // After reify, the wrapper has no children yet; fall through with a
        // recomputed firstChildPos against the (possibly new) parent.
        const parentChildren = parent === item
          ? children
          : await localDataService.getChildren(parent.block.id)
        const firstChildPos = parentChildren[0]?.placement.position ?? null
        const newItem = await localDataService.createBlock(
          '',
          null,
          parent.block.id,
          generateKeyBetween(null, firstChildPos),
        )
        // Force the parent open so the user sees the child they just created.
        if (parent.placement) ensureExpanded(parent.placement.id)
        ctx.requestFocus(newItem.block.id)
        bump([`children:${parent.block.id}`])
      }, item.block.id)
    } finally {
      isProcessing.current = false
    }
  }, [children, item, ctx, bump, ensureExpanded])

  // Convert this search node into a plain block, materializing the current
  // search results as reference placements under it. Used by both backspace-
  // empty and the "Turn into regular block" context-menu entry. Reference
  // placements (is_reference = 1) are correct here: the user is freezing a
  // dynamic list of @mention-style links to canonical blocks elsewhere —
  // adding a child to one of them should reify locally, not propagate to the
  // canonical block.
  const materializeSearchAsPlain = useCallback(async () => {
    const query = await localDataService.getSearchQuery(item.block.id)
    const results = query
      ? await localDataService.executeSearchQuery(item.block.id, query)
      : []
    await historyStore.batch('search-to-plain', async () => {
      let prevPos: string | null = null
      for (const r of results) {
        if (r.block.id === item.block.id) continue
        prevPos = generateKeyBetween(prevPos, null)
        await localDataService.createPlacement(r.block.id, item.block.id, prevPos, true)
      }
      await localDataService.setSearchQuery(item.block.id, { filter: null })
      await localDataService.setBlockKind(item.block.id, null)
    }, item.block.id)
    bump([
      `block:${item.block.id}`,
      `children:${parentBlockId}`,
      `children:${item.block.id}`,
      `search:${item.block.id}`,
    ])
  }, [item.block.id, parentBlockId, bump])

  const handleBackspaceEmpty = useCallback(async () => {
    // A property value has no placement, and every structural operation
    // below is expressed in placement terms. `decoration.structural` is
    // false for such a row so these are unreachable there; the guard says
    // so to the compiler.
    const placement = item.placement
    if (placement === null) return
    if (PROTECTED_IDS.has(item.block.id)) return
    if (isProcessing.current) return
    // Search nodes: backspace on an empty title reverts to a plain block
    // and snapshots the current search results as reference children, so the
    // user doesn't lose what they had built.
    if (isSearchKind) {
      isProcessing.current = true
      try {
        await materializeSearchAsPlain()
      } finally {
        isProcessing.current = false
      }
      return
    }
    isProcessing.current = true
    try {
      const prevInfo = ctx.getPrevEditorInfo(item.block.id)
      // Clones and blocks with children survive a blank backspace — the row
      // stays put and only the cursor hops to the previous editable block.
      // Auto-deleting these would silently destroy meaningful structure
      // (other clone placements, descendant subtrees). Uses the live
      // rendering count so a clone whose other instances were just
      // deleted (references panel, marquee, …) is recognized as a
      // singleton on the very next backspace.
      if (liveRenderingCount === 1 && !hasChildren) {
        await historyStore.batch('backspace-trash', async () => {
          await recordDeletePlacementOrTrash(
            rowKey,
            item.block.id,
            parentBlockId,
            placement.position,
          )
          await maybeCollapseWrapper(parentBlockId, parentPlacementId, grandparentBlockId, bump)
        }, item.block.id)
        bump([`children:${parentBlockId}`, `block:${item.block.id}`])
      }
      if (prevInfo) {
        requestAnimationFrame(() => {
          prevInfo.el.focus()
          setCursorAtEnd(prevInfo.el)
        })
      }
    } finally {
      isProcessing.current = false
    }
  }, [item.block.id, rowKey, item.placement?.position, liveRenderingCount, parentBlockId, parentPlacementId, grandparentBlockId, ctx, bump, isSearchKind, hasChildren, materializeSearchAsPlain])

  // Phase B: merge transfers children to the surviving block.
  const handleMergeWithPrev = useCallback(
    async (currentContent: string) => {
      if (PROTECTED_IDS.has(item.block.id)) return
      if (isProcessing.current) return
      const prevInfo = ctx.getPrevEditorInfo(item.block.id)
      if (!prevInfo) return
      isProcessing.current = true
      try {
        const prevContent = serializeEditorDOM(prevInfo.el)
        const mergedContent = prevContent + currentContent
        // Cursor lands at the join in visible-text space, where prev's
        // visible content ends.
        const joinOffset = contentToPlainText(prevContent).length

        // Update prev block DOM immediately for instant feedback.
        setEditorContent(prevInfo.el, mergedContent)
        prevInfo.el.dispatchEvent(new Event('input', { bubbles: true }))
        prevInfo.el.focus()

        setCursorAt(prevInfo.el, joinOffset)

        // One history batch wraps content edit + trash + child re-parents so
        // a single Cmd+Z restores all three. The recorded data service
        // auto-records updateBlock and trashBlock; recordMovePlacement
        // records the placement moves with their old parent / position.
        await historyStore.batch('merge-prev', async () => {
          await localDataService.updateBlock(prevInfo.blockId, mergedContent, null)
          await localDataService.trashBlock(item.block.id)
          if (hasChildren) {
            const prevExistingChildren = await localDataService.getChildren(prevInfo.blockId)
            let lastPos =
              prevExistingChildren[prevExistingChildren.length - 1]?.placement.position ?? null
            for (const child of children) {
              const newPos = generateKeyBetween(lastPos, null)
              await recordMovePlacement(
                child.placement.id,
                item.block.id,
                child.placement.position,
                prevInfo.blockId,
                newPos,
              )
              lastPos = newPos
            }
          }
          // Item is trashed — if its parent was a sole-link wrapper and item
          // was the last child, collapse the wrapper back into a placement.
          await maybeCollapseWrapper(parentBlockId, parentPlacementId, grandparentBlockId, bump)
        }, prevInfo.blockId)
        bump()
      } finally {
        isProcessing.current = false
      }
    },
    [item.block.id, hasChildren, children, parentBlockId, parentPlacementId, grandparentBlockId, ctx, bump],
  )

  const handleMergeWithNext = useCallback(async () => {
    if (isProcessing.current) return
    const nextInfo = ctx.getNextEditorInfo(item.block.id)
    if (!nextInfo) return
    if (PROTECTED_IDS.has(nextInfo.blockId)) return
    isProcessing.current = true
    try {
      const nextChildren = await localDataService.getChildren(nextInfo.blockId)
      const currentContent = divRef.current ? serializeEditorDOM(divRef.current) : ''
      const nextContent = serializeEditorDOM(nextInfo.el)
      const mergedContent = currentContent + nextContent
      const cursorOffset = contentToPlainText(currentContent).length

      if (divRef.current) {
        setEditorContent(divRef.current, mergedContent)
        divRef.current.dispatchEvent(new Event('input', { bubbles: true }))
        divRef.current.focus()
        setCursorAt(divRef.current, cursorOffset)
      }

      await historyStore.batch('merge-next', async () => {
        await localDataService.updateBlock(item.block.id, mergedContent, null)
        await localDataService.trashBlock(nextInfo.blockId)
        if (nextChildren.length > 0) {
          const currentExistingChildren = await localDataService.getChildren(item.block.id)
          let lastPos =
            currentExistingChildren[currentExistingChildren.length - 1]?.placement.position ?? null
          for (const child of nextChildren) {
            const newPos = generateKeyBetween(lastPos, null)
            await recordMovePlacement(
              child.placement.id,
              nextInfo.blockId,
              child.placement.position,
              item.block.id,
              newPos,
            )
            lastPos = newPos
          }
        }
      }, item.block.id)
      bump()
    } finally {
      isProcessing.current = false
    }
  }, [item.block.id, ctx, bump, divRef])

  const handleTab = useCallback(async () => {
    // A property value has no placement, and every structural operation
    // below is expressed in placement terms. `decoration.structural` is
    // false for such a row so these are unreachable there; the guard says
    // so to the compiler.
    const placement = item.placement
    if (placement === null) return
    if (isProcessing.current) return
    // Listing surfaces (schema panels, references entries) are not tree
    // positions — Tab on a property-def row would move the placement
    // under the previous sibling, removing it from the listing source
    // (PROPERTIES_BLOCK_ID's children) and making the row vanish. Skip
    // the structural op entirely; the editor still gets the focus
    // event, which is the only thing the user sees.
    if (!decoration.structural) return
    isProcessing.current = true  // set before early returns so blur can't auto-trash
    try {
      if (selfIndex === 0) return // first sibling — nowhere to indent into
      const prevSibling = siblings[selfIndex - 1]
      if (!prevSibling) return
      // Snapshot the active typing run BEFORE awaiting any data calls.
      // Without this, keystrokes that race in during the awaits keep
      // extending the same run and Cmd+Z would later revert the entire
      // pre+post-Tab text in one shot instead of just the post-Tab part.
      // The snapshot is pushed AFTER the move command so Cmd+Z still
      // reverts the typing first.
      const preTabTypingSnapshot = snapshotActiveTextEdit()
      // If the previous sibling renders as a *reference* placement of a
      // canonical (placementCount > 1 AND placement.isReference), reify it
      // into a local wrapper so the indented row becomes local instead of
      // propagating to every other placement of the canonical. Tag-clones
      // (isReference=false) have placementCount > 1 too but represent
      // categorization — children should propagate, so we skip reify there.
      // See `placements.is_reference` in the Rust schema for the full model.
      await historyStore.batch('tab-indent', async () => {
        let target = prevSibling
        if (prevSibling.placementCount > 1 && prevSibling.placement.isReference) {
          const libPosition = generateKeyBetween(null, null)
          target = await recordReifyPlacementToWrapper(
            prevSibling.placement.id,
            prevSibling.block.id,
            libPosition,
          )
        }
        const prevChildren = await localDataService.getChildren(target.block.id)
        const lastPrevChild = prevChildren[prevChildren.length - 1]
        const newPosition = generateKeyBetween(lastPrevChild?.placement.position ?? null, null)
        await recordMovePlacement(
          rowKey,
          parentBlockId,
          placement.position,
          target.block.id,
          newPosition,
        )
        if (preTabTypingSnapshot) pushSnapshot(preTabTypingSnapshot)
        // Capture any during-await typing as its own run, also AFTER the move.
        flushTextEdit()
        // The new parent's row may have been sitting at the default-collapsed
        // initial state (no manual expand toggle since creation). Without
        // this, the freshly-indented child is hidden and the user can't
        // continue typing into it.
        ensureExpanded(target.placement.id)
        // Prefetch both children lists so the next render of each useChildren
        // applies its update synchronously from the override cache instead of
        // awaiting independent SQLite fetches — that would otherwise paint an
        // intermediate frame (block missing from old parent, not yet in new
        // one, or duplicated) and the user sees the rows below "slide back
        // and then down again".
        const [oldList, newList] = await Promise.all([
          localDataService.getChildren(parentBlockId),
          localDataService.getChildren(target.block.id),
        ])
        setChildrenOverride(parentBlockId ?? 'null', oldList)
        setChildrenOverride(target.block.id, newList)
        // forcePendingFocus, not requestFocus: the block unmounts from this parent and
        // remounts under target, so the focusMap entry for this block is stale.
        ctx.forcePendingFocus(item.block.id)
        bump([`children:${parentBlockId}`, `children:${target.block.id}`])
      }, item.block.id)
    } finally {
      // Defer reset: bump() schedules a re-render that unmounts this element and
      // fires blur. The reset must happen AFTER blur so the isProcessing guard in
      // handleBlur fires correctly and doesn't auto-trash the empty block.
      requestAnimationFrame(() => { isProcessing.current = false })
    }
  }, [rowKey, item.placement?.position, item.block.id, siblings, selfIndex, parentBlockId, ctx, bump, ensureExpanded, setChildrenOverride, decoration.structural])

  const handleShiftTab = useCallback(async () => {
    // A property value has no placement, and every structural operation
    // below is expressed in placement terms. `decoration.structural` is
    // false for such a row so these are unreachable there; the guard says
    // so to the compiler.
    const placement = item.placement
    if (placement === null) return
    if (isProcessing.current) return
    if (!decoration.structural) return // listing rows aren't tree positions — see handleTab
    isProcessing.current = true  // set before early returns so blur can't auto-trash
    try {
      if (grandparentBlockId === null) return // root level — can't dedent further
      if (parentIsCalendarBlock) return // can't escape a calendar block
      // See handleTab for why we snapshot pre-await; same race applies.
      const preTabTypingSnapshot = snapshotActiveTextEdit()
      // Find where the current parent sits in the grandparent's children list
      // so we can insert this block immediately after it.
      const grandparentChildren = await localDataService.getChildren(grandparentBlockId)
      const parentIdx = grandparentChildren.findIndex((c) => c.block.id === parentBlockId)
      const parentEntry = grandparentChildren[parentIdx]
      const nextAfterParent = grandparentChildren[parentIdx + 1]
      const newPosition = generateKeyBetween(
        parentEntry?.placement.position ?? null,
        nextAfterParent?.placement.position ?? null,
      )
      await historyStore.batch('shift-tab', async () => {
        await recordMovePlacement(
          rowKey,
          parentBlockId,
          placement.position,
          grandparentBlockId,
          newPosition,
        )
        await maybeCollapseWrapper(parentBlockId, parentPlacementId, grandparentBlockId, bump)
      }, item.block.id)
      if (preTabTypingSnapshot) pushSnapshot(preTabTypingSnapshot)
      flushTextEdit()
      // Prefetch + override so both useChildren updates land in the same
      // render commit — same flicker concern as handleTab.
      const [oldList, newList] = await Promise.all([
        localDataService.getChildren(parentBlockId),
        localDataService.getChildren(grandparentBlockId),
      ])
      setChildrenOverride(parentBlockId ?? 'null', oldList)
      setChildrenOverride(grandparentBlockId, newList)
      // Same reasoning as handleTab: block remounts under new parent.
      ctx.forcePendingFocus(item.block.id)
      bump([`children:${parentBlockId}`, `children:${grandparentBlockId}`])
    } finally {
      // Same deferred reset as handleTab — see comment there.
      requestAnimationFrame(() => { isProcessing.current = false })
    }
  }, [rowKey, item.placement?.position, item.block.id, grandparentBlockId, parentBlockId, parentPlacementId, parentIsCalendarBlock, ctx, bump, setChildrenOverride, decoration.structural])

  // Keep the ref in sync so handleEnterEmpty always calls the latest handleShiftTab.
  shiftTabRef.current = handleShiftTab

  // A4: Cmd/Ctrl+↑ — swap with previous sibling. No-op at first sibling
  // — the block stays at its nesting level (Workflowy semantics).
  const handleMoveUp = useCallback(async () => {
    // A property value has no placement, and every structural operation
    // below is expressed in placement terms. `decoration.structural` is
    // false for such a row so these are unreachable there; the guard says
    // so to the compiler.
    const placement = item.placement
    if (placement === null) return
    if (isProcessing.current) return
    if (selfIndex === 0) return // first sibling — nowhere to move at this level
    isProcessing.current = true
    try {
      const target = siblings[selfIndex - 1]
      const before = siblings[selfIndex - 2]
      const newPos = generateKeyBetween(
        before?.placement.position ?? null,
        target?.placement.position ?? null,
      )
      const preTypingSnapshot = snapshotActiveTextEdit()
      await recordMovePlacement(
        rowKey,
        parentBlockId,
        placement.position,
        parentBlockId,
        newPos,
      )
      if (preTypingSnapshot) pushSnapshot(preTypingSnapshot)
      flushTextEdit()
      ctx.forcePendingFocus(item.block.id)
      bump([`children:${parentBlockId}`])
    } finally {
      isProcessing.current = false
    }
  }, [selfIndex, siblings, rowKey, item.placement?.position, item.block.id, parentBlockId, ctx, bump])

  // A4: Cmd/Ctrl+↓ — swap with next sibling. No-op at last sibling.
  const handleMoveDown = useCallback(async () => {
    // A property value has no placement, and every structural operation
    // below is expressed in placement terms. `decoration.structural` is
    // false for such a row so these are unreachable there; the guard says
    // so to the compiler.
    const placement = item.placement
    if (placement === null) return
    if (isProcessing.current) return
    if (selfIndex >= siblings.length - 1) return // last sibling — nowhere to move at this level
    isProcessing.current = true
    try {
      const target = siblings[selfIndex + 1]
      const after = siblings[selfIndex + 2]
      const newPos = generateKeyBetween(
        target?.placement.position ?? null,
        after?.placement.position ?? null,
      )
      const preTypingSnapshot = snapshotActiveTextEdit()
      await recordMovePlacement(
        rowKey,
        parentBlockId,
        placement.position,
        parentBlockId,
        newPos,
      )
      if (preTypingSnapshot) pushSnapshot(preTypingSnapshot)
      flushTextEdit()
      ctx.forcePendingFocus(item.block.id)
      bump([`children:${parentBlockId}`])
    } finally {
      isProcessing.current = false
    }
  }, [selfIndex, siblings, rowKey, item.placement?.position, item.block.id, parentBlockId, ctx, bump])

  const handleDeleteBlock = useCallback(async () => {
    // A property value has no placement, and every structural operation
    // below is expressed in placement terms. `decoration.structural` is
    // false for such a row so these are unreachable there; the guard says
    // so to the compiler.
    const placement = item.placement
    if (placement === null) return
    if (PROTECTED_IDS.has(item.block.id)) return
    // A row under the Tags anchor IS a tag. Deleting it has to delete the
    // tag — strip it from every block carrying it — and not merely trash the
    // heading, which is what the placement path below would do and what left
    // the tag to be recreated by the loader on the next sync. It destroys
    // something the user cannot see from here, so it asks first.
    if (isTagBlock) {
      const usage = await localDataService.getTagUsage(item.block.content)
      setPendingTagDelete({ tag: item.block.content, usage })
      return
    }
    if (isProcessing.current) return
    isProcessing.current = true
    try {
      const prevInfo = ctx.getPrevEditorInfo(item.block.id)
      // Clones have multiple placements — deleting *this rendering* must
      // detach only the placement, not trash the underlying block (which
      // would wipe every other rendering of the same block).
      await historyStore.batch('delete-block', async () => {
        if (item.placementCount > 1) {
          // Multi-placement: detach this rendering. recordRemovePlacement
          // captures the parent + position so undo can restore.
          await recordRemovePlacement(
            rowKey,
            item.block.id,
            parentBlockId,
            placement.position,
          )
        } else {
          // Last placement: trash only when nothing else references the
          // block (other placements, property values, mentions). Otherwise
          // detach the placement and let the block live as a private orphan.
          await recordDeletePlacementOrTrash(
            rowKey,
            item.block.id,
            parentBlockId,
            placement.position,
          )
        }
        await maybeCollapseWrapper(parentBlockId, parentPlacementId, grandparentBlockId, bump)
      }, item.block.id)
      // Refresh per-tag listings so a delete from a tag-page row removes
      // the entry without a manual reload. The block's tags are local
      // here (passed via item.tags / read into `tags`) — bump every one.
      const tagTopics = tags.map((t) => `blocks-by-tag:${t}`)
      bump([`children:${parentBlockId}`, `block:${item.block.id}`, ...tagTopics])
      if (prevInfo) requestAnimationFrame(() => prevInfo.el.focus())
    } finally {
      isProcessing.current = false
    }
  }, [item.block.id, rowKey, item.placement?.position, item.placementCount, parentBlockId, parentPlacementId, grandparentBlockId, ctx, bump, tags])

  // "Remove this rendering". On a tree row that detaches the placement or
  // trashes the block; a value row removes the VALUE and leaves the block it
  // points at. Feeds the context menu, Cmd/Ctrl+Backspace in the editor, and
  // the pill's two-step detach — all three were separate spellings of the
  // same intention, and a surface should only have to redefine it once.
  const onDeleteRow = rowGestures?.onDelete ?? handleDeleteBlock

  // Handed to whichever gestures the surface owns, so a wrapper never
  // re-fetches what this row has already loaded. A ref because the editor
  // callbacks below are memoized and would otherwise close over a stale
  // snapshot; it is refreshed during render, before any of them can fire.
  const rowContextRef = useRef<RowContext>({
    children,
    hasChildren,
    collapsed,
    tags,
    content: item.block.content,
    mentionActive: false,
    tagActive: false,
  })

  // A surface that owns a gesture wins; otherwise it means what it means in
  // the tree. Each is spelled once and handed to all three places a row can
  // take keys from — the editor, the pill hook and `PillWidget` — because a
  // value row at rest is a pill, and a pill that skipped the surface's
  // gestures fell through to tree handlers that no-op without a placement.
  const onEnterRow = rowGestures?.onEnter
    ? (head: string, tail: string) => rowGestures.onEnter!(head, tail, rowContextRef.current)
    : handleEnter
  const onMoveUpRow = rowGestures?.onMoveUp ?? handleMoveUp
  const onMoveDownRow = rowGestures?.onMoveDown ?? handleMoveDown

  const {
    nameTaken,
    handleKeyDown,
    handleInput,
    handleBeforeInput,
    handleFocus,
    handleEditorBlur,
    handlePaste,
    mentionQuery,
    mentionAnchor,
    insertMention,
    tagQuery,
    tagAnchor,
    applyTag,
    selectionMention,
    insertSelectionMention,
    closeSelectionMention,
  } = useBlockEditor({
    blockId: item.block.id,
    parentBlockId,
    initialContent: item.block.content,
    divRef,
    // Tab, Shift+Tab and the two merges are deliberately NOT overridable:
    // there is no sensible field-level reading of "join this value to the
    // one above", and the tree versions already no-op without a placement.
    onEnter: onEnterRow,
    onEnterEmpty: rowGestures?.onEnterEmpty ?? handleEnterEmpty,
    onShiftEnter: rowGestures?.onShiftEnter
      ? () => rowGestures.onShiftEnter!(rowContextRef.current)
      : handleShiftEnter,
    onBackspaceEmpty: rowGestures?.onBackspaceEmpty ?? handleBackspaceEmpty,
    onMergeWithPrev: handleMergeWithPrev,
    onMergeWithNext: handleMergeWithNext,
    onTab: handleTab,
    onShiftTab: handleShiftTab,
    onMoveUp: onMoveUpRow,
    onMoveDown: onMoveDownRow,
    onMultiLinePaste: handleMultiLinePaste,
    onSearchPrefix: !PROTECTED_IDS.has(item.block.id) && !isSearchKind
      ? async () => {
          await historyStore.batch('search-prefix', async () => {
            await localDataService.setBlockKind(item.block.id, 'search')
            await localDataService.setSearchQuery(item.block.id, { filter: null })
            // The title stays empty: the editor draws UNTITLED_SEARCH_LABEL
            // in grey until the first key replaces it. The `?` was stripped
            // from the DOM on input; the store still holds it until this.
            await localDataService.updateBlock(item.block.id, '', null)
          }, item.block.id)
          // Force the row open so the SearchSetupPanel below it actually
          // renders without a click — pairs with the `searchpanel:` key
          // prefix that opens the panel itself by default.
          ensureExpanded(rowKey)
          bump([
            `block:${item.block.id}`,
            `children:${parentBlockId}`,
            `search:${item.block.id}`,
          ])
        }
      : undefined,
    // Cmd/Ctrl+Backspace inside the editor → "delete this instance".
    // Reuses the same smart detach-or-trash logic as the right-click menu
    // and marquee Delete (handleDeleteBlock), so undo + focus restoration
    // are identical. Without this, Cmd+Backspace would clear the block's
    // content and propagate the erasure to every other rendering.
    onDeleteInstance: onDeleteRow,
  })

  useAutoRenamePills(divRef, item.block.id, parentBlockId)


  // Selection-mention: separate search filter from the locked label so the
  // user can refine the suggestion list without changing what the pill says.
  const [selectionSearchQuery, setSelectionSearchQuery] = useState('')
  const [selectedSelectionMentionIndex, setSelectedSelectionMentionIndex] = useState(0)
  useEffect(() => {
    if (selectionMention === null) {
      setSelectionSearchQuery('')
      setSelectedSelectionMentionIndex(0)
    }
  }, [selectionMention])
  const selectionEffectiveQuery =
    selectionMention === null
      ? null
      : (selectionSearchQuery.trim() || selectionMention.label)
  const selectionMentionResults = useSearchBlocks(selectionEffectiveQuery)
  useEffect(() => {
    setSelectedSelectionMentionIndex(selectionMentionResults.length > 0 ? 0 : -1)
  }, [selectionMentionResults])

  const createAndSelectionMention = useCallback(async () => {
    if (selectionMention === null) return
    const label = selectionMention.label
    const newBlock = await localDataService.createBlock(
      label,
      null,
      LIBRARY_BLOCK_ID,
      generateKeyBetween(null, null),
    )
    insertSelectionMention(newBlock.block.id, label)
  }, [selectionMention, insertSelectionMention])

  const onSelectSelectionMention = useCallback(
    (id: string) => {
      if (selectionMention === null) return
      insertSelectionMention(id, selectionMention.label)
    },
    [selectionMention, insertSelectionMention],
  )


  // Menu-triggered tag input has its own parallel autocomplete state — the
  // editor's `#`-driven autocomplete keys off `tagQuery`, but this input is
  // a separate widget that needs its own results + selection bookkeeping.
  const { tags: tagInputResults } = useSearchTags(tagInputOpen ? tagInputValue : null)
  const [selectedTagInputIndex, setSelectedTagInputIndex] = useState(-1)
  useEffect(() => {
    setSelectedTagInputIndex(tagInputResults.length > 0 ? 0 : -1)
  }, [tagInputResults])


  const applyTagInputResult = useCallback((tag: string) => {
    const targets = tagInputTargetIds
    // Several blocks (a selection), or one that is not this row's own block
    // (the target of a link-only row, see `openTagInputOnPillTarget`).
    if (targets && (targets.length > 1 || targets[0] !== item.block.id)) {
      void historyStore
        .batch('multi-add-tag', async () => {
          for (const id of targets) {
            await localDataService.addTag(id, tag)
          }
        }, targets[0] ?? null)
        .then(() => {
          for (const id of targets) {
            bump([`tags:${id}`, `properties:${id}`, `children:${id}`])
          }
        })
    } else {
      void addTag(tag)
    }
    setTagInputValue('')
    setTagInputOpen(false)
    setTagInputTargetIds(null)
  }, [addTag, tagInputTargetIds, bump, item.block.id])

  const createTagFromTagInput = useCallback(() => {
    const tag = canonicalTagName(tagInputValue)
    if (!tag) return
    applyTagInputResult(tag)
  }, [tagInputValue, applyTagInputResult])

  const applyTagAndAdd = useCallback(async (tag: string) => {
    isProcessing.current = true
    try {
      applyTag(tag)
      await addTag(tag)
    } finally {
      requestAnimationFrame(() => { isProcessing.current = false })
    }
  }, [applyTag, addTag])

  const createTagFromQuery = useCallback(() => {
    if (tagQuery === null) return
    const tag = canonicalTagName(tagQuery)
    if (!tag) return
    void applyTagAndAdd(tag)
  }, [tagQuery, applyTagAndAdd])

  const createAndMentionBlock = useCallback(async () => {
    if (mentionQuery === null) return
    const label = mentionQuery || 'Untitled'
    const newBlock = await localDataService.createBlock(
      label,
      null,
      LIBRARY_BLOCK_ID,
      generateKeyBetween(null, null),
    )
    insertMention(newBlock.block.id, label)
  }, [mentionQuery, insertMention])

  // Tag and mention popups: results, selection and key capture, shared with
  // the value cell through `useMentionTagPopups`. What is left here is the
  // composition — popups first, then the editor's own keys.
  const {
    mentionResults,
    selectedMentionIndex,
    setSelectedMentionIndex,
    tagResults,
    selectedTagIndex,
    setSelectedTagIndex,
    handlePopupKeys,
  } = useMentionTagPopups({
    mentionQuery,
    tagQuery,
    insertMention,
    applyTagAndAdd,
    createTagFromQuery,
    createAndMentionBlock,
  })

  const handleKeyDownWithMention = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      // The mention and tag popups first, then the surface's own, then the
      // editor. A property value's saved-value suggestions sat exactly here
      // before the fold: behind an open mention list, ahead of plain typing.
      if (fieldPickerEnabled && e.key === 'Escape') fieldPicker.dismiss()
      if (handlePopupKeys(e)) return
      if (rowGestures?.onEditorKeyDown?.(e, rowContextRef.current)) return
      if (fieldPickerEnabled && fieldPicker.onKeyDown(e, rowContextRef.current)) return
      handleKeyDown(e)
    },
    [rowGestures, handlePopupKeys, handleKeyDown, fieldPickerEnabled, fieldPicker],
  )

  // Empty block auto-trash on blur. Inline-link pills are already in the DOM
  // (useBlockEditor mounted them and they survive focus/blur), so there's no
  // re-rendering to do here.
  // Pill mode: blocks with multiple renderings (other placements or
  // Pill mode: blocks with multiple renderings (other placements or
  // property-value refs) render their content as a non-editable pill
  // instead of an editable text field. Edits to a clone's content
  // propagate to every rendering, so we require an explicit double-click
  // gesture to enter edit mode. Informational rows already render in a
  // decoration-cleared mode (e.g. references panel) — no extra chrome.
  // `asClonePill` forces pill rendering for contexts where the host
  // semantically treats this rendering as a clone (property-table key
  // cells), independent of the actual rendering count. Bullet shape
  // and detach routing are forced to match below.
  const isPill = asClonePill || (liveRenderingCount > 1 && decoration.pillable)

  // `#` on a row that is nothing but a pill tags the block the pill stands
  // for: a clone row's block IS the original, a link-only row points at it.
  // Reifying first would tag a fresh wrapper instead, and the row would stop
  // being a clone — the opposite of what the user asked for.
  const openTagInputOnPillTarget = useCallback(() => {
    const target = isPill ? item.block.id : parseSoleLink(item.block.content)?.id
    if (!target) return
    setTagInputValue('')
    setTagInputTargetIds([target])
    setTagInputInline(true)
    setTagInputOpen(true)
  }, [isPill, item.block.id, item.block.content])

  // Reify-on-type: outline-row-specific implementation of the gesture the
  // pill hook delegates to us. Creates a wrapper block via
  // `reify_placement_to_wrapper`, seeds it with the typed character at
  // the correct side, then bumps the data version so the new wrapper row
  // mounts in this slot. Single history batch so undo reverses both the
  // reify and the character write in one step.
  const handleReifyOnType = useCallback(
    async (char: string, side: 'left' | 'right') => {
      const insertBeforePill = side === 'left'
      await historyStore.batch('reify-on-type', async () => {
        const libPosition = generateKeyBetween(null, null)
        const wrapper = await recordReifyPlacementToWrapper(
          rowKey,
          item.block.id,
          libPosition,
        )
        // Write the wrapper's canonical content with the typed char in
        // its correct position BEFORE the bump so the new row mounts
        // with the character already there. Two reasons we don't try
        // to execCommand into the post-mount editor:
        //   (a) the timing is brittle — the editor's seed effect runs
        //       after React's commit, but execCommand wants focus + a
        //       valid selection, which may not yet exist.
        //   (b) without the character, the wrapper's content is just
        //       `[[id:UUID][label]]` (a sole link), and handleBlur's
        //       auto-convert-to-clone would collapse the wrapper back
        //       into a placement of the original block on the very
        //       next blur.
        // localDataService (recorded) so the typed-char write enters
        // the same history batch as the reify — single undo step for
        // the whole "I typed a character on a clone" gesture.
        //
        // A separating space detaches the typed char from the pill —
        // matching the property-value reify and the user's spec ("typed
        // text keeps that space"). Prepend: `x [link]` (caret after the
        // char, offset 1). Append: `[link] x` (caret at end).
        const wrapperContent = reifiedPillContent(char, wrapper.block.content, side)
        await localDataService.updateBlock(wrapper.block.id, wrapperContent, null)
        bump([`children:${parentBlockId}`, `block:${wrapper.block.id}`])
        // Append: caret at end (after the typed char). Prepend: caret at
        // offset 1, right after the typed char and before the space.
        // Passing col through requestFocus folds the caret placement into
        // the registered focusFn that fires at mount time — eliminates the
        // race where typing the next character lands at end because the
        // editor isn't queryable yet via the old double-rAF + querySelector.
        ctx.requestFocus(wrapper.block.id, insertBeforePill ? 1 : undefined)
      }, item.block.id)
    },
    [rowKey, item.block.id, parentBlockId, bump, ctx],
  )
  // A value reifies by rebinding the VALUE; the tree version above retargets
  // a placement, which a value row does not have.
  //
  // Either way the pill that took the first key is on its way out, and the
  // editor that replaces it mounts only once the new block is written. A key
  // typed in between reached the old pill, which reified a second time, or
  // the body, which dropped it. So keys are held at the window until the new
  // editor has focus, then typed into it.
  const reifyInFlight = useRef(false)
  const onReifyOnTypeRow = useCallback(
    async (char: string, side: 'left' | 'right') => {
      if (reifyInFlight.current) return
      reifyInFlight.current = true
      const held: string[] = []
      const hold = (e: KeyboardEvent) => {
        if (e.key.length !== 1 || e.metaKey || e.ctrlKey || e.altKey) return
        e.preventDefault()
        e.stopPropagation()
        held.push(e.key)
      }
      window.addEventListener('keydown', hold, true)
      try {
        await (rowGestures?.onReifyOnType
          ? rowGestures.onReifyOnType(char, side, rowContextRef.current)
          : handleReifyOnType(char, side))
        const editor = await editorFocusedAway(item.block.id)
        window.removeEventListener('keydown', hold, true)
        if (editor && held.length > 0) document.execCommand('insertText', false, held.join(''))
      } finally {
        window.removeEventListener('keydown', hold, true)
        reifyInFlight.current = false
      }
    },
    [rowGestures, handleReifyOnType, item.block.id],
  )

  // Subscribe to the canonical block's content directly so a clone-pill
  // row stays in sync with edits made via OTHER clone rows (or edits
  // made by anyone else). `useChildren` only refetches on
  // `children:<parent>` bumps, so a sibling-clone-elsewhere editing the
  // canonical bumps `block:X` but never re-triggers this row's children
  // fetch — without this subscription the pill label would stay stale
  // until the parent's children list happens to refetch for some other
  // reason. The cost is one extra `getBlock` per row on bumps; cheap.
  const { block: liveBlock } = useBlock(item.block.id)
  const liveBlockContent = liveBlock?.content ?? item.block.content
  rowContextRef.current = {
    children,
    hasChildren,
    collapsed,
    tags,
    content: liveBlockContent,
    mentionActive: mentionQuery !== null,
    tagActive: tagQuery !== null,
  }

  // Virtual pill: the row's content is a sole link to ANOTHER block
  // (e.g. `[[id:X][label]]` only, nothing else). Data-wise this row is
  // a singleton wrapper (placementCount=1, so `isPill` is false), but
  // VISUALLY it represents the link target — same shape as a clone
  // pill. We flip a state on/off as the content crosses the sole-link
  // boundary so the row gets dressed up immediately, without waiting
  // for the blur-time `convert_to_clone` data migration. The `useState`
  // initializer captures the mount-time value from `item.block.content`;
  // later content changes flow through the effect below (external
  // updates) and `refreshVirtualPill` (live DOM updates during typing).
  const [isVirtualPill, setIsVirtualPill] = useState(() => {
    if (!decoration.pillable) return false
    const link = parseSoleLink(item.block.content)
    return link != null && link.id !== item.block.id
  })
  useEffect(() => {
    if (!decoration.pillable || hasChildren) {
      setIsVirtualPill(false)
      return
    }
    const link = parseSoleLink(liveBlockContent)
    setIsVirtualPill(link != null && link.id !== item.block.id)
  }, [liveBlockContent, decoration.pillable, hasChildren, item.block.id])
  const refreshVirtualPill = useCallback(() => {
    if (!decoration.pillable || hasChildren) {
      setIsVirtualPill(false)
      return
    }
    const el = divRef.current
    if (!el) return
    const live = serializeEditorDOM(el)
    const link = parseSoleLink(live)
    setIsVirtualPill(link != null && link.id !== item.block.id)
  }, [decoration.pillable, hasChildren, item.block.id])

  // The pill hook owns the editor's pill-mode state and all the keyboard
  // gestures that flow through it. We give it the data-derived `isPill`,
  // the live-driven `isVirtualPill`, the canonical content (for seed +
  // sync), and the per-surface implementations of detach / reify /
  // Enter / non-pill key delegation.
  const {
    pillModeActive,
    isEditingPill,
    initialEditorHtml,
    handlePillKeyDown,
    handlePillDoubleClick,
    armCloneWarning,
    tickCloneWarning,
    showCloneEditWarning,
    resetOnBlur: resetPillOnBlur,
  } = usePillModeEditor({
    divRef,
    isPill,
    isVirtualPill,
    blockContent: liveBlockContent,
    warningCount: liveRenderingCount,
    onDetach: onDeleteRow,
    onReifyOnType: onReifyOnTypeRow,
    onTagKey: openTagInputOnPillTarget,
    onEnter: onEnterRow,
    delegateKeyDown: handleKeyDownWithMention,
  })

  // A tag row's name when the user started editing it. On blur, a change is
  // a rename of the tag everywhere it is used, not just of this row.
  const nameAtFocusRef = useRef('')
  const handleFocusWithCloneWarning = useCallback(() => {
    nameAtFocusRef.current = divRef.current ? serializeEditorDOM(divRef.current) : item.block.content
    armCloneWarning()
    handleFocus()
    rowGestures?.onEditorFocus?.()
    if (fieldPickerEnabled) fieldPicker.onFocus()
  }, [armCloneWarning, handleFocus, rowGestures, divRef, item.block.content, fieldPickerEnabled, fieldPicker])

  const handleInputWithCloneWarning = useCallback(() => {
    tickCloneWarning()
    handleInput()
    // Re-evaluate the sole-link state from live DOM so the row flips
    // into / out of the virtual-pill visual on the same input tick
    // — no waiting for the 300ms autosave roundtrip.
    refreshVirtualPill()
    rowGestures?.onEditorInput?.()
    if (fieldPickerEnabled && divRef.current) fieldPicker.onInput(serializeEditorDOM(divRef.current))
  }, [tickCloneWarning, handleInput, refreshVirtualPill, rowGestures, fieldPickerEnabled, fieldPicker, divRef])

  // Click on the empty space of a pill row (outside the pill content,
  // bullet, and rowExtras) → focus the pill's editor cell AND park the
  // caret at the end of its content so the user sees a real caret. The
  // editor is contentEditable=true even in pill mode (input is
  // intercepted in JS), so focusing it shows a caret immediately.
  // Reify is deferred until the user actually types (handlePillKeyDown).
  const handleRowClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!isPill || isEditingPill) return
      if (!decoration.draggable) return
      const target = e.target as HTMLElement
      if (target.closest('.block-editor-input')) return
      if (target.closest('.outline-item-bullet')) return
      if (target.closest('.outline-item-actions')) return
      if (target.closest('.block-decoration-chips')) return
      if (target.closest('.inline-link')) return
      if (target.closest('.block-tag')) return
      if (target.closest('button, a, input, textarea, select, label')) return
      const editor = e.currentTarget.querySelector<HTMLDivElement>('.block-editor-input')
      if (!editor) return
      editor.focus()
      setCursorAtEnd(editor)
    },
    [isPill, isEditingPill, decoration.draggable],
  )

  const handleBlur = useCallback(async () => {
    // Exit pill edit-mode and any pill-selected state, and flush the
    // debounced save. Unconditional: this is cleanup, not policy, and it has
    // to run before any early return below — otherwise a row that declines
    // the tree's blur behaviour would also silently drop the edit the user
    // just typed.
    resetPillOnBlur()
    handleEditorBlur()
    fieldPicker.onBlur()
    // What happens NEXT is policy, and a surface can own it. The tree's is
    // auto-trash an empty block, collapse a spent wrapper, convert a sole
    // link into a clone. A value cell removes the empty value and rebinds a
    // sole link to the block it names — the same two intentions, against a
    // field instead of a placement.
    if (rowGestures?.onBlur) {
      const liveEl = divRef.current
      await rowGestures.onBlur(liveEl ? serializeEditorDOM(liveEl) : '', rowContextRef.current)
      return
    }
    // Everything past here is expressed in placement terms.
    const placement = item.placement
    if (placement === null) return
    if (isProcessing.current) return  // guard: don't auto-trash during structural ops
    if (ctx.isBlockMoving(item.block.id)) return  // guard: block is mid-move (context-level, survives remount)
    if (ctx.isBlurSuppressed()) return  // guard: marquee multi-action in flight
    if (PROTECTED_IDS.has(item.block.id)) return
    if (isSearchKind) return  // search nodes don't auto-trash on empty title — backspace-empty reverts to plain instead
    if (!tagsLoaded) return  // guard: tags still loading after remount — don't auto-trash
    const el = divRef.current
    const content = el ? serializeEditorDOM(el) : ''
    // A row typed inside a tag's `Fields` container resolves to a property
    // definition bound to that tag. Blur is the commit point the codebase
    // already uses for this shape of conversion (sole-link → clone, just
    // below), and it keeps a half-typed name from minting a property.
    if (parentKind === FIELDS_KIND && content.length > 0) {
      const bound = await localDataService.bindTypedFieldRow(item.block.id)
      if (bound !== null && bound.defId !== item.block.id) {
        // Undoable as one step: the receipt names the definition it may have
        // minted, the placement it replaced in each container, and whether
        // the typed row was trashed. `unbindTypedFieldRow` reverses exactly
        // those, by their original ids.
        historyStore.run({ kind: 'bindTypedFieldRow', bound }, bound.placeholderId)
        // Global: this created a definition, bound it to a tag and replaced
        // a row — the Properties anchor, the tag's fields and this outline
        // all moved.
        bump()
        return
      }
    }
    // A tag row in the Tags outline (C4). Its name is canonicalised the way
    // the # menu does, and a changed name renames the tag on every block
    // carrying it — renaming the row alone left them all on the old name.
    // A rename the main process refuses (the name is another tag's) puts the
    // old name back, since a half-renamed tag is two tags.
    if (isTagBlock && content.trim().length > 0) {
      const canonical = canonicalTagName(content)
      const before = canonicalTagName(nameAtFocusRef.current)
      try {
        if (canonical !== content) {
          if (divRef.current) setEditorContent(divRef.current, canonical)
          await rawLocalDataService.updateBlock(item.block.id, canonical, null)
        }
        if (before !== '' && before !== canonical) {
          await localDataService.renameTag(before, canonical)
          historyStore.run({ kind: 'renameTag', blockId: item.block.id, before, after: canonical }, item.block.id)
        }
      } catch {
        if (before !== '') {
          if (divRef.current) setEditorContent(divRef.current, before)
          await rawLocalDataService.updateBlock(item.block.id, before, null)
        }
      }
      bump()
      return
    }
    // A plain row left directly on a tag page (C2, C3): named "Fields" or
    // "Template" it becomes that container, otherwise it goes into Template.
    // The main process decides and answers null for any other row.
    if (tagContext && parentKind == null && item.block.kind == null && content.trim().length > 0) {
      const settled = await localDataService.settleTagChild(item.block.id)
      if (settled !== null) {
        historyStore.run({ kind: 'settleTagChild', receipt: settled }, item.block.id)
        ensureExpanded(settled.kind === 'moved' ? settled.containerPlacementId : settled.placementId)
        bump()
        return
      }
    }
    if (content.length === 0 && tags.length === 0) {
      // Clones and blocks with children are preserved when blank — auto-trash
      // would silently destroy meaningful structure. The empty row stays put
      // and the user can remove it explicitly via the contextual menu.
      // "Clone" here means any block with multiple renderings: another
      // outline placement OR a property-value field referencing it.
      // Uses the live rendering count so a clone whose other instances
      // were just deleted (in the references panel, marquee, …) is
      // correctly recognized as a singleton on the very next blur.
      if (liveRenderingCount > 1 || hasChildren) return
      // Batch the auto-trash with the wrapper-collapse check so single Cmd+Z
      // reverses both, and so the collapse fires immediately when this child
      // was the last one inside a sole-link wrapper. Without the collapse
      // here, the wrapper sits as a stale wrapper-with-no-children until the
      // next blur on the wrapper itself happens to re-fire convert_to_clone.
      await historyStore.batch('blur-auto-trash', async () => {
        await recordDeletePlacementOrTrash(
          rowKey,
          item.block.id,
          parentBlockId,
          placement.position,
        )
        await maybeCollapseWrapper(parentBlockId, parentPlacementId, grandparentBlockId, bump)
      }, item.block.id)
      bump([`children:${parentBlockId}`, `block:${item.block.id}`])
      return
    }
    // Clone detection: if sole content is a block reference and no children, convert to clone.
    if (!hasChildren) {
      const soleLink = parseSoleLink(content)
      if (soleLink && soleLink.id !== item.block.id) {
        try {
          const libPosition = generateKeyBetween(null, null)
          await recordConvertToClone(rowKey, item.block.id, soleLink.id, libPosition)
          bump([`children:${parentBlockId}`])
          return
        } catch {
          // Referenced block may not exist or is trashed — skip conversion silently.
        }
      }
    }
  }, [handleEditorBlur, resetPillOnBlur, item.block.id, item.block.kind, rowKey, item.placement?.position, liveRenderingCount, divRef, bump, tags, tagsLoaded, ctx, hasChildren, parentBlockId, parentPlacementId, grandparentBlockId, isSearchKind, parentKind, rowGestures, isTagBlock, tagContext, ensureExpanded])

  // MouseDown on a rendered inline-link span → hoist to that block.
  // Alt+mouseDown toggles an in-place portal view under this row: a fresh
  // alt-click opens, a repeat alt-click on the same pill dismisses.
  const handleLinkHoist = useLinkClickHoist(
    useCallback((id: string, path: string[]) => onHoist(id, [], path), [onHoist]),
    useCallback(
      (linkBlockId: string) => togglePortal(rowKey, linkBlockId),
      [togglePortal, rowKey],
    ),
  )
  const handleAutoLinkClick = useAutoLinkClick()
  // Combined mouseDown: auto-link Cmd-click wins first (it only fires with
  // the modifier and won't be confused with inline-link hoist). Falls
  // through to the inline-link handler otherwise.
  const handleDivMouseDown = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      handleAutoLinkClick(e)
      if (e.defaultPrevented) return
      // Virtual pills are dressed-up inline-links representing the row
      // itself (the row's content is a sole link to the link's target).
      // Clicks should position the caret around the atomic pill — same as
      // a real clone-pill — NOT navigate to the link's target. Without
      // this guard the row looks like a styled pill but clicking its text
      // silently hoists, which surprises users who don't realize the row
      // is a sole-link wrapper.
      if (isVirtualPill) return
      void handleLinkHoist(e)
    },
    [handleAutoLinkClick, handleLinkHoist, isVirtualPill],
  )

  // If this row unmounts while a portal is open under it (host scrolled
  // out, hoist changed, etc.), drop the entry so stale state doesn't
  // resurface when an unrelated row later gets the same placement id.
  //
  // The close is deferred via a microtask so React StrictMode's dev-only
  // mount → unmount → mount double-invoke doesn't tear down a real,
  // user-opened portal: the row re-adds itself to `mountedHosts` before
  // the microtask fires, and we bail. Same defer also covers any other
  // transient unmount-then-remount React reconciliation may do.
  useEffect(() => {
    const placementId = rowKey
    portalHostMountCount.set(placementId, (portalHostMountCount.get(placementId) ?? 0) + 1)
    return () => {
      const next = (portalHostMountCount.get(placementId) ?? 1) - 1
      if (next <= 0) {
        portalHostMountCount.delete(placementId)
      } else {
        portalHostMountCount.set(placementId, next)
      }
      // Defer the close so a remount in the same tick (StrictMode
      // double-invoke, or React reconciliation remount with the same
      // key) cancels it. Refcount handles the case where the same
      // placement is rendered in multiple places (e.g. an outliner
      // row + a reference-entry copy inside that block's references
      // popover) — the close only fires when the LAST copy unmounts.
      queueMicrotask(() => {
        if ((portalHostMountCount.get(placementId) ?? 0) > 0) return
        closePortal(placementId)
      })
    }
  }, [rowKey, closePortal])

  // Snapshot of block IDs to tag at menu-open time: includes every
  // placement-row in the active marquee selection, but only when the
  // right-clicked row is itself part of that selection. Property-value
  // rows are skipped (they're not taggable as blocks). Null means single
  // mode — tag only this row's block.
  const [menuMultiTagIds, setMenuMultiTagIds] = useState<string[] | null>(null)
  const handleRowContextMenu = useCallback((e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault()
    menuRowRef.current = e.currentTarget
    // A pill inside the row's own text, not the pill a clone row is drawn
    // as: that one is the block itself, and its name is the block's content.
    const pill = e.target instanceof Element ? e.target.closest<HTMLElement>('.inline-link[data-link-id]') : null
    setMenuPill(pill && !isVirtualPill && divRef.current?.contains(pill) ? pill : null)
    setMenuPos({ x: e.clientX, y: e.clientY })
    setMenuMultiTagIds(selectedTagTargets(rowKey, selectedIds))
  }, [rowKey, selectedIds, isVirtualPill, divRef])
  const closeMenu = useCallback(() => setMenuPos(null), [])
  const moveTo = useMoveTo()
  const editLinkLabel = useEditLinkLabel(divRef, item.block.id, parentBlockId)
  // `move to…` needs a placement to move: a property value has none, and
  // protected blocks stay where they are.
  const movablePlacement =
    decoration.structural && item.placement && !PROTECTED_IDS.has(item.block.id) ? item.placement : null
  const openMoveTo = movablePlacement ? () => setMoveToAnchor(menuRowRef.current) : undefined
  const canDelete = !PROTECTED_IDS.has(item.block.id)
  // The right-click menu comes from the BLOCK, through the same hook every
  // other surface uses. Deriving it per surface is what left a property
  // value cell offering three of the seven entries.
  const menuActions = useBlockMenuActions(
    item.block.id,
    item.block.kind ?? null,
    {
      protectedBlock: PROTECTED_IDS.has(item.block.id),
      onTagPage: Boolean(tagContext) && (parentKind == null || parentKind === TEMPLATE_KIND),
      onKindChanged: () => {
        ensureExpanded(rowKey)
      },
    },
  )

  // Calendar blocks get a simplified, non-editable render. The display
  // label comes from the decoration's `contentLabel` field — for day
  // blocks this is the formatted "Friday, 8 May" form, for year/month
  // it's the raw content (year string or month name).
  if (isCalendarBlock) {
    const displayLabel = decoration.contentLabel ?? item.block.content
    return (
      <>
        <BlockRowShell
          blockId={item.block.id}
          placementId={item.placement?.id}
          propertyValueId={propertyValueId}
          propertyId={propertyId}
          placementCount={item.placementCount}
          parentBlockId={parentBlockId}
          dndDisabled={!decoration.draggable}
          onRowContextMenu={handleRowContextMenu}
          layoutId={decoration.motion ? `row:${rowKey}` : undefined}
          bullet={
            <BlockBulletSmart
              blockId={item.block.id}
              ancestorIds={ancestorIds}
              hasHiddenContent={bulletHasHiddenContent}
              isClone={false}
              onHoist={onHoist}
              tinted={tags.length > 0}
              templated={!!item.block.templateTag}
              collapseKey={effectiveCollapseKey}
              passive={isInNonCollapsibleHost}
            />
          }
          content={<div className="block-editor-input calendar-label">{displayLabel}</div>}
          collapsed={collapsed}
          below={hasChildren ? children.map((child, index) => (
            <OutlineItem
              key={child.block.id}
              item={child}
              parentBlockId={item.block.id}
              parentKind={item.block.kind}
              tagContext={childTagContext}
              parentPlacementId={item.placement?.id}
              grandparentBlockId={parentBlockId}
              siblings={children}
              selfIndex={index}
              ancestorIds={[...ancestorIds, item.block.id]}
              onHoist={onHoist}
              calendarMeta={childCalendarMeta}
              parentIsCalendarBlock
              disableMorph={disableMorph}
            />
          )) : null}
        />
        {menuPos && (
          <BlockContextMenu
            x={menuPos.x}
            y={menuPos.y}
            onClose={closeMenu}
            canDelete={canDelete}
            onDelete={onDeleteRow}
            deleteLabel={rowGestures?.deleteLabel}
            {...menuActions}
            extraItems={menuExtras}
            // A calendar day is generated from the calendar, so it is the one
            // row that cannot become a search node. Stated here, by name.
            onTurnIntoSearch={undefined}
            onTurnIntoPlain={undefined}
          />
        )}
      </>
    )
  }

  // The tag input: boxed beside the tags when opened from the menu, inline
  // after the pill as `#query` when opened by typing `#` on a pill row.
  const tagInputField = (
    <span className={`block-tag-input-wrapper${tagInputInline ? ' block-tag-input-wrapper--inline' : ''}`}>
      {tagInputInline && <span className="block-tag-input-hash" aria-hidden>#</span>}
      <input
        ref={tagInputRef}
        className={`block-tag-input${tagInputInline ? ' block-tag-input--inline' : ''}`}
        value={tagInputValue}
        placeholder={
          tagInputInline
            ? ''
            : tagInputTargetIds
              ? `tag ${tagInputTargetIds.length} blocks…`
              : 'tag name…'
        }
        onChange={(e) => setTagInputValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setSelectedTagInputIndex(i => Math.min(i + 1, tagInputResults.length - 1))
            return
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault()
            setSelectedTagInputIndex(i => Math.max(i - 1, -1))
            return
          }
          if (e.key === 'Enter') {
            e.preventDefault()
            if (
              selectedTagInputIndex >= 0
              && tagInputResults[selectedTagInputIndex] !== undefined
            ) {
              applyTagInputResult(tagInputResults[selectedTagInputIndex]!)
            } else {
              createTagFromTagInput()
            }
            return
          }
          // Backspace on an empty inline query deletes the `#` it stands for.
          if (e.key === 'Escape' || (e.key === 'Backspace' && tagInputInline && tagInputValue === '')) {
            e.preventDefault()
            setTagInputOpen(false)
            setTagInputTargetIds(null)
          }
        }}
        onBlur={() => {
          // Defer so a click on an autocomplete row (which preventDefaults
          // its mousedown) can still apply the chosen tag.
          setTimeout(() => {
            setTagInputOpen(false)
            setTagInputTargetIds(null)
          }, 0)
        }}
      />
      <TagAutocomplete
        results={tagInputResults}
        selectedIndex={selectedTagInputIndex}
        query={tagInputValue}
        onSelect={applyTagInputResult}
        onCreate={createTagFromTagInput}
      />
    </span>
  )

  return (
    <>
    <BlockRowShell
      blockId={item.block.id}
      placementId={item.placement?.id}
      propertyValueId={propertyValueId}
      propertyId={propertyId}
      placementCount={item.placementCount}
      parentBlockId={parentBlockId}
      dndDisabled={!decoration.draggable}
      pillMode={isPill || isVirtualPill}
      {...((isPill && isEditingPill) || isVirtualPill
        ? {
            rowClassName: [
              isPill && isEditingPill ? 'is-pill-editing' : null,
              isVirtualPill ? 'is-virtual-pill' : null,
            ].filter(Boolean).join(' '),
          }
        : {})}
      onRowContextMenu={handleRowContextMenu}
      onRowClick={handleRowClick}
      layoutId={decoration.motion ? `row:${rowKey}` : undefined}
      bullet={
        <BlockBulletSmart
          blockId={item.block.id}
          ancestorIds={ancestorIds}
          hasHiddenContent={bulletHasHiddenContent}
          isClone={liveRenderingCount > 1 || isVirtualPill || !!asClonePill}
          onHoist={rowGestures?.onBulletHoist ?? onHoist}
          tinted={tags.length > 0}
          templated={!!item.block.templateTag}
          isSearch={isSearchKind}
          collapseKey={effectiveCollapseKey}
          passive={isInNonCollapsibleHost}
        />
      }
      content={
        <BlockTitleText morphId={decoration.motion ? rowKey : null} className="block-title-cell">
          {decoration.contentCell !== null ? (
            // A typed cell — a date picker, a number field. The hidden
            // editable beside it is load-bearing, not vestigial:
            // `useBlockEditor` owns this block's content, its autosave and
            // its blur write-back, and `divRef` is how it reaches the DOM.
            // A typed editor writes through the same service; it does not
            // get a second data path.
            <>
              {decoration.contentCell}
              <div ref={divRef} data-block-id={item.block.id} style={{ display: 'none' }} />
            </>
          ) : isPill && !isEditingPill ? (
            asClonePill ? (
              // Read-only-at-rest clone pill: single-key typing
              // (reify-on-type) and Enter-sibling/indent are
              // suppressed so the rendering can't be mutated by
              // accident. Double-click still drops into canonical
              // edit mode — same gesture as every other clone in
              // the app — so the property def's name remains
              // editable from its property-table renderings. Detach
              // removes the rendering via the host's override.
              <PillWidget
                content={liveBlockContent}
                blockId={item.block.id}
                onEditCanonical={handlePillDoubleClick}
                onDetach={onDetachOverride ?? onDeleteRow}
                onLinkMouseDown={handleLinkHoist}
              />
            ) : (
              // Keyed so React never recycles the editor div into this one.
              <div key="pill-slot" className={tagInputOpen && tagInputInline ? 'pill-with-tag-query' : 'pill-row-slot'}>
                <PillWidget
                  content={liveBlockContent}
                  blockId={item.block.id}
                  onAddText={(char, side) =>
                    char === '#' ? openTagInputOnPillTarget() : void onReifyOnTypeRow(char, side)
                  }
                  onEditCanonical={handlePillDoubleClick}
                  onDetach={onDeleteRow}
                  onEnterSibling={(side) =>
                    side === 'left' ? onEnterRow('', liveBlockContent) : onEnterRow(liveBlockContent, '')
                  }
                  onIndent={(outdent) => (outdent ? handleShiftTab() : handleTab())}
                  onMove={(direction) => (direction === 'up' ? onMoveUpRow() : onMoveDownRow())}
                  onLinkMouseDown={handleLinkHoist}
                />
                {tagInputOpen && tagInputInline && tagInputField}
              </div>
            )
          ) : (
            <div
              ref={divRef}
              data-block-id={item.block.id}
              className="block-editor-input"
              data-placeholder={isSearchKind ? UNTITLED_SEARCH_LABEL : undefined}
              contentEditable
              suppressContentEditableWarning
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="off"
              onKeyDown={pillModeActive ? handlePillKeyDown : handleKeyDownWithMention}
              onBeforeInput={handleBeforeInput}
              onInput={handleInputWithCloneWarning}
              onFocus={handleFocusWithCloneWarning}
              onBlur={handleBlur}
              onMouseDown={handleDivMouseDown}
              onDoubleClick={handlePillDoubleClick}
              onPaste={rowGestures?.onPaste ?? handlePaste}
              // Seed the editable's DOM during render so text + pills paint
              // in the first frame. useBlockEditor's mount effect skips its
              // own write when the DOM is already populated.
              dangerouslySetInnerHTML={initialEditorHtml}
            />
          )}
        </BlockTitleText>
      }
      rowExtras={
        <>
          {decoration.editors && decoration.trailingChips.length > 0 && (
            <div className="block-decoration-chips">
              {decoration.trailingChips}
            </div>
          )}
          {showCloneEditWarning && liveRenderingCount > 1 && (
            <div className="clone-edit-warning" aria-hidden>
              editing in {liveRenderingCount} places
            </div>
          )}
          {tags.length > 0 && (
            <div className="block-tags">
              {tags.map((tag) => (
                <span key={tag} className="block-tag">
                  <span className="material-symbols-rounded block-tag-icon" aria-hidden>sell</span>
                  <button
                    className="block-tag-remove material-symbols-rounded"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) => { e.stopPropagation(); removeTag(tag) }}
                    aria-label={`Remove tag ${tag}`}
                  >close</button>
                  <button
                    className="block-tag-name"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => navigateToTag(tag)}
                  >
                    {tag}
                  </button>
                </span>
              ))}
            </div>
          )}
          {tagInputOpen && !tagInputInline && tagInputField}
          {tagQuery !== null && (
            <TagAutocomplete
              results={tagResults}
              selectedIndex={selectedTagIndex}
              query={tagQuery}
              onSelect={applyTagAndAdd}
              onCreate={createTagFromQuery}
              anchorOffset={tagAnchor}
            />
          )}
          {mentionQuery !== null && (
            <MentionAutocomplete
              results={mentionResults}
              selectedIndex={selectedMentionIndex}
              query={mentionQuery}
              onSelect={insertMention}
              onCreateBlock={createAndMentionBlock}
              anchorOffset={mentionAnchor}
            />
          )}
          {selectionMention !== null && (
            <SelectionMentionAutocomplete
              label={selectionMention.label}
              searchQuery={selectionSearchQuery}
              setSearchQuery={setSelectionSearchQuery}
              results={selectionMentionResults}
              selectedIndex={selectedSelectionMentionIndex}
              setSelectedIndex={setSelectedSelectionMentionIndex}
              onSelect={onSelectSelectionMention}
              onCreate={createAndSelectionMention}
              onClose={closeSelectionMention}
            />
          )}
          {liveReferenceCount > 1 && item.placement && (
            <BlockReferenceBadge
              placementId={item.placement.id}
              referenceCount={liveReferenceCount}
            />
          )}
          {nameTaken && (
            // The name is kept in the editor, unsaved, so the user can
            // change it; this says why it did not stick.
            <span className="chip chip--warning" role="status">name taken</span>
          )}
          {parentKind === FIELDS_KIND && tagContext && role.role === 'property-definition' && (
            // A binding inside a tag's `Fields` container carries the one
            // thing the definition itself cannot: whether this tag requires
            // it. A word, in the row, never a glyph on the right.
            <BindingRequiredWord tag={tagContext} propertyId={item.block.id} />
          )}
          {typeof rowExtrasAppend === 'function' ? rowExtrasAppend(rowContextRef.current) : rowExtrasAppend}
          {fieldPickerEnabled && fieldPicker.isOpen(rowContextRef.current) && (
            <FieldCandidateAutocomplete
              entries={fieldPicker.entries}
              query={fieldPicker.query}
              selected={(() => {
                const entry = fieldPicker.selectable[fieldPicker.selectedIndex]
                return entry === undefined ? null : entryKey(entry)
              })()}
              tag={tagContext ?? ''}
              onPick={fieldPicker.pick}
            />
          )}
        </>
      }
      // Portal view (or any caller appending an extra slot) forces the row
      // to render its `below` slot even when there's nothing else under it
      // (no children, no properties). Without this, a portal opened on a
      // leaf row would be invisible — the shell hides `below` while
      // collapsed, and leaf rows default to collapsed.
      collapsed={(portalLinkId !== null || referencesOpen || belowSlotAppend != null) ? false : collapsed}
      // Async-resizing inner content: portal panels load their target
      // async, the references panel's useBlockReferences fetches async.
      // Skipping the height entrance animation prevents the
      // animation-locks-at-loading-height stagger we hit before.
      asyncBelow={portalLinkId !== null || referencesOpen}
      below={(portalLinkId !== null || referencesOpen || hasProperties || hasChildren || isSearchKind || hasSettingsRows || belowSlotAppend != null) ? (
        <>
          {hasSettingsRows && !collapsed && (
            <PropertySettingsRows propertyId={item.block.id} />
          )}
          {isSearchKind && (
            <SearchSetupPanel
              blockId={item.block.id}
              placementId={item.placement?.id}
            />
          )}
          {portalLinkId !== null && (
            <PortalView
              hostPlacementId={rowKey}
              linkId={portalLinkId}
              hostAncestorIds={[...ancestorIds, item.block.id]}
              onHoist={onHoist}
              onClose={() => closePortal(rowKey)}
            />
          )}
          {hasProperties && !collapsed && (
            <BlockPropertiesSection
              blockId={item.block.id}
              placementId={item.placement?.id}
              onHoist={onHoist}
              ancestorIds={[...ancestorIds, item.block.id]}
            />
          )}
          {referencesOpen && (
            <ReferencesSection
              blockId={item.block.id}
              currentParentId={parentBlockId || null}
              onHoist={onHoist}
              onNavigateAbsolute={(targetId, fullPath) => navigateToBlock(targetId, fullPath)}
            />
          )}
          {hasChildren && !collapsed && children.map((child, index) => {
            // Cycle guard: a block already up the ancestor chain would
            // otherwise recurse forever. Render it with a per-occurrence
            // collapse key (cycle:…) that defaults to collapsed. The user
            // can click to drill in, one level at a time.
            const isCycle =
              child.block.id === item.block.id ||
              ancestorIds.includes(child.block.id)
            const childCollapseKey = isCycle ? `cycle:${child.placement.id}` : undefined
            // Children of a search node share placement.ids with the same
            // blocks rendered elsewhere in the tree. Disable the morph for
            // the result rows so motion doesn't bridge them with their
            // canonical-position renderings (which would visually teleport
            // those rows into the search node when it expands).
            const childDisableMorph = disableMorph || isSearchKind
            return (
              <OutlineItem
                key={child.block.id}
                item={child}
                parentBlockId={item.block.id}
                parentKind={item.block.kind}
                tagContext={childTagContext}
                parentPlacementId={item.placement?.id}
                grandparentBlockId={parentBlockId}
                siblings={children}
                selfIndex={index}
                ancestorIds={[...ancestorIds, item.block.id]}
                onHoist={onHoist}
                calendarMeta={childCalendarMeta}
                collapseKey={childCollapseKey}
                disableMorph={childDisableMorph}
              />
            )
          })}
          {belowSlotAppend}
        </>
      ) : null}
    />
    {pendingTagDelete && (
      <ConfirmDialog
        title={`Delete #${pendingTagDelete.tag}?`}
        body={<TagDeleteWarning tag={pendingTagDelete.tag} usage={pendingTagDelete.usage} />}
        confirmLabel="Delete tag"
        destructive
        onCancel={() => setPendingTagDelete(null)}
        onConfirm={() => {
          const tag = pendingTagDelete.tag
          setPendingTagDelete(null)
          void recordDeleteTag(tag).then(() => bump())
        }}
      />
    )}
    {menuPos && (
      <BlockContextMenu
        x={menuPos.x}
        y={menuPos.y}
        onClose={closeMenu}
        onAddTag={() => {
          setTagInputInline(false)
          setTagInputOpen(true)
          setTagInputValue('')
          setTagInputTargetIds(menuMultiTagIds)
        }}
        addTagMultiCount={menuMultiTagIds?.length}
        canDelete={canDelete}
        onDelete={onDeleteRow}
        deleteLabel={rowGestures?.deleteLabel}
        {...menuActions}
        extraItems={menuExtras}
        // A search node materialises its results as real children when it
        // turns back into a plain block, which is this surface's own
        // business — so it overrides that one entry and takes the rest.
        onTurnIntoPlain={isSearchKind ? () => { void materializeSearchAsPlain() } : undefined}
        onMoveTo={openMoveTo}
        onEditLinkLabel={menuPill ? () => setLabelPill(menuPill) : undefined}
      />
    )}
    {labelPill && (
      <LinkLabelEditor
        pill={labelPill}
        onSave={(label) => { void editLinkLabel(labelPill, label) }}
        onClose={() => setLabelPill(null)}
      />
    )}
    {moveToAnchor && movablePlacement && (
      <MoveToPicker
        anchorEl={moveToAnchor}
        blockId={item.block.id}
        parentId={movablePlacement.parentId}
        onClose={() => setMoveToAnchor(null)}
        onMove={(destinationId) => {
          moveTo(movablePlacement, destinationId).catch((err: unknown) => {
            // The main process refuses a destination inside the block
            // itself, reachable through a clone the picker's ancestor
            // check can't see. Nothing moved.
            console.error('move to… refused', err)
          })
        }}
      />
    )}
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
  const { blockCount, searchNodeCount } = usage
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
    </>
  )
}

/**
 * Resolve with the editor that takes focus once a reify has swapped this row's
 * block, or null if none does in time. It must not be `fromBlockId`'s own
 * editor: while the swap settles, the row can briefly render the original
 * block as plain text, and typing there would rename it everywhere it shows.
 */
function editorFocusedAway(fromBlockId: string, timeoutMs = 1000): Promise<HTMLElement | null> {
  const deadline = performance.now() + timeoutMs
  return new Promise((resolve) => {
    const check = () => {
      const el = document.activeElement
      if (
        el instanceof HTMLElement &&
        el.isContentEditable &&
        el.dataset.blockId !== undefined &&
        el.dataset.blockId !== fromBlockId
      ) {
        resolve(el)
      } else if (performance.now() > deadline) {
        resolve(null)
      } else {
        requestAnimationFrame(check)
      }
    }
    check()
  })
}
