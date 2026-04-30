import { useCallback, useEffect, useRef, useState } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { useSearchBlocks } from '../hooks/useSearchBlocks.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { localDataService } from '../services/local-data-service.js'
import { contentToPlainText } from '../lib/render-links.js'

interface GlobalSearchProps {
  onClose: () => void
}

export function GlobalSearch({ onClose }: GlobalSearchProps) {
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])
  const { navigateToBlock } = useNavigationContext()

  const results = useSearchBlocks(query.trim() ? query : null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    setSelectedIndex(0)
  }, [query])

  useEffect(() => {
    itemRefs.current[selectedIndex]?.scrollIntoView({ block: 'nearest' })
  }, [selectedIndex])

  const openResult = useCallback(
    async (result: BlockWithPlacement) => {
      const id = result.block.id
      const ancestors = await localDataService.getBlockAncestors(id)
      if (ancestors.length > 0) {
        navigateToBlock(id, ancestors)
        onClose()
        return
      }
      // Orphan block (typically a property-value): no placement, so we
      // can't hoist it directly. Navigate to the block whose property
      // field references it, which is where the value is actually visible.
      const owner = await localDataService.findPropertyOwner(id)
      if (!owner) return
      const ownerAncestors = await localDataService.getBlockAncestors(owner)
      if (ownerAncestors.length === 0) return
      navigateToBlock(owner, ownerAncestors)
      onClose()
    },
    [navigateToBlock, onClose],
  )

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
        return
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setSelectedIndex(i => Math.min(i + 1, Math.max(results.length - 1, 0)))
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setSelectedIndex(i => Math.max(i - 1, 0))
        return
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        const r = results[selectedIndex]
        if (r) void openResult(r)
        return
      }
    },
    [results, selectedIndex, openResult, onClose],
  )

  return (
    <div
      className="global-search-backdrop"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="global-search-modal" role="dialog" aria-label="Search">
        <div className="global-search-input-row">
          <span className="material-symbols-rounded global-search-icon">search</span>
          <input
            ref={inputRef}
            className="global-search-input"
            type="text"
            placeholder="Search blocks…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            // Search queries are often partial words, names, or block ids
            // — auto-correction and friends mangle them and surface the
            // wrong results.
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
          />
        </div>
        {query.trim() !== '' && (
          <div className="global-search-results">
            {results.length === 0 ? (
              <div className="global-search-empty">No results</div>
            ) : (
              results.map((r, i) => {
                const text = contentToPlainText(r.block.content || '').trim()
                return (
                  <button
                    key={r.block.id}
                    ref={el => { itemRefs.current[i] = el }}
                    className={`global-search-item${i === selectedIndex ? ' global-search-item--selected' : ''}`}
                    onMouseEnter={() => setSelectedIndex(i)}
                    onMouseDown={e => {
                      e.preventDefault()
                      void openResult(r)
                    }}
                  >
                    {text || <em className="global-search-empty-content">(empty)</em>}
                  </button>
                )
              })
            )}
          </div>
        )}
      </div>
    </div>
  )
}
