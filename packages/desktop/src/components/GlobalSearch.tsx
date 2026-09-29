import { useCallback, useEffect, useRef, useState } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { TAGS_BLOCK_ID } from '@aleph/shared'
import { useSearchBlocks } from '../hooks/useSearchBlocks.js'
import { useOverlayLeave } from '../hooks/useOverlayLeave.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { localDataService } from '../services/local-data-service.js'
import { contentToPlainText } from '../lib/render-links.js'
import { formatBlockLabel } from '../lib/calendar.js'
import { SuggestionRow } from './SuggestionRow.js'
import { Icon } from './Icon.js'

interface GlobalSearchProps {
  onClose: () => void
}

export function GlobalSearch({ onClose }: GlobalSearchProps) {
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])
  // The scrim, and the field on it, fade out together.
  const backdropRef = useRef<HTMLDivElement>(null)
  useOverlayLeave(backdropRef)
  const { navigateToBlock, navigateToTag } = useNavigationContext()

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
      // Tag-anchor blocks (children of the Tags section) represent tags,
      // not user content. Hoisting into one yields an empty page rooted
      // at the Tags container — the breadcrumb collapses to "Home" and
      // the sidebar highlights Library by default. Route to the tag's
      // dedicated view instead so search-for-tag-name works as the user
      // expects.
      if (result.placement.parentId === TAGS_BLOCK_ID) {
        const tagName = contentToPlainText(result.block.content || '').trim()
        if (tagName.length > 0) {
          navigateToTag(tagName)
          onClose()
          return
        }
      }
      // Single call covers both real placements and orphan property-value
      // blocks: the latter come back with ancestors walked through the
      // property's owner plus a propertyContext suffix the breadcrumb bar
      // surfaces.
      const breadcrumbs = await localDataService.getBlockBreadcrumbs(id)
      if (breadcrumbs.ancestors.length === 0) return
      navigateToBlock(id, breadcrumbs.ancestors, breadcrumbs.propertyContext)
      onClose()
    },
    [navigateToBlock, navigateToTag, onClose],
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
      ref={backdropRef}
      className="global-search-backdrop"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="global-search-modal" role="dialog" aria-label="Search">
        <div className="global-search-input-row">
          <Icon name="search" size={20} className="global-search-icon" />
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
                const text = formatBlockLabel(r.block.content || '', r.ancestors).trim()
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
                    <SuggestionRow title={text} tags={r.tags} ancestors={r.ancestors} />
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
