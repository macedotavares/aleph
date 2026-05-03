import { useCallback, useRef, useState } from 'react'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { OutlinerProvider } from '../contexts/OutlinerContext.js'
import { HistoryProvider } from '../contexts/HistoryContext.js'
import { CollapseProvider } from '../contexts/CollapseContext.js'
import { useBlocksByTag } from '../hooks/useBlocksByTag.js'
import { useTagProperties } from '../hooks/useTagProperties.js'
import { localDataService } from '../services/local-data-service.js'
import { ListedBlockEntry } from './ListedBlockEntry.js'
import { formatPropertyName } from '../lib/property-display.js'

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
          <div className="outline-item-row tag-schema-row">
            <span className="outline-item-toggle">
              <span
                className="outline-item-bullet"
                style={{ cursor: 'pointer' }}
                onClick={() => onHoist(p.tagProperty.propertyId, [])}
              >
                <svg width="10" height="10" viewBox="0 0 10 10">
                  <circle cx="5" cy="5" r="3" fill="currentColor" />
                </svg>
              </span>
            </span>
            <div className="block-editor-input" style={{ cursor: 'default' }}>
              {p.definition ? formatPropertyName(p.definition.name) : '(unknown)'}
            </div>
            <button
              className="tag-schema-remove"
              onClick={() => removeProperty(p.tagProperty.propertyId)}
              aria-label={`Remove property ${p.definition ? formatPropertyName(p.definition.name) : ''}`}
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
  const { navigateBack, canGoBack, navigateToBlock } = useNavigationContext()
  const { blocks } = useBlocksByTag(tag)
  const containerRef = useRef<HTMLDivElement>(null)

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

  return (
    <CollapseProvider storageKey={`aleph:tag-view-expanded:${tag}`} defaultCollapsed>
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

            <div className="references-subsection">
              <div className="references-subsection-header references-subsection-static">
                <span className="references-subsection-title">Schema</span>
              </div>
              <PropertyDefinitionsList tag={tag} onHoist={handleHoist} />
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
                  showBreadcrumb={false}
                />
              ))}
              {blocks.length === 0 && (
                <div className="outliner-empty">
                  No blocks tagged {tag} yet.
                </div>
              )}
            </div>
          </div>
        </OutlinerProvider>
      </HistoryProvider>
    </CollapseProvider>
  )
}
