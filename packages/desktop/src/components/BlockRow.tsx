import { useBlock } from '../hooks/useBlock.js'
import { useChildren } from '../hooks/useChildren.js'
import { useBlockProperties } from '../hooks/useBlockProperties.js'
import { useTags } from '../hooks/useTags.js'
import { useBlockCollapse } from '../hooks/useBlockCollapse.js'
import { useLinkClickHoist } from '../hooks/useLinkClickHoist.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { renderLinksHTML } from '../lib/render-links.js'
import { BlockRowShell } from './BlockRowShell.js'
import { BlockBulletSmart } from './BlockBulletSmart.js'
import { BlockPropertiesSection } from './BlockPropertiesSection.js'

interface BlockRowProps {
  blockId: string
  // Path from the outliner root down to (but not including) this block.
  ancestorIds: string[]
  // Distinguishes a regular block (1) from a clone (>1) for bullet icon.
  placementCount?: number

  // Rendering mode. 'readonly' disables contentEditable and uses innerHTML
  // for the content; future modes will add 'edit' and 'calendar-label'.
  mode: 'readonly'

  // Reserves the 28px ellipsis column (kept empty in readonly mode) for
  // alignment with sibling edit-mode rows.
  showActions?: boolean
  showTags?: boolean
  showProperties?: boolean
  showChildren?: boolean

  // Hoist callback for property values and edit-mode bullet clicks.
  // In readonly mode, bullet clicks use onNavigateAbsolute instead, so the
  // hoist stack is rebuilt to the target's absolute path.
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  onNavigateAbsolute: (blockId: string, fullPath: string[]) => void
}

export function BlockRow({
  blockId,
  ancestorIds,
  placementCount = 1,
  mode,
  showActions = false,
  showTags = false,
  showProperties = false,
  showChildren = false,
  onHoist,
  onNavigateAbsolute,
}: BlockRowProps) {
  const { block } = useBlock(blockId)
  const { items: children } = useChildren(blockId)
  const { properties } = useBlockProperties(blockId)
  const { tags } = useTags(blockId)
  const { collapsed } = useBlockCollapse(blockId)
  const { navigateToTag } = useNavigationContext()

  const hasChildren = showChildren && children.length > 0
  const hasProperties = showProperties && properties.some(
    (p) => p.source === 'tag' || p.values.length > 0,
  )
  const hasHiddenContent = hasChildren || hasProperties

  const handleLinkMouseDown = useLinkClickHoist(onNavigateAbsolute)

  // Readonly content: render links as static HTML so inline links remain
  // clickable but the block isn't editable.
  const contentHtml = block ? renderLinksHTML(block.content) : ''

  const childAncestorIds = [...ancestorIds, blockId]

  return (
    <BlockRowShell
      actions={showActions ? null : undefined}
      bullet={
        <BlockBulletSmart
          blockId={blockId}
          ancestorIds={ancestorIds}
          hasHiddenContent={hasHiddenContent}
          isClone={placementCount > 1}
          onHoist={onNavigateAbsolute}
        />
      }
      content={
        <div
          className="block-editor-input"
          dangerouslySetInnerHTML={{ __html: contentHtml }}
          onMouseDown={handleLinkMouseDown}
        />
      }
      rowExtras={
        showTags && tags.length > 0 ? (
          <div className="block-tags">
            {tags.map((tag) => (
              <span key={tag} className="block-tag">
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
        ) : null
      }
      collapsed={collapsed}
      below={(hasProperties || hasChildren) ? (
        <>
          {hasProperties && (
            <BlockPropertiesSection
              blockId={blockId}
              onHoist={onHoist}
              ancestorIds={childAncestorIds}
            />
          )}
          {hasChildren && children.map((child) => (
            <BlockRow
              key={child.block.id}
              blockId={child.block.id}
              ancestorIds={childAncestorIds}
              placementCount={child.placementCount}
              mode={mode}
              showActions={showActions}
              showTags={showTags}
              showProperties={showProperties}
              showChildren={showChildren}
              onHoist={onHoist}
              onNavigateAbsolute={onNavigateAbsolute}
            />
          ))}
        </>
      ) : null}
    />
  )
}
