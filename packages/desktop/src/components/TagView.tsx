import { useCallback, useRef, useState } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { OutlinerProvider } from '../contexts/OutlinerContext.js'
import { HistoryProvider } from '../contexts/HistoryContext.js'
import { CollapseProvider } from '../contexts/CollapseContext.js'
import { useBlocksByTag } from '../hooks/useBlocksByTag.js'
import { useTagProperties } from '../hooks/useTagProperties.js'
import { OutlineItem } from './OutlineItem.js'
import { HoistedBlockProperties } from './Outliner.js'

function TaggedBlockWithProperties({
  item,
  siblings,
  selfIndex,
  onHoist,
}: {
  item: BlockWithPlacement
  siblings: BlockWithPlacement[]
  selfIndex: number
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
}) {
  // Use a virtual parent context — these blocks come from different parents,
  // but in the tag view they are displayed as a flat list.
  const parentBlockId = item.placement.parentId ?? ''

  return (
    <div>
      <OutlineItem
        item={item}
        parentBlockId={parentBlockId}
        grandparentBlockId={null}
        siblings={siblings}
        selfIndex={selfIndex}
        ancestorIds={[parentBlockId]}
        onHoist={onHoist}
        calendarMeta={null}
      />
      <div style={{ paddingLeft: '28px' }}>
        <HoistedBlockProperties
          blockId={item.block.id}
          onHoist={onHoist}
          ancestorIds={[parentBlockId, item.block.id]}
        />
      </div>
    </div>
  )
}

function PropertyDefinitionsList({
  tag,
  onHoist,
}: {
  tag: string
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
}) {
  const { propertiesWithDefs, addPropertyByName, removeProperty } = useTagProperties(tag)
  const [inputOpen, setInputOpen] = useState(false)
  const [inputValue, setInputValue] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const commit = useCallback(() => {
    const key = inputValue.trim().toLowerCase().replace(/\s+/g, '-')
    if (key) addPropertyByName(key)
    setInputValue('')
    setInputOpen(false)
  }, [inputValue, addPropertyByName])

  return (
    <div>
      {propertiesWithDefs.map(p => (
        <div key={p.tagProperty.propertyId} className="outline-item">
          <div className="outline-item-row">
            <span className="outline-item-toggle">
              <span
                className="outline-item-bullet"
                style={{ cursor: 'pointer' }}
                onClick={() => onHoist(p.tagProperty.propertyId, [])}
              >
                <svg width="10" height="10" viewBox="0 0 10 10">
                  <circle cx="5" cy="5" r="4" fill="currentColor" />
                </svg>
              </span>
            </span>
            <div className="block-editor-input" style={{ cursor: 'default' }}>
              {p.definition?.name ?? '(unknown)'}
            </div>
            <button
              className="tag-schema-remove"
              onClick={() => removeProperty(p.tagProperty.propertyId)}
              aria-label={`Remove property ${p.definition?.name}`}
            >
              ×
            </button>
          </div>
        </div>
      ))}
      <div className="outline-item">
        <div className="outline-item-row" style={{ paddingLeft: '28px' }}>
          {!inputOpen ? (
            <button className="tag-schema-add" onClick={() => { setInputOpen(true); setTimeout(() => inputRef.current?.focus(), 0) }}>
              + Add property
            </button>
          ) : (
            <input
              ref={inputRef}
              className="block-tag-input"
              value={inputValue}
              placeholder="property name…"
              onChange={e => setInputValue(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') { e.preventDefault(); commit() }
                if (e.key === 'Escape') { setInputValue(''); setInputOpen(false) }
              }}
              onBlur={() => { if (inputValue.trim()) commit(); else setInputOpen(false) }}
            />
          )}
        </div>
      </div>
    </div>
  )
}

interface TagViewProps {
  tag: string
}

export function TagView({ tag }: TagViewProps) {
  const { navigateBack, canGoBack } = useNavigationContext()
  const { blocks } = useBlocksByTag(tag)
  const containerRef = useRef<HTMLDivElement>(null)

  const handleHoist = useCallback((_blockId: string, _ancestors: string[]) => {
    // In tag view, hoisting navigates... for now just a no-op.
    // TODO: navigate to block in its actual parent context
  }, [])

  return (
    <CollapseProvider>
      <HistoryProvider>
        <OutlinerProvider containerRef={containerRef}>
          <div className="outliner" ref={containerRef}>
            {canGoBack && (
              <nav className="breadcrumb-bar">
                <span className="breadcrumb-segment">
                  <button className="breadcrumb-crumb" onClick={navigateBack}>
                    Tags
                  </button>
                  <span className="breadcrumb-sep">›</span>
                </span>
              </nav>
            )}

            <div className="hoist-title" style={{ cursor: 'default' }}>{tag}</div>

            <div style={{ marginBottom: '16px' }}>
              <div className="tag-view-section-header">Schema</div>
              <PropertyDefinitionsList tag={tag} onHoist={handleHoist} />
            </div>

            <div className="tag-view-section-header">
              {blocks.length} {blocks.length === 1 ? 'block' : 'blocks'}
            </div>
            {blocks.map((item, index) => (
              <TaggedBlockWithProperties
                key={item.block.id}
                item={item}
                siblings={blocks}
                selfIndex={index}
                onHoist={handleHoist}
              />
            ))}
            {blocks.length === 0 && (
              <div className="outliner-empty">
                No blocks tagged {tag} yet.
              </div>
            )}
          </div>
        </OutlinerProvider>
      </HistoryProvider>
    </CollapseProvider>
  )
}
