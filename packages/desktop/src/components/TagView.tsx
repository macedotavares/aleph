import { useCallback, useEffect, useRef, useState } from 'react'
import type { PrimitiveType } from '@aleph/shared'
import { PROPERTIES_BLOCK_ID, TAGS_BLOCK_ID, generateKeyBetween } from '@aleph/shared'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { OutlinerProvider, useOutlinerContext } from '../contexts/OutlinerContext.js'
import { CollapseProvider } from '../contexts/CollapseContext.js'
import { SelectionProvider } from '../contexts/SelectionContext.js'
import { ReferencesProvider } from '../contexts/ReferencesContext.js'
import { PortalProvider } from '../contexts/PortalContext.js'
import { useBlocksByTag } from '../hooks/useBlocksByTag.js'
import { useTagProperties } from '../hooks/useTagProperties.js'
import { useChildren } from '../hooks/useChildren.js'
import { localDataService } from '../services/local-data-service.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { ListedBlockEntry } from './ListedBlockEntry.js'
import { OutlineItem } from './OutlineItem.js'
import { useMarqueeSelection, useSelectionActions } from './Outliner.js'
import { AddBlockRow } from './AddBlockRow.js'
import { RemoveButton } from './buttons/RemoveButton.js'
import { formatPropertyName } from '../lib/property-display.js'

const PROPERTY_TYPE_OPTIONS: { value: PrimitiveType; label: string }[] = [
  { value: 'text', label: 'text' },
  { value: 'number', label: 'number' },
  { value: 'date', label: 'date' },
  { value: 'boolean', label: 'boolean' },
  { value: 'url', label: 'url' },
  { value: 'image', label: 'image' },
  { value: 'file', label: 'file' },
  { value: 'location', label: 'location' },
]

// Canonical property names are lowercase-kebab; the UI displays them in
// title-case spaced form via formatPropertyName. When the user types a
// new property name in the create flow, we sanitize back to canonical
// on commit.
function sanitizePropertyName(display: string): string {
  return display.trim().toLowerCase().replace(/\s+/g, '-')
}

// TagSchemaList — renders the property defs bound to a tag through the
// canonical OutlineItem primitive. Each row's TypeChip + MultiFlag come
// from the property-def decoration default (see useBlockDecoration);
// the schema-context-specific affordance (remove from this tag's
// schema) appends via rowExtrasAppend. Renaming a def goes through the
// standard contentEditable + updateBlock path, which cascades into
// `block_properties.key` and rejects collisions server-side.
//
// `informational: true` opts out of motion + below-slot expansion so
// the row doesn't try to host its own children/portal/references — the
// schema panel is a listing surface, not a hosting surface.
function TagSchemaList({
  tag,
  onHoist,
}: {
  tag: string
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
}) {
  const { propertiesWithDefs, addPropertyByName, removeProperty } = useTagProperties(tag)
  const { items: propertyDefBlocks } = useChildren(PROPERTIES_BLOCK_ID)
  // Build a quick lookup from property-def block id → its canonical
  // BlockWithPlacement (the def's row under the Properties anchor).
  const blocksById = new Map(propertyDefBlocks.map((b) => [b.block.id, b]))

  const [inputOpen, setInputOpen] = useState(false)
  const [inputValue, setInputValue] = useState('')
  const [draftType, setDraftType] = useState<PrimitiveType>('text')
  const inputRef = useRef<HTMLInputElement>(null)

  const commit = useCallback(() => {
    const key = sanitizePropertyName(inputValue)
    if (key) addPropertyByName(key, draftType)
    setInputValue('')
    setDraftType('text')
    setInputOpen(false)
  }, [inputValue, draftType, addPropertyByName])

  return (
    <div>
      {propertiesWithDefs.map((p) => {
        const item = blocksById.get(p.tagProperty.propertyId)
        if (!item) {
          // Children fetch in flight or definition genuinely missing —
          // keep a placeholder row so the schema length doesn't visibly
          // re-flow when defs hydrate.
          return (
            <div key={p.tagProperty.propertyId} className="outline-item">
              <div className="outline-item-row" />
            </div>
          )
        }
        return (
          <OutlineItem
            key={p.tagProperty.propertyId}
            item={item}
            parentBlockId={PROPERTIES_BLOCK_ID}
            grandparentBlockId={null}
            siblings={propertyDefBlocks}
            selfIndex={propertyDefBlocks.findIndex((b) => b.block.id === item.block.id)}
            ancestorIds={[PROPERTIES_BLOCK_ID]}
            onHoist={onHoist}
            calendarMeta={null}
            informational
            rowExtrasAppend={
              <RemoveButton
                onClick={() => removeProperty(p.tagProperty.propertyId)}
                title={`Remove ${formatPropertyName(p.definition?.name ?? '')} from tag schema`}
              />
            }
          />
        )
      })}
      <div className="outline-item">
        <div className="outline-item-row" style={{ paddingLeft: 'var(--space-gutter)' }}>
          {!inputOpen ? (
            <button
              className="tag-schema-add"
              onClick={() => {
                setInputOpen(true)
                setTimeout(() => inputRef.current?.focus(), 0)
              }}
            >
              + Add property
            </button>
          ) : (
            <>
              <input
                ref={inputRef}
                className="block-tag-input"
                value={inputValue}
                placeholder="property name…"
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { e.preventDefault(); commit() }
                  if (e.key === 'Escape') { setInputValue(''); setDraftType('text'); setInputOpen(false) }
                }}
                // No onBlur auto-commit — clicking the type selector to
                // change `draftType` would otherwise commit before the
                // type is set.
              />
              <select
                className="property-decoration-chip property-decoration-type"
                value={draftType}
                onChange={(e) => setDraftType(e.target.value as PrimitiveType)}
                aria-label="New property type"
                title="Property type"
              >
                {PROPERTY_TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
              <button
                className="tag-schema-add"
                onClick={commit}
                disabled={!inputValue.trim()}
              >
                Add
              </button>
              <RemoveButton
                onClick={() => { setInputValue(''); setDraftType('text'); setInputOpen(false) }}
                title="Cancel"
              />
            </>
          )}
        </div>
      </div>
    </div>
  )
}

// Template authoring surface for a tag. The tag's block under the Tags
// anchor is the host: its children form the default-content tree that
// `add_tag` deep-copies onto a freshly-tagged block. Editing this
// outliner edits the template in place — no parallel renderer, the
// outliner *is* the editor.
function TagTemplateOutliner({
  tag,
  onHoist,
}: {
  tag: string
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
}) {
  const [tagBlockId, setTagBlockId] = useState<string | null>(null)
  const ctx = useOutlinerContext()
  const { bump } = useDataVersion()

  // Lazy-resolve the tag block on mount. find_or_create on the Rust
  // side, so navigating to a brand-new tag's view simply springs the
  // block into existence.
  useEffect(() => {
    let cancelled = false
    localDataService.getOrCreateTagBlock(tag).then((id) => {
      if (!cancelled) setTagBlockId(id)
    })
    return () => { cancelled = true }
  }, [tag])

  const { items: rawChildren } = useChildren(tagBlockId)
  // Filter out any property-def placement clones that may have leaked
  // in from legacy pre-Stage-2 tag blocks (where each schema binding
  // was a sole-link heading under the tag). Schema lives in `:SCHEMA:`
  // now; this view only renders genuine template content.
  const { items: propertyDefBlocks } = useChildren(PROPERTIES_BLOCK_ID)
  const propertyDefIds = new Set(propertyDefBlocks.map((b) => b.block.id))
  const children = rawChildren.filter((c) => !propertyDefIds.has(c.block.id))

  const addChild = useCallback(async () => {
    if (!tagBlockId) return
    const lastPos = children[children.length - 1]?.placement.position ?? null
    const newItem = await localDataService.createBlock(
      '',
      null,
      tagBlockId,
      generateKeyBetween(lastPos, null),
    )
    ctx.requestFocus(newItem.block.id)
    bump([`children:${tagBlockId}`])
  }, [tagBlockId, children, ctx, bump])

  if (!tagBlockId) return null

  return (
    <div>
      {children.map((child, index) => (
        <OutlineItem
          key={child.placement.id}
          item={child}
          parentBlockId={tagBlockId}
          grandparentBlockId={TAGS_BLOCK_ID}
          siblings={children}
          selfIndex={index}
          ancestorIds={[TAGS_BLOCK_ID, tagBlockId]}
          onHoist={onHoist}
          calendarMeta={null}
        />
      ))}
      <AddBlockRow onAdd={addChild} />
    </div>
  )
}

interface TagViewProps {
  tag: string
}

export function TagView({ tag }: TagViewProps) {
  const { navigateToBlock, navigateToTag, navigateToSection } = useNavigationContext()
  const { blocks } = useBlocksByTag(tag)
  const containerRef = useRef<HTMLDivElement>(null)

  const titleRef = useRef<HTMLDivElement>(null)
  const [renameError, setRenameError] = useState<string | null>(null)
  // Reset the title's text whenever the underlying tag changes (navigation,
  // successful rename). Done imperatively so React never re-renders the
  // contenteditable's children mid-edit and clobbers the caret.
  useEffect(() => {
    const el = titleRef.current
    if (el && el.textContent !== tag) el.textContent = tag
  }, [tag])

  // Bullet-click from a tag-view row opens the block in its native section
  // outliner. fullPath is available when useLinkClickHoist resolves it; for
  // direct bullet clicks on top-level listing rows we fetch it on demand.
  const handleHoist = useCallback(async (blockId: string, ancestorIds: string[], fullPath?: string[]) => {
    const path = fullPath ?? ancestorIds
    const resolved = path.length > 0 ? path : await localDataService.getBlockAncestors(blockId)
    navigateToBlock(blockId, resolved)
  }, [navigateToBlock])
  const handleNavigateAbsolute = useCallback((blockId: string, fullPath: string[]) => {
    navigateToBlock(blockId, fullPath)
  }, [navigateToBlock])

  const sanitizeTag = (q: string) =>
    q.trim().toLowerCase().replace(/[^\p{L}\p{N}_-]/gu, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')

  const commitRename = useCallback(async () => {
    const el = titleRef.current
    const raw = el?.textContent ?? ''
    const next = sanitizeTag(raw)
    if (!next || next === tag) {
      // Empty or unchanged → silently revert visible text. Empty is the same
      // outcome as Escape: don't show a banner for what was likely a stray
      // click-into-blur.
      if (el) el.textContent = tag
      setRenameError(null)
      return
    }
    try {
      await localDataService.renameTag(tag, next)
      setRenameError(null)
      navigateToTag(next)
    } catch (e) {
      // Revert visible text so the surface stays consistent with state.
      if (el) el.textContent = tag
      const msg = e instanceof Error ? e.message : String(e)
      setRenameError(msg)
    }
  }, [tag, navigateToTag])

  const handleTitleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        titleRef.current?.blur()
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        if (titleRef.current) titleRef.current.textContent = tag
        setRenameError(null)
        titleRef.current?.blur()
      }
    },
    [tag],
  )

  return (
    <CollapseProvider storageKey={`aleph:tag-view-expanded:${tag}`} defaultCollapsed>
      <OutlinerProvider containerRef={containerRef}>
        <SelectionProvider>
          <ReferencesProvider>
            <PortalProvider>
              <TagViewCanvas containerRef={containerRef}>
            <nav className="breadcrumb-bar">
              <span className="breadcrumb-segment">
                <button className="breadcrumb-crumb" onClick={() => navigateToSection('tags', { resetToRoot: true })}>
                  Tags
                </button>
                <span className="breadcrumb-sep">›</span>
              </span>
            </nav>

            <div
              ref={titleRef}
              className="hoist-title"
              contentEditable
              suppressContentEditableWarning
              spellCheck={false}
              onKeyDown={handleTitleKeyDown}
              onBlur={commitRename}
              onPaste={(e) => {
                // Single-line title — strip newlines from pasted clipboard.
                const text = e.clipboardData.getData('text/plain')
                if (text == null) return
                e.preventDefault()
                document.execCommand('insertText', false, text.replace(/[\r\n]+/g, ' '))
              }}
            />
            {renameError && <div className="tag-view-rename-error">{renameError}</div>}

            <div className="references-subsection">
              <div className="references-subsection-header references-subsection-static">
                <span className="references-subsection-title">Schema</span>
              </div>
              <TagSchemaList tag={tag} onHoist={handleHoist} />
            </div>

            <div className="references-subsection">
              <div className="references-subsection-header references-subsection-static">
                <span className="references-subsection-title">Default content</span>
              </div>
              <TagTemplateOutliner tag={tag} onHoist={handleHoist} />
            </div>

            <div className="references-subsection">
              <div className="references-subsection-header references-subsection-static">
                <span className="references-subsection-title">Tagged blocks</span>
                <span className="references-subsection-count">({blocks.length})</span>
              </div>
              {blocks.map((entry, index) => (
                <ListedBlockEntry
                  key={`${entry.block.id}-${entry.placement.id}`}
                  entry={entry}
                  siblings={blocks}
                  selfIndex={index}
                  onHoist={handleHoist}
                  onNavigateAbsolute={handleNavigateAbsolute}
                />
              ))}
              {blocks.length === 0 && (
                <div className="outliner-empty">
                  No blocks tagged {tag} yet.
                </div>
              )}
            </div>
              </TagViewCanvas>
            </PortalProvider>
          </ReferencesProvider>
        </SelectionProvider>
      </OutlinerProvider>
    </CollapseProvider>
  )
}

// Wraps the tag-view body and runs the same marquee + keyboard-action
// hooks the main Outliner uses, so drag-selection and selection-driven
// shortcuts (delete, move) work the same here as in the rest of the app.
// Lives inside SelectionProvider so the hooks can read/write the
// selection set; keeping this as a small inner component avoids a
// larger refactor of TagView into a dedicated outliner shell.
function TagViewCanvas({
  containerRef,
  children,
}: {
  containerRef: React.RefObject<HTMLDivElement>
  children: React.ReactNode
}) {
  const { rect, active } = useMarqueeSelection(containerRef)
  useSelectionActions(containerRef)
  return (
    <div ref={containerRef} className="outliner">
      {children}
      {active && <div className="outliner-marquee-shield" />}
      {rect && (
        <div
          className="outliner-marquee"
          style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
        />
      )}
    </div>
  )
}
