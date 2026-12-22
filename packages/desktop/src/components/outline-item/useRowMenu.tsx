// The row's context menu.
// Split out of OutlineItem.tsx (code health, CH3 step 4): the code is moved as it was.
import { useCallback, useRef, useState } from 'react'
import { recordMorphOrigin } from '../../lib/hoist-morph.js'
import { openingRow } from '../../hooks/useDrawnTemplate.js'
import type { KeptPageRef } from '@aleph/shared'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { chipPageId } from '../../lib/file-nodes.js'
import { soleWebLink } from '../WebEmbed.js'
import { forgetLinkPreview, keptPagesOf, openUrl } from '../../lib/ipc.js'
import { selectedTagTargets } from '../../lib/selected-tag-targets.js'
import { isImageFileName, isSchemaContainerKind, FAVORITES_BLOCK_ID, CODE_KIND, present } from '@aleph/shared'
import type { MenuExtra } from '../BlockContextMenu.js'
import { showToast } from '../../lib/toast.js'
import { useEditLinkLabel } from '../../hooks/useEditLinkLabel.js'
import { useWrapEntries } from '../../hooks/useWrapRows.js'
import { removableLink, useRemoveLink } from '../../hooks/useRemoveLink.js'
import { useOutlinerContext } from '../../contexts/OutlinerContext.js'
import type { OutlineItemProps } from './row-shared'
import type { useRowShape } from './useRowShape'
import type { useRowStructure } from './useRowStructure'
import type { useRowGestures } from './useRowGestures'
import type { useRowContent } from './useRowContent'
import { PROTECTED_IDS, offersOnAPin } from './row-shared'

export function useRowMenu(
  props: OutlineItemProps,
  fromShape: ReturnType<typeof useRowShape>,
  fromStructure: ReturnType<typeof useRowStructure>,
  fromGestures: ReturnType<typeof useRowGestures>,
  fromContent: ReturnType<typeof useRowContent>,
) {
  const { ancestorIds, item, menuExtras, onHoist, parentBlockId, rowGestures } = props
  const {
    decoration,
    divRef,
    isCodeKind,
    isPropertyDefinition,
    isTagBlock,
    jumpToBlock,
    menuPos,
    menuRowRef,
    pillSlotRef,
    readOnly,
    rowKey,
    atLibraryTop,
    selectedIds,
    selectionActionsRef,
    setLanguagePickerOpen,
    setMenuPill,
    setMenuPos,
    taskActions,
    taskState,
    taskable,
  } = fromShape
  const ctx = useOutlinerContext()
  const { bump, ensureExpanded, portalLinkId, togglePortal, hasChildren, isCalendarBlock, livePlaceCount } = fromStructure
  const { onDeleteRow, listingOnly } = fromGestures
  const {
    attachFiles,
    blockNote,
    committedContent,
    isVirtualPill,
    linkCardKey,
    linkCardOpen,
    openNote,
    renameChip,
    rowLinks,
    setKeeping,
    setWebLabelAnchor,
    toggleLinkCard,
  } = fromContent

  // Snapshot of block IDs to tag at menu-open time: includes every
  // placement-row in the active marquee selection, but only when the
  // right-clicked row is itself part of that selection. Property-value
  // rows are skipped (they're not taggable as blocks). Null means single
  // mode — tag only this row's block.
  const [menuMultiTagIds, setMenuMultiTagIds] = useState<string[] | null>(null)
  // The blocks a batch from this menu acts on, when it was opened on a row
  // of a multi-selection (O3): the top-most selected rows.
  const [menuBatch, setMenuBatch] = useState<string[] | null>(null)
  // A bullet hoist records where this row's text sits, so the title flies
  // in from this rendering and no other (`lib/hoist-morph.ts`): its editor,
  // or the pill a clone row rests as, which has none (your Inbox of
  // 2026-11-19: a clone's page opened with no flight).
  const hoistFromBullet = useCallback(
    (id: string, ancestors: string[]) => {
      // The sidebar's rows open their node as a jump, with no flight (R4).
      if (decoration.sidebar !== true) recordMorphOrigin(`title:${id}`, (divRef.current ?? pillSlotRef.current)?.closest('.block-title-cell'))
      openingRow(id, () => {
        ;(rowGestures?.onBulletHoist ?? onHoist)(id, ancestors)
      })
    },
    [rowGestures, onHoist, decoration.sidebar, divRef, pillSlotRef],
  )

  const menuChipRef = useRef<HTMLElement | null>(null)
  // The web link the menu acts on: its address, the pill pressed (null for
  // the row's one link), and its kept pages, the newest first.
  const [menuWeb, setMenuWeb] = useState<{ url: string; pill: HTMLElement | null; kept: KeptPageRef[] } | null>(null)
  // The page the menu's chip opens, when a file node holds its file.
  const [menuChipPage, setMenuChipPage] = useState<string | null>(null)
  const handleRowContextMenu = useCallback(
    (e: ReactMouseEvent<HTMLDivElement>) => {
      e.preventDefault()
      // A read-only row has no menu, unless its surface gives it one (a
      // trashed entry's Restore and Delete for good).
      if (readOnly && menuExtras === undefined) return
      menuRowRef.current = e.currentTarget
      // A pill inside the row's own text, not the pill a clone row is drawn
      // as: that one is the block itself, and its name is the block's content.
      const pill = e.target instanceof Element ? e.target.closest<HTMLElement>('.inline-link[data-link-id]') : null
      setMenuPill(pill && !isVirtualPill && divRef.current?.contains(pill) ? pill : null)
      const chip = e.target instanceof Element ? e.target.closest<HTMLElement>('.file-chip[data-file-path]') : null
      menuChipRef.current = chip && divRef.current?.contains(chip) ? chip : null
      setMenuChipPage(menuChipRef.current ? chipPageId(menuChipRef.current, item.block.id) : null)
      // A web link's pill under the press, or the row's one link: the menu's
      // link group acts on it, read first for a kept page (docs/plans/web-link-pill.md).
      const webPill = e.target instanceof Element ? e.target.closest<HTMLElement>('.web-link[data-href], .auto-link[data-href]') : null
      const pressed = webPill !== null && divRef.current?.contains(webPill) ? webPill : null
      const link = pressed?.dataset['href'] ?? (decoration.contentCell === null ? soleWebLink(committedContent) : null)
      const at = { x: e.clientX, y: e.clientY }
      const open = (kept: KeptPageRef[]) => {
        setMenuWeb(link === null ? null : { url: link, pill: pressed, kept })
        setMenuPos(at)
      }
      if (link === null) open([])
      else
        void keptPagesOf(link).then(open, () => {
          open([])
        })
      setMenuMultiTagIds(selectedTagTargets(ctx.rows, rowKey, selectedIds))
      const batch = selectedIds.size > 1 && selectedIds.has(rowKey) ? (selectionActionsRef.current?.selectedBlockIds() ?? []) : []
      setMenuBatch(batch.length > 1 ? batch : null)
    },
    [
      rowKey,
      selectedIds,
      isVirtualPill,
      divRef,
      item.block.id,
      readOnly,
      menuExtras,
      decoration.contentCell,
      committedContent,
      menuRowRef,
      setMenuPill,
      setMenuPos,
      ctx.rows,
      selectionActionsRef,
    ],
  )
  const closeMenu = useCallback(() => {
    setMenuPos(null)
  }, [setMenuPos])
  // `move to…` needs a placement to move: a property value has none, and
  // protected blocks stay where they are.
  const movablePlacement = decoration.structural && item.placement && !PROTECTED_IDS.has(item.block.id) ? item.placement : null
  const canDelete = !PROTECTED_IDS.has(item.block.id) && rowGestures?.canDelete !== false
  // A pin in the sidebar is the node's place under Pinned: Unpin takes it
  // away, and Delete, which would remove that same place, is left out
  // (your answer, 2026-11-16). Its rows and Recent's keep it.
  const isPinRow = decoration.sidebar === true && item.placement?.parentId === FAVORITES_BLOCK_ID
  // A web link's own group in the menu (your Inbox of 2026-11-17), for the
  // pill pressed or the row whose whole text is one link
  // (docs/plans/web-link-pill.md): Open link, in the browser; Keep page…,
  // or once the address has a kept page, Open page and Keep today's
  // version…, which adds a dated one beside it (your answer, 2026-11-17);
  // Show preview, which opens its card, the page read afresh, or Remove
  // preview, which closes it, whatever Settings › Previews says; Show page,
  // once kept, which opens the kept page in place; Edit link…, its label and
  // address in one panel, an empty label going back to the address. Its
  // toolbar holds the same.
  const rowLink = decoration.contentCell === null ? soleWebLink(committedContent) : null
  // A link's card switch, for any web link the row holds.
  const previewSwitchOf = (href: string): 'show' | 'remove' | null => (rowLinks.includes(href) ? (linkCardOpen(href) ? 'remove' : 'show') : null)
  const switchPreviewOf = (href: string) => {
    if (linkCardOpen(href)) toggleLinkCard(href)
    else
      void forgetLinkPreview(href).then(() => {
        ensureExpanded(linkCardKey(href))
      })
  }
  const keepLink = (url: string, pill: HTMLElement | null) => {
    setKeeping((was) => ({ url, title: (pill?.textContent ?? '').trim() || url, ask: (was?.ask ?? 0) + 1 }))
  }
  const rowPill = () => divRef.current?.querySelector<HTMLElement>('.web-link[data-href], .auto-link[data-href]') ?? null
  const menuLink = menuWeb !== null && (menuWeb.pill !== null || menuWeb.url === rowLink) ? menuWeb : null
  const removeLink = useRemoveLink()
  // Read only while the menu is open on a web link.
  const unlinkable = menuLink === null ? null : (menuLink.pill ?? rowPill())
  const previewExtras: MenuExtra[] =
    menuLink === null
      ? []
      : [
          // The page itself, in the browser: a kept page's Archived at too (your Inbox of 2026-11-17).
          { label: 'Open link', onSelect: () => void openUrl(menuLink.url) },
          // The address itself; Copy link, further down, is the node's own aleph:// link.
          { label: 'Copy address', onSelect: () => void navigator.clipboard.writeText(menuLink.url).then(() => showToast('Address copied')) },
          ...(menuLink.kept[0] === undefined
            ? [
                {
                  label: 'Keep page…',
                  onSelect: () => {
                    keepLink(menuLink.url, menuLink.pill ?? rowPill())
                  },
                },
              ]
            : [
                // The kept page, in place under the row, as a link to a node's Alt+click shows it.
                {
                  label: portalLinkId === present(menuLink.kept[0]).id ? 'Hide page' : 'Show page',
                  onSelect: () => {
                    togglePortal(rowKey, present(menuLink.kept[0]).id)
                  },
                },
                { label: 'Open page', onSelect: () => void jumpToBlock(present(menuLink.kept[0]).id, 'link') },
                {
                  label: 'Keep today’s version…',
                  onSelect: () => {
                    keepLink(menuLink.url, menuLink.pill ?? rowPill())
                  },
                },
              ]),
          ...(previewSwitchOf(menuLink.url) === 'show'
            ? [
                {
                  label: 'Show preview',
                  onSelect: () => {
                    switchPreviewOf(menuLink.url)
                  },
                },
              ]
            : previewSwitchOf(menuLink.url) === 'remove'
              ? [
                  {
                    label: 'Remove preview',
                    onSelect: () => {
                      switchPreviewOf(menuLink.url)
                    },
                  },
                ]
              : []),
          {
            label: 'Edit link…',
            onSelect: () => {
              const link = menuLink.pill ?? rowPill()
              if (link !== null) setWebLabelAnchor(link)
            },
          },
          // A link with a label, back to plain text (#113), as the toolbar's Remove link.
          ...(removableLink(unlinkable) ? [{ label: 'Remove link', onSelect: () => void removeLink(unlinkable) }] : []),
        ]
  // The same edit a link pill's Edit label makes (`useEditLinkLabel`), on the row's web link.
  const editLinkLabel = useEditLinkLabel(divRef, item.block.id)
  // Put under a new row (#143) and Unwrap (#150), on a row of the tree where
  // Duplicate is offered: one list's rows under a row made in their place,
  // the caret in it; a row's own rows lifted into its place, the row deleted.
  const treeRow = !(readOnly || atLibraryTop || listingOnly || isTagBlock || isPropertyDefinition || isCalendarBlock)
  const { onWrap, onUnwrap } = useWrapEntries({
    row: movablePlacement !== null && treeRow ? { placementId: movablePlacement.id, blockId: item.block.id, parentId: parentBlockId } : null,
    selection: menuBatch !== null ? () => selectionActionsRef.current?.selectedRows() ?? [] : null,
    hasRows: hasChildren,
    places: livePlaceCount,
    tags: item.tags?.length ?? 0,
    bellFrom: () => menuRowRef.current,
    onWrapped: (made) => {
      ensureExpanded(made.placement.id)
      ctx.requestFocus(made.block.id)
    },
  })
  // What every menu this row opens shares, whichever branch renders it.
  const menuBase = {
    at: menuPos,
    onClose: closeMenu,
    anchorRef: menuRowRef,
    blockId: item.block.id,
    ancestorIds,
    blockKind: isCodeKind ? CODE_KIND : (item.block.kind ?? null),
    protectedBlock: PROTECTED_IDS.has(item.block.id),
    // Add field… opens this row onto the field (docs/plans/ad-hoc-keys.md): a
    // row that shows its node's Properties, not a tag's, a definition's, a
    // container's or the Calendar's own.
    fieldRendering:
      !readOnly &&
      !isTagBlock &&
      !isPropertyDefinition &&
      !isCalendarBlock &&
      !isSchemaContainerKind(item.block.kind) &&
      decoration.belowSlots.includes('properties')
        ? { collapseKey: rowKey, placementId: item.placement?.id }
        : undefined,
    // Where the row shows its list, "View…" sets how (V1).
    // A tag, a field's definition and their containers list in the schema's
    // order: no view (2026-10-11).
    listView:
      decoration.belowSlots.includes('children') &&
      decoration.header !== true &&
      !isTagBlock &&
      !isPropertyDefinition &&
      !isSchemaContainerKind(item.block.kind),
    onKindChanged: () => {
      ensureExpanded(rowKey)
      // The row reads its kind from the parent's list, which its change set lands.
      bump()
    },
    canDelete,
    onDelete: onDeleteRow,
    buildStopped: item.block.buildStopped,
    onWrap,
    onUnwrap,
    deleteLabel: rowGestures?.deleteLabel,
    offers: isPinRow ? offersOnAPin : rowGestures?.menuOffers,
    editorRef: divRef,
    extraItems: menuChipRef.current
      ? [
          ...(menuExtras ?? []),
          // The file's page, when a node holds it (docs/plans/clones-pills-links.md).
          ...(menuChipPage !== null
            ? [
                {
                  label: isImageFileName(menuChipRef.current.dataset['filePath'] ?? '') ? 'Open image page' : 'Open file page',
                  onSelect: () => {
                    onHoist(menuChipPage, [])
                  },
                },
              ]
            : []),
          {
            label: 'Rename file…',
            onSelect: () => {
              const chip = menuChipRef.current
              if (chip) renameChip(chip)
            },
          },
        ]
      : menuExtras,
    linkItems: previewExtras,
    onEditNote: decoration.notes ? openNote : undefined,
    // A file has nowhere to go in code (C3).
    onAttachFile: decoration.editors && decoration.contentCell === null && !isCodeKind ? () => void attachFiles() : undefined,
    onPickLanguage: isCodeKind
      ? () => {
          setLanguagePickerOpen(true)
        }
      : undefined,
    hasNote: blockNote !== '',
    onToggleCheckbox: taskable ? taskActions.toggleCheckbox : undefined,
    hasCheckbox: taskState !== null,
  }

  return {
    editLinkLabel,
    handleRowContextMenu,
    hoistFromBullet,
    keepLink,
    menuBase,
    menuBatch,
    menuMultiTagIds,
    movablePlacement,
    previewSwitchOf,
    switchPreviewOf,
  }
}
