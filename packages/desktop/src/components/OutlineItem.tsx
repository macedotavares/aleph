import { useCallback, useEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import { ANCHOR_BLOCK_IDS, LIBRARY_BLOCK_ID, DAYS_BLOCK_ID, ROOT_BLOCK_ID, generateKeyBetween } from '@aleph/shared'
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
import { useBlockProperties } from '../hooks/useBlockProperties.js'
import { useTags } from '../hooks/useTags.js'
import { useSearchBlocks } from '../hooks/useSearchBlocks.js'
import { useSearchTags } from '../hooks/useSearchTags.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { useBlockCollapse } from '../hooks/useBlockCollapse.js'
import { useCollapseContext } from '../contexts/CollapseContext.js'
import { useLinkClickHoist } from '../hooks/useLinkClickHoist.js'
import { useAutoLinkClick } from '../hooks/useAutoLinkClick.js'
import { usePortalContext } from '../contexts/PortalContext.js'
import { useExpansionDepth, MAX_EXPANSION_DEPTH } from '../contexts/ExpansionDepthContext.js'
import { useReferencesContext } from '../contexts/ReferencesContext.js'
import { ReferencesSection } from './ReferencesSection.js'
import { useBlockDecoration } from '../hooks/useBlockDecoration.js'
import { INFORMATIONAL_OVERRIDE } from '../lib/decoration.js'
import { PortalView } from './PortalView.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { localDataService } from '../services/local-data-service.js'
import { historyStore, recordMovePlacement, recordRemovePlacement, recordDeletePlacementOrTrash, recordConvertToClone, recordReifyPlacementToWrapper, flushTextEdit, snapshotActiveTextEdit, pushSnapshot } from '../services/history/index.js'
import { setCursorAt, setCursorAtEnd, serializeEditorDOM, setEditorContent, renderEditorHtml } from '../lib/editor-dom.js'
import { contentToPlainText, parseSoleLink } from '../lib/render-links.js'
import { useAutoRenamePills } from '../hooks/useAutoRenamePills.js'
import { MentionAutocomplete, SelectionMentionAutocomplete, TagAutocomplete } from './AutocompletePopups.js'
import { BlockBulletSmart } from './BlockBulletSmart.js'
import { BlockRowShell } from './BlockRowShell.js'
import { BlockTitleText } from './BlockTitleText.js'
import { BlockReferenceBadge } from './BlockReferenceBadge.js'
import { BlockContextMenu } from './BlockContextMenu.js'
import { useIsPinned } from '../hooks/usePinnedBlocks.js'
import { useSelectionContext } from '../contexts/SelectionContext.js'

const PROTECTED_IDS = new Set([ROOT_BLOCK_ID, LIBRARY_BLOCK_ID, DAYS_BLOCK_ID])

// Refcount of OutlineItem mounts per placement.id. Used by the
// portal-cleanup effect below to distinguish a real unmount of the
// last copy (where we want to close the portal under this host) from
// a transient unmount that React's StrictMode dev double-invoke
// reverses, AND from an "informational" copy unmounting (e.g. the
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
  item: BlockWithPlacement
  parentBlockId: string
  // Parent's placement id — used to collapse a sole-link wrapper parent back
  // into a placement of its canonical when this child's removal leaves the
  // parent empty. Null at hoist roots and for OutlineItem renderings whose
  // parent is a non-collapsible host (search results, references panel, etc.)
  parentPlacementId?: string | null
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
  rowExtrasAppend?: ReactNode | undefined
  // Informational rendering — the row appears as an entry inside another
  // panel (references list, search results in a panel, etc.) rather than
  // as a first-class outliner placement. Suppresses portal + references
  // inline expansion so a placement that's already hosting one of those
  // doesn't duplicate (or recursively render) the panel inside its own
  // listing copy.
  informational?: boolean | undefined
  // Decoration overrides — applied on top of the per-role default
  // computed by `useBlockDecoration`. Phase A: type only, no consumer
  // reads it yet. Phase B: OutlineItem internally translates legacy
  // props (`informational`, `disableMorph`, `calendarMeta`-derived
  // contentLabel) into this shape and merges callers' explicit
  // overrides last.
  decorationOverrides?: Partial<import('../lib/decoration.js').Decoration> | undefined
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
  informational,
  decorationOverrides,
}: OutlineItemProps) {
  // Collapse state is keyed per placement, not per block — clones each keep
  // their own expanded/collapsed state so toggling one occurrence doesn't
  // ripple to the others. Cycle renderings override with a `cycle:…` key
  // (defaults to collapsed) to bound recursion; explicit overrides win.
  const effectiveCollapseKey = collapseKey ?? item.placement.id
  const { collapsed } = useBlockCollapse(effectiveCollapseKey)
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null)
  const [tagInputOpen, setTagInputOpen] = useState(false)
  const [tagInputValue, setTagInputValue] = useState('')
  // When the user opens the context menu on a row that is part of an active
  // marquee selection of >1 placement rows, capture those block IDs at
  // menu-open time so the "Add tag to N blocks" submit applies to the
  // selection even if it shifts before they hit Enter.
  const [tagInputTargetIds, setTagInputTargetIds] = useState<string[] | null>(null)
  const { selectedIds } = useSelectionContext()
  const tagInputRef = useRef<HTMLInputElement>(null)
  // divRef is created here so merge handlers can reference it before useBlockEditor is called.
  const divRef = useRef<HTMLDivElement>(null)
  // Initial isPill check for seed computation. The actual `isPill` used by
  // the rest of the component is recomputed below (with the same formula)
  // and stays reactive to placementCount changes; this captures the
  // mount-time value so the initial DOM seed picks the right shape.
  const initialIsPill =
    (item.placementCount + (item.propValueRefCount ?? 0)) > 1 && !informational
  // Seed the contentEditable's HTML once on mount. The object identity must
  // stay stable across renders or React will re-apply dangerouslySetInnerHTML
  // every time content bumps back via autosave — that wipes the live DOM
  // mid-typing and resets the caret to the start.
  //
  // Pill rows wrap the canonical content in a `.clone-pill` atomic span.
  // The span is `contenteditable=false`, so the caret can never enter it.
  // Zero-width text nodes flank the pill on BOTH sides so the caret can
  // anchor on editable text immediately before or after the atomic span.
  // Without the leading ZWSP, WebKit renders the "caret-left" cursor at
  // the pill's first content character (visually inside the outline);
  // the leading ZWSP gives it a real text-node anchor to land on.
  // serializeEditorDOM strips ZWSPs, so canonical content stays clean.
  const [initialEditorHtml] = useState(() => ({
    __html: initialIsPill
      ? `​<span class="clone-pill" contenteditable="false">${renderEditorHtml(item.block.content)}</span>​`
      : renderEditorHtml(item.block.content),
  }))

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
  const portalLinkId = expansionAllowed ? portalLinkIdFor(item.placement.id) : null
  const references = useReferencesContext()
  // References: ALLOWED in informational rows. The badge on a
  // references-panel entry should expand that entry's own references
  // panel inline — same gesture, same outcome, regardless of whether
  // the row sits in the main outliner or in another panel. Each click
  // is explicit; users opening a deep chain of nested panels is a
  // bounded interaction, not a render loop.
  const referencesOpen = expansionAllowed && references.isOpen(item.placement.id)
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
  const hasProperties = !isSearchKind && properties.filter(p => p.source === 'tag' || p.values.length > 0).length > 0
  // Search nodes always reveal a setup panel under the row, so the bullet's
  // expand/collapse glyph should appear even when the result list is empty.
  const hasHiddenContent = hasChildren || hasProperties || isSearchKind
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
        await recordConvertToClone(item.placement.id, item.block.id, soleLink.id, libPosition)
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
    item.placement.id,
    parentBlockId,
    isSearchKind,
    bump,
  ])

  // Decoration — single source of truth for what affordances this row
  // exposes. Computed from the block's role + caller overrides. The
  // legacy props (`informational`, `disableMorph`, `decorationOverrides`)
  // are merged here; downstream rendering reads from `decoration`
  // rather than the legacy props directly.
  const { role, decoration: roleDecoration } = useBlockDecoration({
    block: item.block,
    placement: item.placement,
    ancestorIds,
    calendarContext: calendarMeta
      ? { year: calendarMeta.year, monthName: calendarMeta.monthName }
      : undefined,
  })
  const decoration = (() => {
    let d = roleDecoration
    if (informational) d = { ...d, ...INFORMATIONAL_OVERRIDE }
    if (disableMorph) d = { ...d, motion: false }
    if (decorationOverrides) d = { ...d, ...decorationOverrides }
    return d
  })()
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

  // A1 + normal Enter: create sibling above (cursor at start) or split block.
  const handleEnter = useCallback(
    async (head: string, tail: string) => {
      if (isProcessing.current) return
      isProcessing.current = true
      try {
        await historyStore.batch('enter-split', async () => {
          // A1: cursor was at position 0 — create empty sibling above; cursor stays here.
          if (head === '') {
            const prevSibling = siblings[selfIndex - 1]
            await localDataService.createBlock(
              '',
              null,
              parentBlockId,
              generateKeyBetween(prevSibling?.placement.position ?? null, item.placement.position),
            )
            bump([`children:${parentBlockId}`])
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
                item.placement.position,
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
      item.placement.position,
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
          let lowerBound: string = item.placement.position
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
      item.placement.position,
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
        if (item.placementCount > 1 && item.placement.isReference) {
          const libPosition = generateKeyBetween(null, null)
          parent = await recordReifyPlacementToWrapper(
            item.placement.id,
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
        ensureExpanded(parent.placement.id)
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
      // (other clone placements, descendant subtrees).
      if (item.placementCount === 1 && !hasChildren) {
        await historyStore.batch('backspace-trash', async () => {
          await recordDeletePlacementOrTrash(
            item.placement.id,
            item.block.id,
            parentBlockId,
            item.placement.position,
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
  }, [item.block.id, item.placementCount, parentBlockId, parentPlacementId, grandparentBlockId, ctx, bump, isSearchKind, hasChildren, materializeSearchAsPlain])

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
    if (isProcessing.current) return
    // Listing surfaces (schema panels, references entries) are not tree
    // positions — Tab on a property-def row would move the placement
    // under the previous sibling, removing it from the listing source
    // (PROPERTIES_BLOCK_ID's children) and making the row vanish. Skip
    // the structural op entirely; the editor still gets the focus
    // event, which is the only thing the user sees.
    if (informational) return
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
          item.placement.id,
          parentBlockId,
          item.placement.position,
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
  }, [item.placement.id, item.placement.position, item.block.id, siblings, selfIndex, parentBlockId, ctx, bump, ensureExpanded, setChildrenOverride, informational])

  const handleShiftTab = useCallback(async () => {
    if (isProcessing.current) return
    if (informational) return // listing rows aren't tree positions — see handleTab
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
          item.placement.id,
          parentBlockId,
          item.placement.position,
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
  }, [item.placement.id, item.placement.position, item.block.id, grandparentBlockId, parentBlockId, parentPlacementId, parentIsCalendarBlock, ctx, bump, setChildrenOverride, informational])

  // Keep the ref in sync so handleEnterEmpty always calls the latest handleShiftTab.
  shiftTabRef.current = handleShiftTab

  // A4: Cmd/Ctrl+↑ — swap with previous sibling. No-op at first sibling
  // — the block stays at its nesting level (Workflowy semantics).
  const handleMoveUp = useCallback(async () => {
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
        item.placement.id,
        parentBlockId,
        item.placement.position,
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
  }, [selfIndex, siblings, item.placement.id, item.placement.position, item.block.id, parentBlockId, ctx, bump])

  // A4: Cmd/Ctrl+↓ — swap with next sibling. No-op at last sibling.
  const handleMoveDown = useCallback(async () => {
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
        item.placement.id,
        parentBlockId,
        item.placement.position,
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
  }, [selfIndex, siblings, item.placement.id, item.placement.position, item.block.id, parentBlockId, ctx, bump])

  const handleDeleteBlock = useCallback(async () => {
    if (PROTECTED_IDS.has(item.block.id)) return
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
            item.placement.id,
            item.block.id,
            parentBlockId,
            item.placement.position,
          )
        } else {
          // Last placement: trash only when nothing else references the
          // block (other placements, property values, mentions). Otherwise
          // detach the placement and let the block live as a private orphan.
          await recordDeletePlacementOrTrash(
            item.placement.id,
            item.block.id,
            parentBlockId,
            item.placement.position,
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
  }, [item.block.id, item.placement.id, item.placement.position, item.placementCount, parentBlockId, parentPlacementId, grandparentBlockId, ctx, bump, tags])

  const {
    handleKeyDown,
    handleInput,
    handleFocus,
    handleEditorBlur,
    handlePaste,
    mentionQuery,
    insertMention,
    tagQuery,
    applyTag,
    selectionMention,
    insertSelectionMention,
    closeSelectionMention,
  } = useBlockEditor({
    blockId: item.block.id,
    parentBlockId,
    initialContent: item.block.content,
    divRef,
    onEnter: handleEnter,
    onEnterEmpty: handleEnterEmpty,
    onShiftEnter: handleShiftEnter,
    onBackspaceEmpty: handleBackspaceEmpty,
    onMergeWithPrev: handleMergeWithPrev,
    onMergeWithNext: handleMergeWithNext,
    onTab: handleTab,
    onShiftTab: handleShiftTab,
    onMoveUp: handleMoveUp,
    onMoveDown: handleMoveDown,
    onMultiLinePaste: handleMultiLinePaste,
    onSearchPrefix: !PROTECTED_IDS.has(item.block.id) && !isSearchKind
      ? async () => {
          await historyStore.batch('search-prefix', async () => {
            await localDataService.setBlockKind(item.block.id, 'search')
            await localDataService.setSearchQuery(item.block.id, { filter: null })
            // Default placeholder title; the user can rename it later. We seed
            // both the DB and the live editor DOM because useBlockEditor only
            // initializes content on mount and the row is mid-edit when this
            // fires (the `?` was just stripped from the contentEditable).
            const defaultName = '(Untitled Search)'
            await localDataService.updateBlock(item.block.id, defaultName, null)
            if (divRef.current) setEditorContent(divRef.current, defaultName)
          }, item.block.id)
          // Force the row open so the SearchSetupPanel below it actually
          // renders without a click — pairs with the `searchpanel:` key
          // prefix that opens the panel itself by default.
          ensureExpanded(item.placement.id)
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
    onDeleteInstance: handleDeleteBlock,
  })

  useAutoRenamePills(divRef, item.block.id, parentBlockId)

  // "Editing in N places" hint shown briefly when the user starts typing in
  // a clone. Armed on focus, fires once on the first input event of that
  // editing session, and self-clears after a short window.
  const [showCloneEditWarning, setShowCloneEditWarning] = useState(false)
  const cloneWarningTimerRef = useRef<number | null>(null)
  const cloneWarningArmedRef = useRef(false)
  useEffect(() => () => {
    if (cloneWarningTimerRef.current !== null) {
      window.clearTimeout(cloneWarningTimerRef.current)
    }
  }, [])

  const handleFocusWithCloneWarning = useCallback(() => {
    cloneWarningArmedRef.current = item.placementCount > 1
    handleFocus()
  }, [handleFocus, item.placementCount])

  const handleInputWithCloneWarning = useCallback(() => {
    if (cloneWarningArmedRef.current && item.placementCount > 1) {
      cloneWarningArmedRef.current = false
      setShowCloneEditWarning(true)
      if (cloneWarningTimerRef.current !== null) {
        window.clearTimeout(cloneWarningTimerRef.current)
      }
      cloneWarningTimerRef.current = window.setTimeout(() => {
        setShowCloneEditWarning(false)
        cloneWarningTimerRef.current = null
      }, 2500)
    }
    handleInput()
  }, [handleInput, item.placementCount])

  const mentionResults = useSearchBlocks(mentionQuery)
  const [selectedMentionIndex, setSelectedMentionIndex] = useState(0)
  useEffect(() => { setSelectedMentionIndex(mentionResults.length > 0 ? 0 : -1) }, [mentionResults])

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

  const { tags: tagResults } = useSearchTags(tagQuery)
  const [selectedTagIndex, setSelectedTagIndex] = useState(-1)
  useEffect(() => { setSelectedTagIndex(tagResults.length > 0 ? 0 : -1) }, [tagResults])

  // Menu-triggered tag input has its own parallel autocomplete state — the
  // editor's `#`-driven autocomplete keys off `tagQuery`, but this input is
  // a separate widget that needs its own results + selection bookkeeping.
  const { tags: tagInputResults } = useSearchTags(tagInputOpen ? tagInputValue : null)
  const [selectedTagInputIndex, setSelectedTagInputIndex] = useState(-1)
  useEffect(() => {
    setSelectedTagInputIndex(tagInputResults.length > 0 ? 0 : -1)
  }, [tagInputResults])

  const sanitizeTagQuery = (q: string) =>
    q.trim().toLowerCase().replace(/[^\p{L}\p{N}_-]/gu, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')

  const applyTagInputResult = useCallback((tag: string) => {
    const targets = tagInputTargetIds
    if (targets && targets.length > 1) {
      void historyStore
        .batch('multi-add-tag', async () => {
          for (const id of targets) {
            await localDataService.addTag(id, tag)
          }
        }, targets[0] ?? null)
        .then(() => {
          for (const id of targets) {
            bump([`tags:${id}`, `properties:${id}`])
          }
        })
    } else {
      void addTag(tag)
    }
    setTagInputValue('')
    setTagInputOpen(false)
    setTagInputTargetIds(null)
  }, [addTag, tagInputTargetIds, bump])

  const createTagFromTagInput = useCallback(() => {
    const tag = sanitizeTagQuery(tagInputValue)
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
    const tag = sanitizeTagQuery(tagQuery)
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

  const handleKeyDownWithMention = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (tagQuery !== null) {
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
        if (e.key === 'Enter') {
          e.preventDefault()
          if (selectedTagIndex === -1 || tagResults.length === 0) {
            createTagFromQuery()
          } else {
            const tag = tagResults[selectedTagIndex]
            if (tag) void applyTagAndAdd(tag)
          }
          return
        }
        // Let Escape bubble to handleKeyDown which calls closeTag.
      }
      if (mentionQuery !== null) {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
          e.preventDefault()
          createAndMentionBlock()
          return
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          setSelectedMentionIndex(i => Math.min(i + 1, mentionResults.length - 1))
          return
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          setSelectedMentionIndex(i => Math.max(i - 1, -1))
          return
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          if (selectedMentionIndex === -1) {
            createAndMentionBlock()
          } else {
            const r = mentionResults[selectedMentionIndex]
            if (r) insertMention(r.block.id, r.block.content || r.block.id.slice(0, 8))
          }
          return
        }
      }
      handleKeyDown(e)
    },
    [tagQuery, tagResults, selectedTagIndex, applyTagAndAdd, createTagFromQuery, mentionQuery, mentionResults, selectedMentionIndex, handleKeyDown, insertMention, createAndMentionBlock],
  )

  // Empty block auto-trash on blur. Inline-link pills are already in the DOM
  // (useBlockEditor mounted them and they survive focus/blur), so there's no
  // re-rendering to do here.
  // Pill mode: blocks with multiple renderings (other placements or
  // property-value refs) render their content as a non-editable pill
  // instead of an editable text field. Edits to a clone's content
  // propagate to every rendering, so we require an explicit double-click
  // gesture to enter edit mode. Informational rows already render in a
  // decoration-cleared mode (e.g. references panel) — no extra chrome.
  const totalRenderingCount = item.placementCount + (item.propValueRefCount ?? 0)
  const isPill = totalRenderingCount > 1 && !informational
  const [isEditingPill, setIsEditingPill] = useState(false)
  // The clone-pill behaves as a single atomic object the caret can step
  // PAST, never INTO. Selection is the intermediate state between
  // "caret-left-of-pill" and "caret-right-of-pill" reached via arrow
  // keys (or by pressing Backspace/Delete adjacent to the pill, which
  // are treated as arrow movements on first press). Second press of
  // Backspace/Delete on a selected pill detaches the placement.
  const [isPillSelected, setIsPillSelected] = useState(false)
  const pillModeActive = isPill && !isEditingPill
  // When a clone's renderingCount drops back to 1 (the other placement
  // was removed elsewhere), exit any open edit-mode silently.
  useEffect(() => {
    if (!isPill && isEditingPill) setIsEditingPill(false)
    if (!isPill || isEditingPill) setIsPillSelected(false)
  }, [isPill, isEditingPill])

  // Mirror isPillSelected onto the DOM as a data attribute so CSS can
  // light up the selected state. Effect runs whenever isPillSelected
  // changes or the pill span swap (re-seed) happens.
  useEffect(() => {
    const pill = divRef.current?.querySelector('.clone-pill') as HTMLSpanElement | null
    if (!pill) return
    if (isPillSelected) pill.dataset.selected = 'true'
    else delete pill.dataset.selected
  }, [isPillSelected, isPill, isEditingPill, item.block.content])
  // After the user double-clicks a pill, React swaps contentEditable=true
  // on next render — refocus so the editor receives subsequent keystrokes.
  useEffect(() => {
    if (isEditingPill && divRef.current) divRef.current.focus()
  }, [isEditingPill, divRef])

  // Re-seed the editor's DOM on pill-state transitions post-mount. Initial
  // mount is handled by dangerouslySetInnerHTML (initialEditorHtml above);
  // this effect catches later transitions:
  //   - clone demoted to singleton (renderingCount drops to 1) → unwrap.
  //   - singleton promoted to clone → wrap.
  //   - edit mode entered (double-click on pill) → unwrap so the canonical
  //     content is freely editable.
  //   - edit mode exited (blur) → wrap again.
  // Skip the initial render (the seed already populated the DOM) via a ref.
  // Deliberately excludes `item.block.content` from deps: in edit mode the
  // canonical content updates as the user types, and re-seeding mid-typing
  // would wipe their in-progress edits. The clone-pill content sync
  // effect below handles canonical-changed-elsewhere updates in pill
  // non-edit mode.
  const isFirstSeedRender = useRef(true)
  useEffect(() => {
    if (isFirstSeedRender.current) {
      isFirstSeedRender.current = false
      return
    }
    const el = divRef.current
    if (!el) return
    if (isPill && !isEditingPill) {
      el.innerHTML = `​<span class="clone-pill" contenteditable="false">${renderEditorHtml(item.block.content)}</span>​`
    } else {
      setEditorContent(el, item.block.content)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPill, isEditingPill])

  // When the canonical's content changes elsewhere (auto-rename from
  // another clone, user edited the canonical in its hoisted view, …),
  // the clone-pill's inner HTML needs to refresh so this row reflects
  // the new label. Skip in edit mode — typing in this row mutates
  // block.content via the autosave path, and re-seeding mid-edit would
  // wipe the user's in-progress edits.
  useEffect(() => {
    if (!isPill) return
    if (isEditingPill) return
    const pillSpan = divRef.current?.querySelector('.clone-pill') as HTMLSpanElement | null
    if (!pillSpan) return
    const desired = renderEditorHtml(item.block.content)
    if (pillSpan.innerHTML !== desired) pillSpan.innerHTML = desired
  }, [item.block.content, isPill, isEditingPill])

  const handlePillDoubleClick = useCallback(() => {
    if (!isPill) return
    setIsEditingPill(true)
  }, [isPill])

  // Click on the empty space of a pill row (outside the pill content,
  // bullet, and rowExtras) → focus the pill's editor cell AND park the
  // caret at the end of its content so the user sees a real caret. The
  // editor is contentEditable=true even in pill mode (input is
  // intercepted in JS), so focusing it shows a caret immediately.
  // Reify is deferred until the user actually types (handlePillKeyDown).
  const handleRowClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!isPill || isEditingPill) return
      if (informational) return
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
    [isPill, isEditingPill, informational],
  )

  // Pill keydown handler. The clone-pill is an atomic unit the caret
  // can step around but never into. Five intercepts in order:
  //
  // 1. Pill SELECTED + Backspace/Delete → detach (second-press delete).
  // 2. Pill SELECTED + Arrow Left/Right/Escape → un-select, caret to
  //    the corresponding side.
  // 3. Cmd/Ctrl + Backspace/Delete → detach immediately (no two-step).
  // 4. Plain Backspace at right of pill OR plain Delete at left of pill
  //    OR Arrow Right at left of pill OR Arrow Left at right of pill →
  //    select the pill (first-press select).
  // 5. Printable character → reify + insert (existing behavior). If
  //    the pill was selected, un-select first so subsequent typing
  //    behaves like normal post-pill typing.
  //
  // Helpers for caret-position checks below.
  const handlePillKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const el = divRef.current
      if (!el) return
      const pill = el.querySelector('.clone-pill')
      const caretIsAtPillLeft = (): boolean => {
        if (!pill) return false
        const sel = window.getSelection()
        if (!sel || sel.rangeCount === 0) return false
        const range = sel.getRangeAt(0)
        if (!range.collapsed) return false
        const pillRange = document.createRange()
        pillRange.selectNode(pill)
        // cursor is left of pill iff its start position is ≤ pill's start.
        return range.compareBoundaryPoints(Range.START_TO_START, pillRange) <= 0
      }
      const setCaretAtPillSide = (side: 'left' | 'right'): void => {
        if (!pill) return
        const sel = window.getSelection()
        if (!sel) return
        const range = document.createRange()
        if (side === 'left') range.setStartBefore(pill)
        else range.setStartAfter(pill)
        range.collapse(true)
        sel.removeAllRanges()
        sel.addRange(range)
      }

      // 1 + 2: pill currently selected.
      if (isPillSelected) {
        if (e.key === 'Backspace' || e.key === 'Delete') {
          e.preventDefault()
          void handleDeleteBlock()
          return
        }
        if (e.key === 'ArrowRight' || e.key === 'Escape') {
          e.preventDefault()
          setIsPillSelected(false)
          setCaretAtPillSide('right')
          return
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault()
          setIsPillSelected(false)
          setCaretAtPillSide('left')
          return
        }
        // Any other key (including printable): un-select and fall through.
        setIsPillSelected(false)
      }

      // 3: Cmd/Ctrl + Backspace/Delete → immediate detach.
      if ((e.key === 'Backspace' || e.key === 'Delete') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        void handleDeleteBlock()
        return
      }

      // 4: arrow / backspace / delete adjacent to pill → select.
      if (e.key === 'Backspace' && !caretIsAtPillLeft()) {
        e.preventDefault()
        setIsPillSelected(true)
        return
      }
      if (e.key === 'Delete' && caretIsAtPillLeft()) {
        e.preventDefault()
        setIsPillSelected(true)
        return
      }
      if (e.key === 'ArrowRight' && caretIsAtPillLeft()) {
        e.preventDefault()
        setIsPillSelected(true)
        return
      }
      if (e.key === 'ArrowLeft' && !caretIsAtPillLeft()) {
        // Plain ArrowLeft at right of pill: select. (Not at left of pill —
        // that would move to prev row, handled below.)
        e.preventDefault()
        setIsPillSelected(true)
        return
      }

      // Enter on a pill row must NOT split the canonical content
      // (which would propagate to every other rendering of the block).
      // Route through OutlineItem's handleEnter directly with safe
      // head/tail values so it creates a sibling instead. The cursor's
      // side determines whether the sibling lands above or below.
      if (
        e.key === 'Enter' &&
        !e.shiftKey &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        e.preventDefault()
        if (caretIsAtPillLeft()) {
          // Empty sibling above; cursor stays on the pill row.
          void handleEnter('', item.block.content)
        } else {
          // Empty sibling below; focus moves to it.
          void handleEnter(item.block.content, '')
        }
        return
      }

      if (e.key.length !== 1) {
        // Non-printable key we didn't intercept — delegate to the main
        // editor keydown handler so Tab/Arrow up-down/Cmd-arrow/etc.
        // still work. Without this, the browser's native handling kicks
        // in for unhandled keys (Enter inserts a <br>, Tab inserts a
        // tab character, …) and corrupts the pill row's DOM.
        handleKeyDownWithMention(e)
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey) {
        // Printable char with modifier — also delegate (e.g. Cmd+B).
        handleKeyDownWithMention(e)
        return
      }
      // 5: Printable character → reify + inject. Insert BEFORE the
      // pill when the caret was at the left side, AFTER otherwise.
      // The caret-position check has to run before we go async; the
      // async tail uses the captured value.
      const insertBeforePill = caretIsAtPillLeft()
      e.preventDefault()
      const char = e.key
      void (async () => {
        await historyStore.batch('reify-on-type', async () => {
          const libPosition = generateKeyBetween(null, null)
          const wrapper = await recordReifyPlacementToWrapper(
            item.placement.id,
            item.block.id,
            libPosition,
          )
          // Write the wrapper's canonical content with the typed char
          // in its correct position BEFORE the bump so the new row
          // mounts with the character already there. Two reasons we
          // don't try to execCommand into the post-mount editor:
          //   (a) the timing is brittle — the editor's seed effect
          //       runs after React's commit, but execCommand wants
          //       focus + a valid selection, which may not yet exist.
          //   (b) without the character, the wrapper's content is
          //       just `[[id:UUID][label]]` (a sole link), and
          //       handleBlur's auto-convert-to-clone would collapse
          //       the wrapper back into a placement of the original
          //       block on the very next blur.
          // localDataService (recorded) so the typed-char write enters
          // the same history batch as the reify — single undo step
          // for the whole "I typed a character on a clone" gesture.
          const wrapperContent = insertBeforePill
            ? char + wrapper.block.content
            : wrapper.block.content + char
          await localDataService.updateBlock(wrapper.block.id, wrapperContent, null)
          bump([`children:${parentBlockId}`, `block:${wrapper.block.id}`])
          ctx.requestFocus(wrapper.block.id)
          // ctx.requestFocus places the caret at the END of the new
          // editor by default. That's what we want for the append
          // case (caret already after the typed char). For the prepend
          // case, the typed char is at offset 0 of the visible content
          // — we want the caret right after it, before the pill. Wait
          // for the new row to mount + registerBlock's setTimeout(0)
          // to fire its focusFn (places caret at end), then override
          // with setCursorAt(1). Two rafs ensures we're past React's
          // commit and the registerBlock-driven focus, regardless of
          // microtask ordering.
          if (insertBeforePill) {
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                const newEl = document.querySelector<HTMLDivElement>(
                  `[data-block-id="${wrapper.block.id}"]`,
                )
                if (!newEl) return
                if (document.activeElement !== newEl) newEl.focus()
                setCursorAt(newEl, 1)
              })
            })
          }
        }, item.block.id)
      })()
    },
    [
      handleDeleteBlock,
      item.placement.id,
      item.block.id,
      item.block.content,
      parentBlockId,
      bump,
      ctx,
      isPillSelected,
      handleEnter,
      handleKeyDownWithMention,
    ],
  )

  const handleBlur = useCallback(async () => {
    // Exit pill edit-mode and any pill-selected state on blur. The
    // existing handleEditorBlur path below still runs (debounced save
    // flush + auto-trash + sole-link → clone conversion).
    setIsEditingPill(false)
    setIsPillSelected(false)
    handleEditorBlur()
    if (isProcessing.current) return  // guard: don't auto-trash during structural ops
    if (ctx.isBlockMoving(item.block.id)) return  // guard: block is mid-move (context-level, survives remount)
    if (ctx.isBlurSuppressed()) return  // guard: marquee multi-action in flight
    if (PROTECTED_IDS.has(item.block.id)) return
    if (isSearchKind) return  // search nodes don't auto-trash on empty title — backspace-empty reverts to plain instead
    if (!tagsLoaded) return  // guard: tags still loading after remount — don't auto-trash
    const el = divRef.current
    const content = el ? serializeEditorDOM(el) : ''
    if (content.length === 0 && tags.length === 0) {
      // Clones and blocks with children are preserved when blank — auto-trash
      // would silently destroy meaningful structure. The empty row stays put
      // and the user can remove it explicitly via the contextual menu.
      // "Clone" here means any block with multiple renderings: another
      // outline placement OR a property-value field referencing it.
      const renderingCount = item.placementCount + (item.propValueRefCount ?? 0)
      if (renderingCount > 1 || hasChildren) return
      // Batch the auto-trash with the wrapper-collapse check so single Cmd+Z
      // reverses both, and so the collapse fires immediately when this child
      // was the last one inside a sole-link wrapper. Without the collapse
      // here, the wrapper sits as a stale wrapper-with-no-children until the
      // next blur on the wrapper itself happens to re-fire convert_to_clone.
      await historyStore.batch('blur-auto-trash', async () => {
        await recordDeletePlacementOrTrash(
          item.placement.id,
          item.block.id,
          parentBlockId,
          item.placement.position,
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
          await recordConvertToClone(item.placement.id, item.block.id, soleLink.id, libPosition)
          bump([`children:${parentBlockId}`])
          return
        } catch {
          // Referenced block may not exist or is trashed — skip conversion silently.
        }
      }
    }
  }, [handleEditorBlur, item.block.id, item.placement.id, item.placementCount, divRef, bump, tags, tagsLoaded, ctx, hasChildren, parentBlockId, parentPlacementId, grandparentBlockId, isSearchKind])

  // MouseDown on a rendered inline-link span → hoist to that block.
  // Alt+mouseDown toggles an in-place portal view under this row: a fresh
  // alt-click opens, a repeat alt-click on the same pill dismisses.
  const handleLinkHoist = useLinkClickHoist(
    useCallback((id: string, path: string[]) => onHoist(id, [], path), [onHoist]),
    useCallback(
      (linkBlockId: string) => togglePortal(item.placement.id, linkBlockId),
      [togglePortal, item.placement.id],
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
      void handleLinkHoist(e)
    },
    [handleAutoLinkClick, handleLinkHoist],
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
    const placementId = item.placement.id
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
  }, [item.placement.id, closePortal])

  // Snapshot of block IDs to tag at menu-open time: includes every
  // placement-row in the active marquee selection, but only when the
  // right-clicked row is itself part of that selection. Property-value
  // rows are skipped (they're not taggable as blocks). Null means single
  // mode — tag only this row's block.
  const [menuMultiTagIds, setMenuMultiTagIds] = useState<string[] | null>(null)
  const handleRowContextMenu = useCallback((e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault()
    setMenuPos({ x: e.clientX, y: e.clientY })
    const rowKey = item.placement.id
    if (selectedIds.size > 1 && selectedIds.has(rowKey)) {
      // Both placement rows and property-value rows stamp the underlying
      // block id as `data-row-block-id`. Tagging targets the block, so we
      // can dedupe across both kinds — a clone selected at multiple
      // placements still counts once.
      const ids = new Set<string>()
      document
        .querySelectorAll<HTMLElement>('.outline-item-row[data-row-key]')
        .forEach((row) => {
          const key = row.dataset.rowKey
          if (!key || !selectedIds.has(key)) return
          const blockId = row.dataset.rowBlockId
          if (blockId) ids.add(blockId)
        })
      setMenuMultiTagIds(ids.size > 1 ? Array.from(ids) : null)
    } else {
      setMenuMultiTagIds(null)
    }
  }, [item.placement.id, selectedIds])
  const closeMenu = useCallback(() => setMenuPos(null), [])
  const canDelete = !PROTECTED_IDS.has(item.block.id)
  const isPinned = useIsPinned(item.block.id)
  const canPin = !ANCHOR_BLOCK_IDS.has(item.block.id)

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
          placementId={item.placement.id}
          placementCount={item.placementCount}
          parentBlockId={parentBlockId}
          dndDisabled={informational}
          onRowContextMenu={handleRowContextMenu}
          layoutId={disableMorph ? undefined : `row:${item.placement.id}`}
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
              parentPlacementId={item.placement.id}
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
            onDelete={handleDeleteBlock}
            onShowInGraph={!PROTECTED_IDS.has(item.block.id)
              ? () => navigateToGraphFocused(item.block.id)
              : undefined}
          />
        )}
      </>
    )
  }

  return (
    <>
    <BlockRowShell
      blockId={item.block.id}
      placementId={item.placement.id}
      placementCount={item.placementCount}
      parentBlockId={parentBlockId}
      dndDisabled={informational}
      pillMode={isPill}
      {...(isPill && isEditingPill ? { rowClassName: 'is-pill-editing' } : {})}
      onRowContextMenu={handleRowContextMenu}
      onRowClick={handleRowClick}
      layoutId={disableMorph ? undefined : `row:${item.placement.id}`}
      bullet={
        <BlockBulletSmart
          blockId={item.block.id}
          ancestorIds={ancestorIds}
          hasHiddenContent={bulletHasHiddenContent}
          isClone={item.placementCount + (item.propValueRefCount ?? 0) > 1}
          onHoist={onHoist}
          tinted={tags.length > 0}
          templated={!!item.block.templateTag}
          isSearch={isSearchKind}
          collapseKey={effectiveCollapseKey}
          passive={isInNonCollapsibleHost}
        />
      }
      content={
        <BlockTitleText morphId={disableMorph ? null : item.placement.id} className="block-title-cell">
          <div
            ref={divRef}
            data-block-id={item.block.id}
            className="block-editor-input"
            contentEditable
            suppressContentEditableWarning
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            onKeyDown={pillModeActive ? handlePillKeyDown : handleKeyDownWithMention}
            onInput={handleInputWithCloneWarning}
            onFocus={handleFocusWithCloneWarning}
            onBlur={handleBlur}
            onMouseDown={handleDivMouseDown}
            onDoubleClick={handlePillDoubleClick}
            onPaste={handlePaste}
            // Seed the editable's DOM during render so text + pills paint
            // in the first frame. useBlockEditor's mount effect skips its
            // own write when the DOM is already populated.
            dangerouslySetInnerHTML={initialEditorHtml}
          />
        </BlockTitleText>
      }
      rowExtras={
        <>
          {decoration.trailingChips.length > 0 && (
            <div className="block-decoration-chips">
              {decoration.trailingChips}
            </div>
          )}
          {showCloneEditWarning && item.placementCount > 1 && (
            <div className="clone-edit-warning" aria-hidden>
              editing in {item.placementCount} places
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
          {tagInputOpen && (
            <span className="block-tag-input-wrapper">
              <input
                ref={tagInputRef}
                className="block-tag-input"
                value={tagInputValue}
                placeholder={
                  tagInputTargetIds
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
                  if (e.key === 'Escape') {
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
          {mentionQuery !== null && (
            <MentionAutocomplete
              results={mentionResults}
              selectedIndex={selectedMentionIndex}
              query={mentionQuery}
              onSelect={insertMention}
              onCreateBlock={createAndMentionBlock}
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
          {item.referenceCount > 1 && (
            <BlockReferenceBadge
              placementId={item.placement.id}
              referenceCount={item.referenceCount}
            />
          )}
          {rowExtrasAppend}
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
      below={(portalLinkId !== null || referencesOpen || hasProperties || hasChildren || isSearchKind || belowSlotAppend != null) ? (
        <>
          {isSearchKind && (
            <SearchSetupPanel
              blockId={item.block.id}
              placementId={item.placement.id}
            />
          )}
          {portalLinkId !== null && (
            <PortalView
              hostPlacementId={item.placement.id}
              linkId={portalLinkId}
              hostAncestorIds={[...ancestorIds, item.block.id]}
              onHoist={onHoist}
              onClose={() => closePortal(item.placement.id)}
            />
          )}
          {hasProperties && !collapsed && (
            <BlockPropertiesSection
              blockId={item.block.id}
              placementId={item.placement.id}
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
                parentPlacementId={item.placement.id}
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
    {menuPos && (
      <BlockContextMenu
        x={menuPos.x}
        y={menuPos.y}
        onClose={closeMenu}
        onAddTag={() => {
          setTagInputOpen(true)
          setTagInputValue('')
          setTagInputTargetIds(menuMultiTagIds)
        }}
        addTagMultiCount={menuMultiTagIds?.length}
        canDelete={canDelete}
        onDelete={handleDeleteBlock}
        onPin={canPin && !isPinned
          ? async () => {
              await localDataService.pinBlock(item.block.id)
              bump([PINNED_BUMP_TOPIC])
            }
          : undefined}
        onUnpin={canPin && isPinned
          ? async () => {
              await localDataService.unpinBlock(item.block.id)
              bump([PINNED_BUMP_TOPIC])
            }
          : undefined}
        onTurnIntoSearch={!isSearchKind && !PROTECTED_IDS.has(item.block.id)
          ? async () => {
              await historyStore.batch('turn-into-search', async () => {
                await localDataService.setBlockKind(item.block.id, 'search')
                await localDataService.setSearchQuery(item.block.id, { filter: null })
                // Preserve any existing content as the title; only seed the
                // placeholder when the row was empty.
                if (item.block.content.length === 0) {
                  const defaultName = '(Untitled Search)'
                  await localDataService.updateBlock(item.block.id, defaultName, null)
                  if (divRef.current) setEditorContent(divRef.current, defaultName)
                }
              }, item.block.id)
              ensureExpanded(item.placement.id)
              bump([`block:${item.block.id}`, `children:${parentBlockId}`, `search:${item.block.id}`])
            }
          : undefined}
        onTurnIntoPlain={isSearchKind
          ? async () => {
              await materializeSearchAsPlain()
            }
          : undefined}
        onShowInGraph={!PROTECTED_IDS.has(item.block.id)
          ? () => navigateToGraphFocused(item.block.id)
          : undefined}
      />
    )}
    </>
  )
}
